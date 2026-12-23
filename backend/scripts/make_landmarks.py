"""Builds app/data/landmarks.tsv.gz: towns, passes, waterfalls, forts, viewpoints
and other halts in India.

The planner looks these up offline, because the free place searches block or miss many of them. Only needed
again to refresh the data, about once a year. Takes a minute.

    .venv\\Scripts\\python scripts\\make_landmarks.py FOLDER

FOLDER is where the downloads go (about 20 MB). They can be deleted afterwards.
Data: OpenStreetMap contributors (ODbL) and GeoNames (CC BY 4.0).
"""

import gzip
import io
import json
import sys
import zipfile
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.tools.geo import plain

OUT = Path(__file__).resolve().parent.parent / "app" / "data" / "landmarks.tsv.gz"
OVERPASS = "https://overpass-api.de/api/interpreter"
GEONAMES = "https://download.geonames.org/export/dump/IN.zip"
AGENT = {"User-Agent": "RevCrew/0.1 (yearly landmark build)"}

FAMOUS = '["name"]["wikidata"]'  # only the ones that are in Wikidata, or there would be too many
QUERIES = {
    "land.json": [
        '["natural"="waterfall"]["name"]',
        '["mountain_pass"="yes"]["name"]',
        '["natural"="saddle"]["name"]',
        '["historic"~"^(fort|castle|monument)$"]["name"]',
        '["tourism"~"^(viewpoint|attraction)$"]["name"]',
    ],
    "more.json": [
        '["amenity"="monastery"]["name"]',
        '["historic"~"^(monastery|archaeological_site|ruins|palace)$"]["name"]',
        f'["water"~"^(lake|reservoir)$"]{FAMOUS}',
        '["natural"="beach"]["name"]',
        '["leisure"="nature_reserve"]["name"]',
        '["boundary"="national_park"]["name"]',
        '["waterway"="dam"]["name"]',
        f'["amenity"="place_of_worship"]{FAMOUS}',
    ],
    "peaks.json": ['["natural"="peak"]["name"]'],
    "falls.json": [
        '["waterway"="waterfall"]["name"]',
        f'["natural"="water"]{FAMOUS}',
        '["natural"="hot_spring"]["name"]',
        f'["tourism"~"^(museum|theme_park|zoo)$"]{FAMOUS}',
    ],
}
# GeoNames kinds that bikers stop at.
KINDS = set(
    "PASS GAP HLT LCTY FT MSTY TMPL MT PK HLL FLLS LK LKS RSV RSVT SPNG DAM PRK BCH PAL CAVE HSTS MNMT MUS".split()  # noqa: SIM905
)


def download(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=120, headers=AGENT, follow_redirects=True) as web:
        for file, filters in QUERIES.items():
            if (folder / file).exists():
                continue
            parts = "".join(f"nwr{f}(area.a);" for f in filters)
            query = (
                '[out:json][timeout:90];area["ISO3166-1"="IN"][admin_level=2]->.a;'
                f"({parts});out center tags;"
            )
            (folder / file).write_bytes(
                web.post(OVERPASS, data={"data": query}).raise_for_status().content
            )
        if not (folder / "IN.zip").exists():
            (folder / "IN.zip").write_bytes(web.get(GEONAMES).raise_for_status().content)


def rows(folder: Path):
    """(names, lat, lng, whether it is only a small village)"""
    for file in QUERIES:
        for item in json.loads((folder / file).read_text(encoding="utf8"))["elements"]:
            tags, spot = item["tags"], item.get("center", item)
            names = [
                tags.get(k, "") for k in ("name:en", "name", "alt_name", "int_name", "old_name")
            ]
            yield [n for text in names for n in text.split(";")], spot["lat"], spot["lon"], False
    with zipfile.ZipFile(folder / "IN.zip") as archive:
        for line in io.TextIOWrapper(archive.open("IN.txt"), encoding="utf8"):
            f = line.split("\t")
            lat, lng = float(f[4]), float(f[5])
            # Villages are left out, except in the high Himalaya, where a few tents are a night halt.
            himalaya = lat > 31.5 and lng > 76 or lat > 27.2 and 88 < lng < 97.5
            if f[7] in KINDS or f[6] == "P" and (himalaya or int(f[14] or 0) > 0):
                small = f[6] == "P" and not int(f[14] or 0)
                yield [f[1], f[2], *f[3].split(",")], lat, lng, small


def main() -> None:
    folder = Path(sys.argv[1])
    download(folder)
    seen, lines = set(), []
    for names, lat, lng, small in rows(folder):
        # Only names that can be typed: the AI writes in Latin letters.
        names = [" ".join(n.split()) for n in names]
        names = [n for n in dict.fromkeys(names) if plain(n).isascii() and 2 < len(plain(n)) < 60]
        for name in names[:12]:
            key = (plain(name), round(lat, 1), round(lng, 1))
            if key not in seen:
                seen.add(key)
                lines.append(f"{name}\t{lat:.4f}\t{lng:.4f}\t{small:d}")
    OUT.parent.mkdir(exist_ok=True)
    text = "\n".join(sorted(lines)).encode()
    OUT.write_bytes(gzip.compress(text, 9, mtime=0))
    print(f"{len(lines)} names, {OUT.stat().st_size / 1e6:.1f} MB -> {OUT}")


if __name__ == "__main__":
    main()
