"""What the AI writes, and the finished plan the app shows."""

from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.tools.geo import Place, Point

INDIA_TIME = timezone(timedelta(hours=5, minutes=30))
MAX_DAYS = 15

HaltType = Literal["fuel", "food", "sight", "break", "stay", "finish"]
Kind = Literal["plan", "question", "answer", "off_topic"]
Clock = Annotated[str, StringConstraints(pattern=r"^([01]?\d|2[0-3]):[0-5]\d$")]


# ---------- What the AI writes. Every word here costs tokens. ----------


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AiHalt(_Strict):
    place: str = Field(description="Town or landmark, exactly as on a map")
    area: str = Field(description="District or state")
    types: list[HaltType]
    minutes: int = Field(description="How long to stop. 0 for stay and finish")
    note: str = Field(description="Under 14 words: why stop here, or what to eat or see")

    @field_validator("types")
    @classmethod
    def at_least_one(cls, types: list[HaltType]) -> list[HaltType]:
        return list(dict.fromkeys(types)) or ["break"]


class AiDay(_Strict):
    day: int
    title: str = Field(description="Under 6 words")
    start_time: Clock = Field(description="24-hour HH:MM")
    halts: list[AiHalt]


class AiReply(_Strict):
    kind: Kind
    reply: str = Field(description="What to say to the rider. Under 45 words. Empty if off_topic")
    title: str = Field(description="Name of the whole trip, under 6 words. Empty without a plan")
    total_days: int = Field(description="Days in the whole plan. 0 without a plan")
    days: list[AiDay] = Field(description="Only new or changed days. Empty without a plan")
    tips: list[str] = Field(description="At most 4, under 20 words each. Empty without a plan")
    asked: list[str] = Field(
        description="Places the rider asked for in this chat and still wants, spelled as in the halts"
    )
    late_ok: bool = Field(description="True if the rider said a long day or a late arrival is fine")


# ---------- The ride, as far as the AI may know it: no names of riders ----------


class RideFacts(BaseModel):
    ride_type: str
    start: Place
    stops: list[Place] = []
    back_stops: list[Place] = []
    destination: Place
    round_trip: bool
    starts_at: datetime
    ends_at: datetime | None
    distance_km: float | None
    riding_min: int | None
    riders: int
    bike: str | None

    @property
    def days(self) -> int:
        if not self.ends_at:
            return 1
        first, last = (t.astimezone(INDIA_TIME).date() for t in (self.starts_at, self.ends_at))
        return max(1, (last - first).days + 1)

    @property
    def end(self) -> Place:
        return self.start if self.round_trip else self.destination


class Wishes(BaseModel):
    """What the rider said they want. Stronger than anything the app thinks is sensible."""

    places: list[str] = []
    route: list[Place] = []  # the ride's own stops and destination
    late_ok: bool = False


# ---------- The finished plan: public.itineraries.content ----------


class Halt(BaseModel):
    place: str
    area: str
    types: list[HaltType]
    minutes: int
    note: str
    # None if the map doesn't know the place. The app then asks the rider to check it.
    at: Point | None = None
    # From the halt before, by road. None if no road was found.
    km: float | None = None
    ride_minutes: int | None = None
    arrive: Clock | None = None


class Day(BaseModel):
    day: int
    title: str
    start_time: Clock
    start: Place
    halts: list[Halt]
    km: float | None = None
    ride_minutes: int | None = None
    route: str | None = None  # encoded polyline
    warnings: list[str] = []


class Plan(BaseModel):
    title: str
    days: list[Day]
    tips: list[str]
    km: float | None = None
    ride_minutes: int | None = None
