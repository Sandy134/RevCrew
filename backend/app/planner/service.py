"""One turn of the planner chat: take a credit, ask the AI, check the plan on the map, save."""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime
from typing import Any

import httpx
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage

from app.config import Settings
from app.db import Database, Refused
from app.tools.geo import Place

from . import ai, build
from .models import AiReply, Plan, RideFacts, Wishes
from .prompt import RULES, facts_text, fix_text, plan_text

log = logging.getLogger(__name__)

# The rider sees this instead of anything the AI says about other subjects.
OFF_TOPIC = "I only plan rides. Ask me about this trip: the route, halts, food, stays, weather, permits or packing."
FAILED = "Something went wrong while planning."
REFUNDED = f"{FAILED} You got your credit back, so please try again."
REFUSED = {
    "busy": "I’m still working on your last message. Give me a moment.",
    "no_credits": "You’ve used all your credits for this month.",
    "paused": "The planner is taking a break because it was very busy today. Please try again tomorrow. "
    "This didn’t use a credit.",
}

MAX_FIXES = 2  # each costs one more AI call

Tell = Callable[[dict[str, Any]], None]


async def take_turn(
    settings: Settings,
    db: Database,
    web: httpx.AsyncClient,
    turn: dict[str, str],
    text: str,
    tell: Tell,
) -> None:
    """Runs until the answer is saved, even if the rider closes the app meanwhile. `turn` says whose message
    it is. `tell` gets {"step"} while working and in the end one {"done"} or {"error"}."""
    started = datetime.now(UTC)
    try:
        begun = await db.call("start_ai_turn", **turn, p_daily_usd=settings.ai_daily_usd)
    except Refused as no:
        return tell({"error": "refused", "message": str(no)})
    if begun["state"] == "done":  # the app didn't hear our answer the first time
        return tell({"done": begun["result"]})
    if begun["state"] != "go":
        return tell({"error": begun["state"], "message": REFUSED[begun["state"]]})

    spent: list[ai.Usage] = []
    try:
        reply, plan = await _answer(settings, db, web, begun, text, spent, tell)
        result = await db.call(
            "finish_ai_turn",
            **turn,
            p_body=text,
            p_started=started.isoformat(),
            p_kind=reply.kind,
            p_reply=OFF_TOPIC if reply.kind == "off_topic" else build.short(reply.reply, 1200),
            p_plan=plan.model_dump(mode="json") if plan else None,
            p_usage=[asdict(usage) for usage in spent],
        )
    except Exception as problem:
        if not isinstance(problem, ai.AiFailed):
            log.exception("A turn failed")
        refunded = await db.call(
            "fail_ai_turn",
            p_user_id=turn["p_user_id"],
            p_ride_id=turn["p_ride_id"],
            p_usage=[asdict(usage) for usage in spent],
        )
        return tell({"error": "failed", "message": REFUNDED if refunded else FAILED})
    tell({"done": result})


async def _answer(
    settings: Settings,
    db: Database,
    web: httpx.AsyncClient,
    begun: dict[str, Any],
    text: str,
    spent: list[ai.Usage],
    tell: Tell,
) -> tuple[AiReply, Plan | None]:
    ride = _facts(begun)
    before = Plan.model_validate(begun["plan"]) if begun["plan"] else None
    limit = min(
        settings.ai_max_tokens, 1200 + 450 * max(ride.days, len(before.days) if before else 0)
    )
    # Fixed text first: providers charge less for a beginning they have seen before.
    messages: list[BaseMessage] = [SystemMessage(RULES), SystemMessage(facts_text(ride))]
    if before:
        messages.append(SystemMessage(plan_text(before)))
    messages += [
        AIMessage(old["body"]) if old["role"] == "assistant" else HumanMessage(old["body"])
        for old in begun["history"]
    ]
    messages.append(HumanMessage(text))

    tell({"step": "thinking"})
    reply = await ai.ask(settings, messages, limit, spent)
    if reply.kind != "plan":
        return reply, None

    tell({"step": "checking"})
    plan = await _build(web, db, reply, before, ride)
    said = [old["body"] for old in begun["history"] if old["role"] == "user"]
    wish = build.wishes(reply, [*said, text], ride)
    changed = {day.day for day in reply.days}
    for _ in range(MAX_FIXES):
        flaws = build.flaws(plan, changed, ride, wish)
        if not flaws:
            break
        tell({"step": "improving"})
        better = await _improve(
            settings, db, web, ride, wish, messages, reply, plan, flaws, limit, spent
        )
        if better:
            reply, plan = better
        # Smaller flaws are only worth one more try.
        if not build.forgotten(plan, wish) and not any(build.too_long(d, wish) for d in plan.days):
            break
    plan = await build.straighten(web, plan, ride, wish, memory=db)
    return reply, plan


async def _improve(
    settings, db, web, ride, wish, messages, reply, plan, flaws, limit, spent
) -> tuple[AiReply, Plan] | None:
    """One more try, now that the real distances are known. None if it didn't get better."""
    try:
        again = await ai.ask(
            settings,
            [*messages, SystemMessage(plan_text(plan)), HumanMessage(fix_text(flaws, wish.places))],
            limit,
            spent,
        )
        if again.kind != "plan":
            return None
        better = await _build(web, db, again, plan, ride)
    except (ai.AiFailed, ValueError) as problem:
        log.warning("Could not improve a plan: %r", problem)
        return None
    if (
        better.km is None
        and plan.km is not None
        or _badness(better, ride, wish) >= _badness(plan, ride, wish)
    ):
        return None
    return again, better


def _badness(plan: Plan, ride: RideFacts, wish: Wishes) -> tuple[int, ...]:
    """Leaving out what the rider asked for is the worst, then days that are too long, then other flaws, then the length of the longest day."""
    everything = build.flaws(plan, {day.day for day in plan.days}, ride, wish)
    longest = max(day.ride_minutes or 0 for day in plan.days)
    long_days = sum(build.too_long(day, wish) for day in plan.days)
    too_long = longest if long_days else 0
    return len(build.forgotten(plan, wish)), long_days, too_long, len(everything), longest


async def _build(web, db, reply: AiReply, before: Plan | None, ride: RideFacts) -> Plan:
    # A copy, because measuring changes the plan.
    old = before.model_copy(deep=True) if before else None
    try:
        merged = build.merge(reply, old, ride)
    except ValueError as problem:
        log.warning("Unusable plan: %s", problem)
        raise ai.AiFailed from problem
    return await build.measure(web, merged, ride, memory=db)


def _facts(begun: dict[str, Any]) -> RideFacts:
    ride = begun["ride"]

    def place(name: str, lat: float, lng: float) -> Place:
        first, _, area = name.partition(", ")
        return Place(name=first, area=area, lat=lat, lng=lng)

    stops = [(s, place(s["name"], s["lat"], s["lng"])) for s in ride["stops"] if s.get("name")]
    return RideFacts(
        ride_type=ride["ride_type"],
        start=place(ride["start_name"], ride["start_lat"], ride["start_lng"]),
        destination=place(
            ride["destination_name"], ride["destination_lat"], ride["destination_lng"]
        ),
        stops=[at for stop, at in stops if not stop.get("back")],
        back_stops=[at for stop, at in stops if stop.get("back")] if ride["round_trip"] else [],
        round_trip=ride["round_trip"],
        starts_at=ride["starts_at"],
        ends_at=ride["ends_at"],
        distance_km=ride["distance_km"],
        riding_min=ride["riding_min"],
        riders=begun["riders"],
        bike=begun["bike"],
    )


class Turns:
    """Keeps turns running in the background, apart from the request that started them."""

    def __init__(self) -> None:
        self._running: set[asyncio.Task[None]] = set()

    def start(self, *args: Any) -> asyncio.Queue[dict[str, Any]]:
        news: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

        async def run() -> None:
            try:
                await take_turn(*args, news.put_nowait)
            except Exception:
                log.exception("A turn broke")
                news.put_nowait(
                    {"error": "failed", "message": "Something went wrong. Please try again."}
                )

        task = asyncio.create_task(run())
        self._running.add(task)
        task.add_done_callback(self._running.discard)
        return news
