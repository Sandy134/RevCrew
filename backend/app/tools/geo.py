"""Points, distances and names. Used by the place and road tools."""

import math
import re
import unicodedata

from pydantic import BaseModel


class Point(BaseModel):
    lat: float
    lng: float


class Place(Point):
    name: str
    area: str = ""


class Found(Place):
    """A search result. `doubt` is how many km of detour it is worth to take another one instead."""

    doubt: float = 0


def km_between(a: Point, b: Point) -> float:
    """Straight-line distance. The road is always longer."""
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(math.radians(b.lng - a.lng) / 2) ** 2
    )
    return 12_742 * math.asin(math.sqrt(min(1.0, h)))


def plain(name: str) -> str:
    """ "Lepākshi " -> "lepakshi"."""
    letters = unicodedata.normalize("NFD", name)
    text = "".join(c for c in letters if not unicodedata.combining(c)).lower()
    return re.sub(r"[^\w]+", " ", text).strip()


def alike(a: str, b: str) -> bool:
    """Same name apart from a typo or another spelling: "Mysore" and "Mysuru"."""
    a, b = plain(a), plain(b)
    if not a or not b:
        return False
    return _edits(a, b) <= max(len(a), len(b)) / 3


def _edits(a: str, b: str) -> int:
    """How many letters to add, remove or change to get from one to the other."""
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(row[j] + 1, new[j - 1] + 1, row[j - 1] + (x != y)))
        row = new
    return row[-1]


# Words that say what a place is. "Kunzum La" and "Kunzum Pass" are the same pass.
_KINDS = {
    word: kind
    for kind, words in {
        "pass": "la pass top",
        "falls": "falls fall waterfall waterfalls",
        "lake": "lake tal tso sarovar",
        "fort": "fort qila killa",
        "ghat": "ghat ghats",
        "monastery": "monastery gompa",
        "temple": "temple mandir",
        "view": "viewpoint view point",
        "peak": "peak",
        "hills": "hill hills",
        "beach": "beach",
        "caves": "cave caves",
        "dam": "dam",
    }.items()
    for word in words.split()
}


Spelling = tuple[str, str, str]


def spelling(name: str) -> Spelling:
    """The name as it sounds without the kind of place, that kind if the name says so, and all of it. Indian names are written in many
    ways: "Khoksar" and "Koksar", "Talakaveri" and "Tala Kaberi"."""
    words = plain(re.sub(r"\(.*?\)", " ", name)).split()
    full, kind = _sound("".join(words)), ""
    while len(words) > 1 and words[-1] in _KINDS:
        kind = _KINDS[words.pop()]
    return _sound("".join(words)), kind, full


def _sound(text: str) -> str:
    text = re.sub(r"c(?!h)", "k", text).replace("au", "a")  # Cauvery, Kaveri
    for old, new in (("ee", "i"), ("oo", "u"), ("ey", "i"), ("y", "i"), ("w", "v"), ("b", "v")):
        text = text.replace(old, new)
    text = re.sub(r"(?<!^)h", "", text)
    return re.sub(r"(.)\1+", r"\1", text)


def same_name(a: Spelling, b: Spelling) -> bool:
    """Stricter than alike. For lists where a similar name is probably another place."""
    if a[2] == b[2]:
        return True
    if a[1] != b[1] and a[1] and b[1]:
        return False
    if a[0] == b[0]:
        return True
    shorter = min(len(a[0]), len(b[0]))
    allowed = 2 if shorter >= 14 else 1 if shorter >= 5 else 0
    if abs(len(a[0]) - len(b[0])) > allowed or a[0][:1] != b[0][:1]:
        return False
    return _edits(a[0], b[0]) <= allowed


def mentions(text: str, name: str, loose: bool = False) -> bool:
    """Whether the name is somewhere in the text, also in another spelling. `loose` also takes "Mysore" for
    "Mysuru"."""
    words = plain(text).split()
    wanted, _, full = spelling(name)
    for size in range(1, min(len(plain(name).split()) + 2, len(words)) + 1):
        for i in range(len(words) - size + 1):
            some = " ".join(words[i : i + size])
            if loose and alike(some, name):
                return True
            part = spelling(some)
            if full == part[2] or wanted == part[0] or same_name(part, (wanted, "", full)):
                return True
    return False


def encode_line(line: list[Point]) -> str:
    """Google's "encoded polyline" with 5 decimals, the same as mobile/src/lib/roads.ts."""
    text: list[str] = []
    last = [0, 0]
    for point in line:
        for i, degrees in enumerate((point.lat, point.lng)):
            value = round(degrees * 1e5)
            change, last[i] = value - last[i], value
            bits = ~(change << 1) if change < 0 else change << 1
            while bits >= 0x20:
                text.append(chr((0x20 | (bits & 0x1F)) + 63))
                bits >>= 5
            text.append(chr(bits + 63))
    return "".join(text)


def decode_line(text: str, decimals: int = 5) -> list[Point]:
    line: list[Point] = []
    last = [0, 0]
    at = 0
    while at < len(text):
        for i in range(2):
            bits = shift = 0
            while True:
                chunk = ord(text[at]) - 63
                at += 1
                bits |= (chunk & 0x1F) << shift
                shift += 5
                if chunk < 0x20:
                    break
            last[i] += ~(bits >> 1) if bits & 1 else bits >> 1
        line.append(Point(lat=last[0] / 10**decimals, lng=last[1] / 10**decimals))
    return line
