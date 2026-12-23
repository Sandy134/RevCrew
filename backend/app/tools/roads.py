"""Real road distance and riding time. The same two free servers as mobile/src/lib/roads.ts."""

import asyncio
import itertools
import json
import logging
import math

import httpx
from pydantic import BaseModel

from .geo import Point, decode_line, km_between

VALHALLA = "https://valhalla1.openstreetmap.de/route"
OSRM = "https://router.project-osrm.org/route/v1/driving"
TIMEOUT_S = 10
MAX_POINTS = 300
# OSRM times are for a car on empty roads. Real rides on Indian highways take about this much longer. In the
# hills it is more, but there Valhalla's times are used.
OSRM_TIME_FACTOR = 1.7
DETOUR = 1.06

log = logging.getLogger(__name__)
# Shared public servers: only a few requests at a time.
_turns = asyncio.Semaphore(2)


class Leg(BaseModel):
    km: float
    minutes: float


class Road(BaseModel):
    legs: list[Leg]
    line: list[Point]


async def road_through(web: httpx.AsyncClient, path: list[Point]) -> Road | None:
    """The way through these places on a motorcycle, with one leg between each two of them.
    None if no server has an answer."""
    async with _turns:
        bike, car = await asyncio.gather(_try(_ask_valhalla, web, path), _try(_ask_osrm, web, path))
    if not bike or not car:
        return bike or car
    # Where bikes may not use an expressway, Valhalla can make long detours over village roads. Real riders
    # take the old highway next to it, which is about as long as the car's way.
    detours = [mine.km > other.km * DETOUR for mine, other in zip(bike.legs, car.legs, strict=True)]
    return Road(
        legs=[
            other if detour else mine
            for mine, other, detour in zip(bike.legs, car.legs, detours, strict=True)
        ],
        line=car.line if any(detours) else bike.line,
    )


async def _try(ask, web: httpx.AsyncClient, path: list[Point]) -> Road | None:
    try:
        road = await ask(web, path)
        return road if len(road.legs) == len(path) - 1 else None
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as problem:
        log.warning("%s has no road: %r", ask.__name__, problem)
        return None


async def _ask_valhalla(web: httpx.AsyncClient, path: list[Point]) -> Road:
    straight = sum(km_between(a, b) for a, b in itertools.pairwise(path))
    question = {
        "locations": [{"lat": p.lat, "lon": p.lng} for p in path],
        "costing": "motorcycle",
        "directions_type": "none",
        "units": "kilometers",
        "generalize": max(10, round(straight)),  # metres of detail to drop: more on long trips
    }
    # Without spaces: they would be sent as "+", which this server doesn't understand.
    text = json.dumps(question, separators=(",", ":"))
    response = await web.get(VALHALLA, params={"json": text}, timeout=TIMEOUT_S)
    legs = response.raise_for_status().json()["trip"]["legs"]
    return Road(
        legs=[
            Leg(km=leg["summary"]["length"], minutes=leg["summary"]["time"] / 60) for leg in legs
        ],
        line=_thin([point for leg in legs for point in decode_line(leg["shape"], 6)]),
    )


async def _ask_osrm(web: httpx.AsyncClient, path: list[Point]) -> Road:
    places = ";".join(f"{p.lng:.5f},{p.lat:.5f}" for p in path)
    params = {"overview": "simplified", "geometries": "polyline"}
    response = await web.get(f"{OSRM}/{places}", params=params, timeout=TIMEOUT_S)
    route = response.raise_for_status().json()["routes"][0]
    return Road(
        legs=[
            Leg(km=leg["distance"] / 1000, minutes=leg["duration"] / 60 * OSRM_TIME_FACTOR)
            for leg in route["legs"]
        ],
        line=_thin(decode_line(route["geometry"])),
    )


def _thin(line: list[Point]) -> list[Point]:
    step = math.ceil(len(line) / MAX_POINTS) or 1
    return [p for i, p in enumerate(line) if i % step == 0 or i == len(line) - 1]
