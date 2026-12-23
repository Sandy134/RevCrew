import asyncio
import itertools
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app
from app.planner import ai, build, service
from app.planner.models import AiReply, RideFacts, Wishes
from app.planner.prompt import facts_text, plan_text
from app.tools import places
from app.tools.geo import Found, Place, Point, decode_line, encode_line, km_between, spelling
from app.tools.geo import same_name as same
from app.tools.roads import Leg, Road

START = Place(name="Hebbal", area="Bengaluru, Karnataka", lat=13.0358, lng=77.597)
MADIKERI = Place(name="Madikeri", area="Kodagu, Karnataka", lat=12.4244, lng=75.7382)
RIDE = RideFacts(
    ride_type="touring",
    start=START,
    destination=MADIKERI,
    round_trip=True,
    starts_at=datetime.fromisoformat("2027-01-22T06:00+05:30"),
    ends_at=datetime.fromisoformat("2027-01-23T18:00+05:30"),
    distance_km=530,
    riding_min=720,
    riders=6,
    bike="Himalayan 450",
)
MAP = {
    "Hassan": [
        Found(name="Hassan", lat=28.0, lng=77.0),  # another one, near Delhi
        Found(name="Hassan", lat=13.007, lng=76.096),
    ],
    "Mysuru": [Found(name="Mysuru", lat=12.305, lng=76.655)],
}


def halt(place, *types, minutes=30, area="Karnataka"):
    return {"place": place, "area": area, "types": types, "minutes": minutes, "note": "Good dosa."}


def reply(days, kind="plan", total=None, text="Here you go.", asked=(), late_ok=False):
    return AiReply(
        kind=kind,
        reply=text,
        title="Coffee run",
        total_days=len(days) if total is None else total,
        days=[
            {"day": n, "title": f"Day {n}", "start_time": "06:00", "halts": halts}
            for n, halts in days.items()
        ],
        tips=["Carry cash."],
        asked=list(asked),
        late_ok=late_ok,
    )


TWO_DAYS = reply(
    {
        1: [halt("Hassan", "food", "fuel"), halt("Madikeri", "stay")],
        2: [
            halt("Mysuru, Mysuru, Karnataka", "food", "fuel", area=""),
            halt("Bengaluru", "finish"),
        ],
    }
)


@pytest.fixture(autouse=True)
def fake_map(monkeypatch):
    """40 km/h in a straight line, and only the places in MAP."""

    async def find(_web, name, *_):
        return MAP.get(name, [])

    async def road(_web, path):
        legs = [km_between(a, b) for a, b in itertools.pairwise(path)]
        return Road(legs=[Leg(km=km, minutes=km * 1.5) for km in legs], line=path)

    monkeypatch.setattr(build, "find_places", find)
    monkeypatch.setattr(build, "find_rare_places", find)
    monkeypatch.setattr(build, "road_through", road)


def make(answer, before=None):
    return asyncio.run(build.measure(None, build.merge(answer, before, RIDE), RIDE))


def test_places_roads_and_times():
    plan = make(TWO_DAYS)
    hassan, madikeri = plan.days[0].halts
    assert hassan.at == Point(lat=13.007, lng=76.096)  # not the one near Delhi
    assert hassan.arrive == "10:05"
    assert (madikeri.at.lat, madikeri.types) == (12.4244, ["stay"])  # the ride's own destination
    assert plan.days[1].start.name == "Madikeri"
    mysuru, end = plan.days[1].halts
    assert (mysuru.place, mysuru.area) == ("Mysuru", "Mysuru, Karnataka")
    assert (end.place, end.at.lat, end.types) == (
        "Hebbal",
        13.0358,
        ["finish"],
    )  # not the city's middle
    assert plan.km == pytest.approx(sum(day.km for day in plan.days), abs=0.2)
    assert "Mysuru" in plan_text(plan)


def test_changing_one_day_keeps_the_other():
    before = make(TWO_DAYS)
    change = reply({1: [halt("Mysuru", "food"), halt("Madikeri", "stay")]}, total=2)
    after = make(change, before.model_copy(deep=True))
    assert [h.place for h in after.days[0].halts] == ["Mysuru", "Madikeri"]
    assert after.days[1].halts == before.days[1].halts


def test_unknown_place_stays_without_a_time():
    plan = make(reply({1: [halt("Hogwarts", "sight"), halt("Madikeri", "stay")]}))
    assert plan.days[0].halts[0].at is None
    assert plan.days[0].halts[0].arrive is None
    assert plan.days[0].halts[1].arrive
    assert "Not found on the map: Hogwarts" in plan.days[0].warnings[0]


def test_same_town_twice_is_one_halt_and_the_start_is_none():
    first = [halt("Hebbal", "fuel"), halt("Hassan", "food"), halt("Hassan", "stay")]
    plan = make(reply({1: first, 2: [halt("Bengaluru", "finish")]}))
    [only] = plan.days[0].halts
    assert (only.place, only.types) == ("Hassan", ["food", "stay"])


def test_missing_and_too_many_days():
    for bad in (
        reply({2: [halt("Hassan", "stay")]}, total=2),
        reply({1: [halt("Hassan")]}, total=40),
    ):
        with pytest.raises(ValueError, match="days are missing"):
            build.merge(bad, None, RIDE)


def test_warnings_and_flaws(monkeypatch):
    async def slow(_web, path):
        return Road(legs=[Leg(km=230, minutes=400) for _ in path[1:]], line=path)

    monkeypatch.setattr(build, "road_through", slow)
    plan = make(TWO_DAYS)
    text = " ".join(plan.days[0].warnings)
    assert "13 hours on the bike" in text
    assert "after dark" in text
    assert "230 km without" in text or "460 km without" in text
    assert "too long" in " ".join(build.flaws(plan, {1}, RIDE, Wishes()))
    assert build.flaws(plan, set(), RIDE, Wishes()) == []


def test_a_tea_far_off_the_way_is_taken_out(monkeypatch):
    # Really happened: "Shiradi Ghat" near the coast, between Hassan and Madikeri.
    ghat = [Found(name="Shiradi Ghat", lat=13.08, lng=75.09)]
    monkeypatch.setitem(MAP, "Shiradi Ghat", ghat)
    way = [halt("Hassan", "food", "fuel"), halt("Shiradi Ghat", "break"), halt("Madikeri", "stay")]
    plan = make(reply({1: way, 2: [halt("Mysuru", "fuel"), halt("Bengaluru", "finish")]}))
    assert "Shiradi Ghat is about" in build.flaws(plan, {1}, RIDE, Wishes())[0]
    before = plan.days[0].km
    plan = asyncio.run(build.straighten(None, plan, RIDE, Wishes()))
    assert [h.place for h in plan.days[0].halts] == ["Hassan", "Madikeri"]
    assert plan.days[0].km < before - 80
    assert build.flaws(plan, {1, 2}, RIDE, Wishes()) == []


def test_a_day_trip_and_a_far_sight_stay(monkeypatch):
    monkeypatch.setitem(MAP, "Agumbe", [Found(name="Agumbe", lat=13.50, lng=75.09)])
    for kind in ("sight", "food"):
        trip = [halt("Agumbe", kind), halt("Hebbal", "finish")]
        plan = asyncio.run(build.straighten(None, make(reply({1: trip})), RIDE, Wishes()))
        assert [h.place for h in plan.days[0].halts] == ["Agumbe", "Hebbal"]


PEAK = Found(name="Mandalapatti", lat=12.546, lng=75.702)
WITH_PEAK = {
    1: [halt("Hassan", "food", "fuel"), halt("Madikeri", "stay")],
    2: [halt("Mandalpatti", "break"), halt("Mysuru", "fuel"), halt("Bengaluru", "finish")],
}


@pytest.mark.parametrize("peak", [PEAK, Found(name="Mangalpady", lat=12.669, lng=74.91)])
def test_what_the_rider_asks_for_stays(monkeypatch, peak):
    """Really happened: the AI added Mandalpatti and the app told it to take it out again."""
    monkeypatch.setitem(MAP, "Mandalpatti", [peak])
    db = FakeDb()
    text = "Plz add mandalpatti somehow"
    take_turn(monkeypatch, reply(WITH_PEAK, asked=["Mandalpatti"]), db, text, then=[TWO_DAYS])
    saved = db.calls[-1][1]["p_plan"]
    assert "Mandalpatti" in [h["place"] for h in saved["days"][1]["halts"]]


def test_a_forgotten_wish_goes_back_to_the_ai(monkeypatch):
    monkeypatch.setitem(MAP, "Mandalpatti", [PEAK])
    db = FakeDb()
    wrong = reply(
        {1: TWO_DAYS.model_dump()["days"][0]["halts"], 2: WITH_PEAK[2][1:]}, asked=["Mandalpatti"]
    )
    take_turn(monkeypatch, wrong, db, "Add mandalpatti", then=[reply(WITH_PEAK)])
    saved = db.calls[-1][1]["p_plan"]
    assert "Mandalpatti" in [h["place"] for h in saved["days"][1]["halts"]]


def test_the_ai_cannot_protect_its_own_ideas():
    answer = reply({}, asked=["Mysuru", "Shiradi Ghat"])
    assert build.wishes(answer, ["add mysore"], RIDE).places == ["Mysuru"]


def test_the_plan_has_to_reach_the_destination():
    elsewhere = reply({1: [halt("Hassan", "stay")], 2: [halt("Bengaluru", "finish")]})
    plan = make(elsewhere)
    wish = build.wishes(elsewhere, ["Plan it"], RIDE)
    assert build.forgotten(plan, wish) == ["Madikeri"]
    assert "has to go to Madikeri" in build.flaws(plan, {1, 2}, RIDE, wish)[0]
    assert build.forgotten(make(TWO_DAYS), wish) == []
    skip = build.wishes(elsewhere, ["Skip madikeri this time"], RIDE)
    assert build.forgotten(plan, skip) == []


def test_late_is_fine_if_the_rider_says_so(monkeypatch):
    async def slow(_web, path):
        return Road(legs=[Leg(km=230, minutes=330) for _ in path[1:]], line=path)

    monkeypatch.setattr(build, "road_through", slow)
    day = make(TWO_DAYS).days[0]
    assert build.too_long(day, Wishes())
    assert not build.too_long(day, Wishes(late_ok=True))


def test_a_doubtful_place_far_away_is_looked_up_again(monkeypatch):
    wrong = Found(name="Mangalpady", lat=12.669, lng=74.91, doubt=15)
    monkeypatch.setitem(MAP, "Mandalpatti", [wrong])

    async def rare(_web, name, *_):
        return [PEAK] if name == "Mandalpatti" else []

    monkeypatch.setattr(build, "find_rare_places", rare)
    assert make(reply(WITH_PEAK)).days[1].halts[0].at.lat == 12.546


def test_facts_have_no_names_of_riders():
    text = facts_text(RIDE)
    assert "Days: 2" in text
    assert "Fri 22 Jan 2027, 06:00" in text


def test_spelling():
    for a, b in [
        ("Khoksar", "Koksar"),
        ("Talakaveri", "Tala Kaberi"),
        ("Kunzum La", "Kunzum Pass"),
        ("Talacauvery", "Talakaveri"),
    ]:
        assert same(spelling(a), spelling(b)), (a, b)
    for a, b in [("Malshej Ghat", "Munshi Ghat"), ("Abbey Falls", "Abbey Fort"), ("Leh", "Lah")]:
        assert not same(spelling(a), spelling(b)), (a, b)


def test_landmark_file():
    peak = places._from_file("Mandalpatti", Point(lat=12.7, lng=76.6), 350)
    assert peak
    assert all(km_between(place, PEAK) < 2 for place in peak)
    for name, spot in {"Dubare": (12.37, 75.90), "Talacauvery": (12.39, 75.49)}.items():
        near = Point(lat=spot[0], lng=spot[1])
        found = places._from_file(name, Point(lat=12.7, lng=76.6), 350)
        assert any(km_between(place, near) < 5 for place in found), name
    found = places._from_file("Baralacha La", Point(lat=33, lng=77.4), 200)
    assert any(km_between(place, Point(lat=32.76, lng=77.42)) < 5 for place in found)


def test_line_there_and_back():
    line = [Point(lat=12.34567, lng=77.5), Point(lat=-1.5, lng=-0.00001)]
    assert decode_line(encode_line(line)) == line


class FakeDb:
    def __init__(self, state="go", plan=None):
        self.calls, self.state, self.plan = [], state, plan

    async def call(self, function, **values):
        self.calls.append((function, values))
        if function == "start_ai_turn":
            ride = {
                "ride_type": "touring",
                "start_name": "Hebbal, Bengaluru, Karnataka",
                "start_lat": 13.0358,
                "start_lng": 77.597,
                "destination_name": "Madikeri, Kodagu, Karnataka",
                "destination_lat": 12.4244,
                "destination_lng": 75.7382,
                "stops": [],
                "round_trip": True,
                "starts_at": "2027-01-22T00:30:00+00:00",
                "ends_at": "2027-01-23T12:30:00+00:00",
                "distance_km": 530,
                "riding_min": 720,
            }
            return {
                "state": self.state,
                "ride": ride,
                "riders": 2,
                "bike": None,
                "plan": self.plan,
                "history": [],
            }
        return True if function == "fail_ai_turn" else {"saved": True}


def take_turn(monkeypatch, answer, db, text="Plan it", then=()):
    """`then` is what the AI answers when it is asked to correct its plan. Without it, the same again."""
    answers = [answer, *then]

    async def ask(_settings, messages, _limit, spent):
        answer = answers.pop(0) if len(answers) > 1 else answers[0]
        spent.append(ai.Usage(model="m", usd=0.001, ok=not isinstance(answer, Exception)))
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(ai, "ask", ask)
    news = []
    turn = {"p_user_id": "u", "p_ride_id": "r", "p_message_id": "m"}
    asyncio.run(service.take_turn(Settings(), db, None, turn, text, news.append))
    return news


def test_turn_saves_the_plan(monkeypatch):
    db = FakeDb()
    news = take_turn(monkeypatch, TWO_DAYS, db)
    assert news == [{"step": "thinking"}, {"step": "checking"}, {"done": {"saved": True}}]
    name, saved = db.calls[-1]
    assert name == "finish_ai_turn"
    assert len(saved["p_plan"]["days"]) == 2
    assert saved["p_usage"][0]["usd"] == 0.001


def test_a_day_that_stays_too_long_gets_two_fixes_at_most(monkeypatch):
    async def slow(_web, path):
        return Road(legs=[Leg(km=230, minutes=400) for _ in path[1:]], line=path)

    monkeypatch.setattr(build, "road_through", slow)
    db = FakeDb()
    news = take_turn(monkeypatch, TWO_DAYS, db)
    assert news.count({"step": "improving"}) == service.MAX_FIXES
    assert len(db.calls[-1][1]["p_usage"]) == 1 + service.MAX_FIXES
    assert news[-1] == {"done": {"saved": True}}  # still saved, with a warning


def test_off_topic_never_shows_what_the_ai_wrote(monkeypatch):
    db = FakeDb()
    take_turn(monkeypatch, reply({}, kind="off_topic", text="Kohli is a cricketer"), db)
    assert db.calls[-1][1]["p_reply"] == service.OFF_TOPIC


def test_failed_turn_gives_the_credit_back(monkeypatch):
    db = FakeDb()
    news = take_turn(monkeypatch, ai.AiFailed(), db)
    assert db.calls[-1][0] == "fail_ai_turn"
    assert db.calls[-1][1]["p_usage"][0]["usd"] == 0.001
    assert "credit back" in news[-1]["message"]


def test_no_credits_never_reaches_the_ai(monkeypatch):
    db = FakeDb(state="no_credits")
    assert take_turn(monkeypatch, AssertionError(), db)[0]["error"] == "no_credits"
    assert len(db.calls) == 1


def test_needs_a_login():
    with TestClient(app) as web:
        ride = "00000000-0000-0000-0000-000000000000"
        assert (
            web.post(f"/planner/{ride}/messages", json={"id": ride, "text": "Hi"}).status_code
            == 401
        )
