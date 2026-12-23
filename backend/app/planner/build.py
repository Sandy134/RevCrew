"""Turns what the AI wrote into a plan with real places, roads and times. No AI, so no cost."""

import asyncio
import math

import httpx

from app.tools.geo import (
    Place,
    Point,
    alike,
    encode_line,
    km_between,
    mentions,
    same_name,
    spelling,
)
from app.tools.places import Memory, find_places, find_rare_places, is_called
from app.tools.roads import Road, road_through

from .models import MAX_DAYS, AiDay, AiReply, Day, Halt, Plan, RideFacts, Wishes

MAX_HALTS = 10
MAX_TIPS = 4
# Leaving a halt off the map "costs" this many km. A place that needs a longer detour is another place
# with the same name.
UNKNOWN_KM = 250
NEAR_END_KM = 40
DROPPED_PIN = "Dropped pin"  # what the app calls a place without a name
DOUBTFUL_KM = 15  # a search result with this much doubt may be another place
RARE_S = 8  # the longest the rider waits for the slow place searches

LONG_DAY_MIN = 9 * 60
DARK = 18 * 60 + 45
FUEL_KM = 200
# Past these, the AI gets one chance to correct its plan.
TOO_LONG_MIN = 10.5 * 60
TOO_LATE = 20 * 60
LATE_OK_MIN = 13 * 60  # if the rider said that late is fine
LATE_OK = 23 * 60 + 30
NO_FUEL_KM = 250
# How far off the way a halt may be, in a straight line. Nobody rides further for a tea or fuel, and a place that
# seems to be is often another one with the same name.
OFF_WAY_KM = 20
OFF_WAY_SHARE = 0.15  # on a long stretch, the normal road isn't straight either
NEXT_TO_KM = 15
DROP_KM = 30  # taken out if the AI can't do better
OFF_WAY_SIGHT_KM = 80


def merge(reply: AiReply, before: Plan | None, ride: RideFacts) -> Plan:
    """The whole plan after this reply. Days the AI didn't send stay as they were."""
    days = {day.day: day for day in before.days} if before else {}
    days |= {day.day: _fresh(day) for day in reply.days}
    total = reply.total_days or max(days)
    if total > MAX_DAYS or any(n not in days for n in range(1, total + 1)):
        raise ValueError(f"days are missing: {sorted(days)} of {total}")
    tips = [short(tip, 180) for tip in reply.tips if tip.strip()][:MAX_TIPS]
    title = short(reply.title, 60) or (
        before.title if before else f"Ride to {ride.destination.name}"
    )
    return Plan(
        title=title,
        days=[days[n] for n in range(1, total + 1)],
        tips=tips or (before.tips if before else []),
    )


def _fresh(day: AiDay) -> Day:
    halts: list[Halt] = []
    for halt in day.halts:
        # "Kunigal, Tumakuru, Karnataka" is the place and the area in one.
        place, _, rest = halt.place.partition(",")
        if not place.strip():
            continue
        minutes = min(max(halt.minutes, 0), 480)
        if halts and alike(
            halts[-1].place, place
        ):  # lunch in a town, then the night in the same town
            halts[-1].types = list(dict.fromkeys([*halts[-1].types, *halt.types]))
            halts[-1].minutes += minutes
            continue
        halts.append(
            Halt(
                place=short(place, 80),
                area=short(halt.area or rest, 80),
                types=halt.types,
                minutes=minutes,
                note=short(halt.note, 140),
            )
        )
    if not halts:
        raise ValueError(f"day {day.day} has no halts")
    # `start` is filled in by measure, from the day before.
    return Day(
        day=day.day,
        title=short(day.title, 60),
        start_time=day.start_time,
        start=Place(name="", lat=0, lng=0),
        halts=halts[:MAX_HALTS],
    )


def short(text: str, limit: int) -> str:
    """Cuts at the end of a sentence if there is one, or else after a word."""
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    if (stop := max(cut.rfind(". "), cut.rfind("; "))) > limit / 3:
        return cut[:stop].rstrip(";") + "."
    return cut.rsplit(" ", 1)[0].rstrip(",;:-–") + "…"


async def measure(
    web: httpx.AsyncClient, plan: Plan, ride: RideFacts, memory: Memory | None = None
) -> Plan:
    """Puts every halt on the map and every day on the road, then works out the times."""
    _tidy_ends(plan, ride)
    await _locate(web, plan, ride, memory)
    _snap_end(plan, ride)

    start = ride.start
    for day in plan.days:
        # A halt where the day begins is not a halt. The AI sometimes lists it anyway.
        while len(day.halts) > 1 and _same_spot(day.halts[0], start):
            day.halts.pop(0)
        if day.start != start:
            day.start, day.route = start, None
        last = day.halts[-1]
        start = (
            Place(name=last.place, area=last.area, **last.at.model_dump())
            if last.at
            else _last_known(day)
        )

    await asyncio.gather(*(_ride(web, day) for day in plan.days))
    _warn(plan)
    if all(day.km is not None for day in plan.days):
        plan.km = round(sum(day.km for day in plan.days), 1)
        plan.ride_minutes = sum(day.ride_minutes for day in plan.days)
    else:
        plan.km = plan.ride_minutes = None
    return plan


def _tidy_ends(plan: Plan, ride: RideFacts) -> None:
    """Every day ends with a night's stay, and only the last one with the finish."""
    for day in plan.days:
        end = day.halts[-1]
        final = day is plan.days[-1]
        for halt in day.halts:
            halt.types = [t for t in halt.types if t not in ("stay", "finish")]
            if halt is end:
                halt.types.append("finish" if final else "stay")
                halt.minutes = 0
            halt.types = halt.types or ["break"]


def _snap_end(plan: Plan, ride: RideFacts) -> None:
    """ "Bengaluru" as the finish means the start in Hebbal, not the middle of the city."""
    end = plan.days[-1].halts[-1]
    if end.at is None or km_between(end.at, ride.end) < NEAR_END_KM:
        end.at = Point(lat=ride.end.lat, lng=ride.end.lng)
        if ride.end.name != DROPPED_PIN:
            end.place, end.area = ride.end.name, ride.end.area


def _same_spot(halt: Halt, start: Place) -> bool:
    return alike(halt.place, start.name) or bool(halt.at and km_between(halt.at, start) < 1)


def _last_known(day: Day) -> Place:
    for halt in reversed(day.halts):
        if halt.at:
            return Place(name=halt.place, area=halt.area, **halt.at.model_dump())
    return day.start


# ---------- Places ----------


async def _locate(
    web: httpx.AsyncClient, plan: Plan, ride: RideFacts, memory: Memory | None
) -> None:
    halts = [halt for day in plan.days for halt in day.halts]
    known = [ride.start, *ride.stops, ride.destination, *ride.back_stops]
    middle = Point(
        lat=(ride.start.lat + ride.destination.lat) / 2,
        lng=(ride.start.lng + ride.destination.lng) / 2,
    )

    reach_km = max(km_between(middle, place) for place in known) + 250

    # The ride's own places and those of an earlier plan are sure.
    sure = [
        [halt.at] if halt.at else [p for p in known if is_called(p.name, halt.place)]
        for halt in halts
    ]

    async def quick(i: int, halt: Halt) -> list[Point]:
        return sure[i] or await find_places(web, halt.place, halt.area, middle, reach_km, memory)

    options = await asyncio.gather(*(quick(i, halt) for i, halt in enumerate(halts)))
    chosen = _shortest(options, [bool(places) for places in sure], ride)

    # "Mandalpatti" was once found as Mangalpady, far away on the coast. Look again instead of believing that.
    for i in _suspects(chosen, ride):
        options[i], chosen[i] = [], None
    missing = [i for i, place in enumerate(chosen) if not place]
    if missing:
        tries = {
            i: asyncio.create_task(find_rare_places(web, halts[i].place, middle, memory))
            for i in missing
        }
        await asyncio.wait(tries.values(), timeout=RARE_S)
        for i, task in tries.items():
            if task.done():
                options[i] = [*options[i], *task.result()]
            else:
                task.cancel()
        chosen = _shortest(options, [bool(places) for places in sure], ride)

    for halt, place in zip(halts, chosen, strict=True):
        halt.at = Point(lat=place.lat, lng=place.lng) if place else None


def _suspects(chosen: list[Point | None], ride: RideFacts) -> list[int]:
    """Doubtful search results that are also far off the way."""
    found = [(i, place) for i, place in enumerate(chosen) if place]
    path = [ride.start, *(place for _, place in found), ride.end]
    return [
        i
        for n, (i, place) in enumerate(found, 1)
        if getattr(place, "doubt", 0) >= DOUBTFUL_KM
        and km_between(path[n - 1], place) + km_between(place, path[n + 1])
        > km_between(path[n - 1], path[n + 1]) + 2 * DROP_KM
    ]


def _shortest(options: list[list[Point]], sure: list[bool], ride: RideFacts) -> list[Point | None]:
    """Many places share a name. Picks the ones that together make the shortest trip."""
    # The cheapest way to reach each option so far: (km, where we are, what was picked).
    ways: list[tuple[float, Point, tuple[Point | None, ...]]] = [(0, ride.start, ())]
    # On a loop, leaving out everything far away would always be the shortest. Not if we have to go there anyway.
    skip_km = UNKNOWN_KM
    if not any(sure[:-1]):
        skip_km += 2 * km_between(ride.start, ride.destination)
    for places, certain in zip(options, sure, strict=True):
        reached = (
            [] if certain else [(km + skip_km, at, (*picked, None)) for km, at, picked in ways]
        )
        for place in places:
            km, picked = min(
                ((km + km_between(at, place), picked) for km, at, picked in ways),
                key=lambda way: way[0],
            )
            reached.append((km + getattr(place, "doubt", 0), place, (*picked, place)))
        ways = sorted(reached, key=lambda way: way[0])[:20]
    # The trip has to come back to its end, so a last place far away is never the cheapest.
    return list(min(ways, key=lambda way: way[0] + km_between(way[1], ride.end))[2])


# ---------- Roads and times ----------


async def _ride(web: httpx.AsyncClient, day: Day) -> None:
    if day.route is None:
        await _find_road(web, day)
    clock = _minutes(day.start_time)
    for halt in day.halts:
        if halt.ride_minutes is None:
            halt.arrive = None
        else:
            clock += halt.ride_minutes
            halt.arrive = _clock(clock)
        clock += halt.minutes


async def _find_road(web: httpx.AsyncClient, day: Day) -> None:
    on_map = [halt for halt in day.halts if halt.at]
    road: Road | None = None
    if on_map:
        road = await road_through(web, [day.start, *(halt.at for halt in on_map)])
    for halt in day.halts:
        halt.km = halt.ride_minutes = None
    if not road:
        day.km = day.ride_minutes = day.route = None
        return
    for halt, leg in zip(on_map, road.legs, strict=True):
        halt.km = round(leg.km, 1)
        halt.ride_minutes = round(leg.minutes)
    day.km = round(sum(leg.km for leg in road.legs), 1)
    day.ride_minutes = round(sum(leg.minutes for leg in road.legs))
    day.route = encode_line(road.line)


def _minutes(clock: str) -> int:
    hours, minutes = clock.split(":")
    return int(hours) * 60 + int(minutes)


def _clock(minutes: float) -> str:
    """To 5 minutes, because it is only an estimate."""
    rounded = math.ceil(minutes / 5) * 5 % (24 * 60)
    return f"{rounded // 60:02}:{rounded % 60:02}"


def _day_end(day: Day) -> int | None:
    """Minutes after midnight at the last halt. None if that halt isn't on the map."""
    if day.halts[-1].ride_minutes is None:
        return None
    return _minutes(day.start_time) + day.ride_minutes + sum(halt.minutes for halt in day.halts)


def _dry_km(plan: Plan) -> list[float]:
    """For each day, the longest way without a fuel halt that ends on that day."""
    found, since_fuel = [], 0.0
    for day in plan.days:
        dry = 0.0
        for halt in day.halts:
            since_fuel += halt.km or 0
            dry = max(dry, since_fuel)
            if "fuel" in halt.types:
                since_fuel = 0
        found.append(dry)
    return found


def _off_way(day: Day, ride: RideFacts) -> list[tuple[Halt, float]]:
    """The halts that need a big detour, and how many km that is in a straight line."""
    own = [ride.start, *ride.stops, ride.destination, *ride.back_stops]
    path: list[Halt | Place] = [day.start, *(halt for halt in day.halts if halt.at)]
    spots = [stop.at if isinstance(stop, Halt) else stop for stop in path]
    found = []
    for i in range(1, len(path) - 1):
        halt, (before, at, after) = path[i], spots[i - 1 : i + 2]
        if any(km_between(at, place) < 1 for place in own):
            continue
        direct = km_between(before, after)
        extra = km_between(before, at) + km_between(at, after) - direct
        limit = OFF_WAY_SIGHT_KM if "sight" in halt.types else OFF_WAY_KM
        if extra > max(limit, direct * OFF_WAY_SHARE):
            found.append((halt, extra))
    return found


def wishes(reply: AiReply, messages: list[str], ride: RideFacts) -> Wishes:
    """What the rider asked for. The AI lists the places, but only those the rider really wrote count, or the AI
    could protect its own ideas."""
    text = " ".join(messages)
    return Wishes(
        places=list(
            dict.fromkeys(place for place in reply.asked if mentions(text, place, loose=True))
        ),
        # "Skip Madikeri this time" is the rider's right, so what they write about is left to the AI.
        route=[
            place
            for place in (*ride.stops, ride.destination, *ride.back_stops)
            if not mentions(text, place.name)
        ],
        late_ok=reply.late_ok,
    )


def _is_wanted(halt: Halt, wish: Wishes) -> bool:
    return any(_same_place(halt, place) for place in wish.places)


def _same_place(halt: Halt, name: str) -> bool:
    return (
        same_name(spelling(halt.place), spelling(name))
        or mentions(halt.place, name)
        or mentions(name, halt.place)
    )


def forgotten(plan: Plan, wish: Wishes) -> list[str]:
    """Places the rider asked for, or put in the ride itself, that are not in the plan."""
    halts = [halt for day in plan.days for halt in day.halts]
    starts = [day.start.name for day in plan.days[:1]]
    return [
        place
        for place in wish.places
        if not any(_same_place(halt, place) for halt in halts)
        and not any(mentions(start, place) for start in starts)
    ] + [
        place.name
        if place.name != DROPPED_PIN
        else f"the stop near {place.lat:.2f}, {place.lng:.2f}"
        for place in wish.route
        if not any(
            km_between(halt.at, place) < NEXT_TO_KM if halt.at else _same_place(halt, place.name)
            for halt in halts
        )
    ]


async def straighten(
    web: httpx.AsyncClient,
    plan: Plan,
    ride: RideFacts,
    wish: Wishes,
    memory: Memory | None = None,
) -> Plan:
    """Takes out the halts that are still far off the way after the AI had its chance. What the rider asked for
    stays, and so do sights: a rider may want to go far for one. So does the far end of a day trip."""
    dropped = False
    for day in plan.days:
        while wrong := [
            (extra, halt)
            for halt, extra in _off_way(day, ride)
            if extra > DROP_KM
            and "sight" not in halt.types
            and not _is_wanted(halt, wish)
            and not _turns_back(day, halt)
        ]:
            _, worst = max(wrong, key=lambda one: one[0])
            day.halts = [halt for halt in day.halts if halt is not worst]
            day.route, dropped = None, True
    return await measure(web, plan, ride, memory) if dropped else plan


def _turns_back(day: Day, halt: Halt) -> bool:
    end = day.halts[-1].at
    return bool(end and km_between(day.start, end) < km_between(day.start, halt.at) / 2)


def too_long(day: Day, wish: Wishes) -> bool:
    end = _day_end(day)
    most, latest = (LATE_OK_MIN, LATE_OK) if wish.late_ok else (TOO_LONG_MIN, TOO_LATE)
    return end is not None and (day.ride_minutes > most or end > latest)


def _warn(plan: Plan) -> None:
    """What the crew should know before they ride. Worked out from the measured roads."""
    for day, dry in zip(plan.days, _dry_km(plan), strict=True):
        day.warnings = []
        lost = [halt.place for halt in day.halts if not halt.at]
        if lost and day.km is not None:
            day.warnings.append(
                f"Not found on the map: {', '.join(lost)}. The distance and times leave this out, so check it "
                "yourself."
            )
        if (day.ride_minutes or 0) > LONG_DAY_MIN:
            day.warnings.append(
                f"Long day: about {round(day.ride_minutes / 60)} hours on the bike."
            )
        if (end := _day_end(day)) and end > DARK:
            day.warnings.append(f"You’d arrive after dark, around {_spoken(end)}.")
        if dry > FUEL_KM:
            day.warnings.append(
                f"{round(dry, -1):.0f} km without a planned fuel halt. Top up on the way."
            )


def _spoken(minutes: int) -> str:
    hours, rest = divmod(round(minutes / 15) * 15, 60)
    return f"{hours % 12 or 12}:{rest:02} {'am' if hours % 24 < 12 else 'pm'}"


def _how_to_shorten(plan: Plan, day: Day, wish: Wishes) -> str:
    """The AI doesn't know which halts cost the time, but we measured it."""
    advice = []
    for halt in day.halts[:-1]:
        if not _is_wanted(halt, wish):
            continue
        for other in plan.days:
            near = [
                stop
                for stop in other.halts
                if other is not day
                and stop.at
                and halt.at
                and km_between(stop.at, halt.at) < NEXT_TO_KM
            ]
            if near:
                advice.append(
                    f"Move {halt.place} to day {other.day}: it is next to {near[0].place}. "
                    "Nothing else has to move there."
                )
                break
    own = [halt.place for halt in day.halts[:-1] if not _is_wanted(halt, wish)]
    if own:
        advice.append(
            f"The rider didn't ask for {', '.join(own)}: drop them, and take the shortest "
            "road from the last place they asked for to the end of the day, also if that is another highway. Put "
            "food and fuel in towns on that road."
        )
    advice.append("Or sleep somewhere nearer, and move the rest to a shorter day.")
    return " " + " ".join(advice)


def flaws(plan: Plan, changed: set[int], ride: RideFacts, wish: Wishes) -> list[str]:
    """Problems with the days the AI just wrote that are bad enough to let it try once more."""
    found = [
        f"The ride has to go to {place}, but it is not a halt in the plan. Add it as a halt of its own."
        for place in forgotten(plan, wish)
    ]
    for day, dry in zip(plan.days, _dry_km(plan), strict=True):
        if day.day not in changed:
            continue
        for halt, extra in _off_way(day, ride):
            if _is_wanted(halt, wish):
                continue
            found.append(
                f"Day {day.day}: {halt.place} is about {extra:.0f} km off the way. Take it out, or use a place "
                "that lies on the road to the next halt."
            )
        if dry > NO_FUEL_KM:
            found.append(
                f"Day {day.day}: {dry:.0f} km since the last fuel halt. Add type fuel to a halt before that, but "
                "only in a town that surely has a petrol pump. If there is none, tell them to carry fuel in `tips`."
            )
        if too_long(day, wish):
            found.append(
                f"Day {day.day} is {day.km:.0f} km with {day.ride_minutes / 60:.1f} h of riding and arrives at "
                f"{_spoken(_day_end(day))}. That is too long: aim for {'10' if wish.late_ok else '8'} h of riding at "
                f"most.{_how_to_shorten(plan, day, wish)}"
            )
    if found:
        hours = ", ".join(
            f"day {day.day}: {day.ride_minutes / 60:.1f} h" for day in plan.days if day.ride_minutes
        )
        found.append(f"Riding per day now is {hours}.")
    return found
