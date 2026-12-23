"""Finds places in India by name, in free sources that need no key.

First our own file with towns, passes, waterfalls and forts (scripts/make_landmarks.py) and Open-Meteo, which
knows villages too. Photon and Nominatim know the most, but they are shared public servers that block anyone
who asks too fast. So they are only asked for what is still missing, slowly, and every answer is kept.
"""

import asyncio
import gzip
import logging
import time
from collections.abc import Awaitable, Callable
from functools import lru_cache
from pathlib import Path
from typing import Protocol

import httpx

from .geo import Found, Point, Spelling, alike, plain, same_name, spelling

TOWNS = "https://geocoding-api.open-meteo.com/v1/search"
PHOTON = "https://photon.komoot.io/api/"
NOMINATIM = "https://nominatim.openstreetmap.org/search"
LANDMARKS = Path(__file__).resolve().parent.parent / "data" / "landmarks.tsv.gz"
TIMEOUT_S = 5
SMALL_KM = 15  # doubt for a tiny village: riders usually mean the town with that name
ELSEWHERE_KM = 40  # doubt for a place in another district and state than the one asked for
MAX_REMEMBERED = 5_000

log = logging.getLogger(__name__)
Ask = Callable[[httpx.AsyncClient, str, Point], Awaitable[list[Found]]]


class Memory(Protocol):
    """Keeps answers after a restart. See app/db.py."""

    async def recall(self, key: str) -> list[Found] | None: ...
    async def remember(self, key: str, places: list[Found]) -> None: ...


class _Source:
    """One server: never faster than it allows, and left alone for a while after a problem."""

    REST_S = 120

    def __init__(self, ask: Ask, at_once: int, gap_s: float = 0) -> None:
        self.ask = ask
        self.at_once, self.gap_s = at_once, gap_s
        self.turns = asyncio.Semaphore(at_once)
        self.next_at = self.resting_until = 0.0

    async def find(self, web: httpx.AsyncClient, name: str, near: Point) -> list[Found] | None:
        """None if it didn't answer, which is not the same as not knowing the place."""
        async with self.turns:
            if time.monotonic() < self.resting_until:
                return None
            wait = self.next_at - time.monotonic()
            self.next_at = max(time.monotonic(), self.next_at) + self.gap_s
            if wait > 0:
                await asyncio.sleep(wait)
            try:
                return [p for p in await self.ask(web, name, near) if is_called(p.name, name)]
            except (httpx.HTTPError, KeyError, ValueError) as problem:
                log.warning("%s rests, it failed for %r: %r", self.ask.__name__, name, problem)
                self.resting_until = time.monotonic() + self.REST_S
                return None


_known: dict[str, list[Found]] = {}


async def find_places(
    web: httpx.AsyncClient,
    name: str,
    area: str,
    near: Point,
    reach_km: float,
    memory: Memory | None = None,
) -> list[Found]:
    """Places with this name that can be found quickly. Often several, also far away. `area` is the district
    or state it should be in."""
    ours = _from_file(name, near, reach_km)
    towns = await _find((_towns,), f"town:{plain(name)}", web, name, near, memory)
    wanted = [part for part in area.split(",") if part.strip()]
    return [
        *ours,
        *(
            town
            if not wanted or any(alike(a, b) for a in wanted for b in town.area.split(","))
            else town.model_copy(update={"doubt": town.doubt + ELSEWHERE_KM})
            for town in towns
        ),
    ]


async def find_rare_places(
    web: httpx.AsyncClient, name: str, near: Point, memory: Memory | None = None
) -> list[Found]:
    """The slow way, for what find_places doesn't know."""
    key = f"any:{plain(name)}@{near.lat / 3:.0f},{near.lng / 3:.0f}"
    return await _find((_photon, _nominatim), key, web, name, near, memory)


@lru_cache(maxsize=1)
def _file() -> list[tuple[Spelling, Found]]:
    rows = gzip.decompress(LANDMARKS.read_bytes()).decode().split("\n")
    return [
        (spelling(name), Found(name=name, lat=lat, lng=lng, doubt=SMALL_KM * int(small)))
        for name, lat, lng, small in (row.split("\t") for row in rows)
    ]


@lru_cache(maxsize=16)
def _file_near(lat: float, lng: float, degrees: float) -> list[tuple[Spelling, Found]]:
    return [
        (sound, place)
        for sound, place in _file()
        if abs(place.lat - lat) < degrees and abs(place.lng - lng) < degrees
    ]


def _from_file(name: str, near: Point, reach_km: float) -> list[Found]:
    wanted = spelling(name)
    nearby = _file_near(round(near.lat), round(near.lng), round(reach_km / 100 + 0.5))
    found = [
        place
        if sound[2] == wanted[2] or sound[0] == wanted[0]
        else place.model_copy(update={"doubt": place.doubt + SMALL_KM})  # only a similar name
        for sound, place in nearby
        if same_name(sound, wanted)
    ]
    if found or len(wanted[2]) < 5:
        return found
    # "Dubare" is on the map as "Dubare Elephant Camp".
    start = plain(name) + " "
    return [
        place.model_copy(update={"doubt": place.doubt + SMALL_KM})
        for _, place in nearby
        if plain(place.name).startswith(start)
    ]


async def _find(
    sources: tuple[_Source, ...],
    key: str,
    web: httpx.AsyncClient,
    name: str,
    near: Point,
    memory: Memory | None,
) -> list[Found]:
    if key in _known:
        return _known[key]
    places = await memory.recall(key) if memory else None
    if places is None:
        answers = []
        for source in sources:
            answers.append(await source.find(web, name, near))
            if answers[-1]:
                break
        places = answers[-1] or []
        if not places and None in answers:
            return []  # somebody who may know it didn't answer, so ask again next time
        if memory:
            await memory.remember(key, places)
    if len(_known) >= MAX_REMEMBERED:
        _known.clear()
    _known[key] = places
    return places


def is_called(found: str, wanted: str) -> bool:
    """ "Belur" is not "Belur Station Road", but "Chennakeshava Temple" is
    "Chennakeshava Temple Belur"."""
    if alike(found, wanted) or same_name(spelling(found), spelling(wanted)):
        return True
    a, b = set(plain(found).split()), set(plain(wanted).split())
    return len(a & b) >= 2 and (a <= b or b <= a)


async def _ask_towns(web: httpx.AsyncClient, name: str, _near: Point) -> list[Found]:
    params = {"name": name, "count": 20, "language": "en", "countryCode": "IN"}
    response = await web.get(TOWNS, params=params, timeout=TIMEOUT_S)
    return [
        Found(
            name=town["name"],
            area=_area(town["name"], town.get("admin2"), town.get("admin1")),
            lat=town["latitude"],
            lng=town["longitude"],
            doubt=0 if town.get("population") else SMALL_KM,
        )
        for town in response.raise_for_status().json().get("results", [])
    ]


async def _ask_photon(web: httpx.AsyncClient, name: str, near: Point) -> list[Found]:
    params = {
        "q": name,
        "limit": 8,
        "lang": "en",
        "countrycode": "IN",
        "osm_tag": "!highway",
        "lat": f"{near.lat:.1f}",
        "lon": f"{near.lng:.1f}",
    }
    response = await web.get(PHOTON, params=params, timeout=TIMEOUT_S)
    places = []
    for feature in response.raise_for_status().json()["features"]:
        info = feature["properties"]
        if info.get("countrycode") != "IN" or not info.get("name"):
            continue
        lng, lat = feature["geometry"]["coordinates"]
        parts = [info.get("city") or info.get("county"), info.get("state")]
        places.append(Found(name=info["name"], area=_area(info["name"], *parts), lat=lat, lng=lng))
    return places


async def _ask_nominatim(web: httpx.AsyncClient, name: str, near: Point) -> list[Found]:
    box = f"{near.lng - 5:.0f},{near.lat + 5:.0f},{near.lng + 5:.0f},{near.lat - 5:.0f}"
    params = {
        "q": name,
        "format": "jsonv2",
        "countrycodes": "in",
        "accept-language": "en",
        "limit": 8,
        "viewbox": box,  # prefers places in here, but also finds others
    }
    response = await web.get(NOMINATIM, params=params, timeout=TIMEOUT_S)
    return [
        Found(
            name=hit["name"],
            area=", ".join(hit["display_name"].split(", ")[1:3]),
            lat=float(hit["lat"]),
            lng=float(hit["lon"]),
        )
        for hit in response.raise_for_status().json()
        if hit.get("name") and hit.get("category") != "highway"
    ]


def _area(name: str, *parts: str | None) -> str:
    return ", ".join(dict.fromkeys(part for part in parts if part and part != name))


_towns = _Source(_ask_towns, at_once=6)
_photon = _Source(_ask_photon, at_once=1, gap_s=0.4)
_nominatim = _Source(_ask_nominatim, at_once=1, gap_s=1.1)  # their rule: at most 1 per second
