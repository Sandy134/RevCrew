"""Talks to Supabase with the secret key, which passes every access rule. So the database functions called
here check for themselves who may do what (supabase/schema.sql, section 7)."""

import logging
from typing import Any

import httpx

from app.config import Settings
from app.tools.geo import Found

log = logging.getLogger(__name__)


class Refused(Exception):
    """The database said no, with a message written for riders."""


class Database:
    def __init__(self, settings: Settings) -> None:
        self.web = httpx.AsyncClient(
            base_url=settings.supabase_url,
            headers={"apikey": settings.supabase_secret_key.get_secret_value()},
            timeout=15,
        )

    async def rider_of(self, token: str) -> str | None:
        """The rider's id, or None if this login isn't valid (any more)."""
        answer = await self.web.get("/auth/v1/user", headers={"Authorization": f"Bearer {token}"})
        if answer.status_code in (400, 401, 403):
            return None
        return answer.raise_for_status().json()["id"]

    async def call(self, function: str, **values: Any) -> Any:
        answer = await self.web.post(f"/rest/v1/rpc/{function}", json=values)
        if answer.status_code == 400 and answer.json().get("code") in ("P0001", "P0002"):
            raise Refused(answer.json()["message"])
        if answer.is_error:
            log.error("%s failed: %s", function, answer.text)
        answer.raise_for_status()
        return answer.json() if answer.content else None

    # ---------- Memory for app/tools/places.py. Never stops a plan when it fails. ----------

    async def recall(self, key: str) -> list[Found] | None:
        try:
            answer = await self.web.get(
                "/rest/v1/place_cache", params={"key": f"eq.{key}", "select": "places"}
            )
            rows = answer.raise_for_status().json()
        except httpx.HTTPError as problem:
            log.warning("Could not look up a place: %r", problem)
            return None
        return [Found(**place) for place in rows[0]["places"]] if rows else None

    async def remember(self, key: str, places: list[Found]) -> None:
        row = {"key": key, "places": [place.model_dump() for place in places]}
        try:
            answer = await self.web.post(
                "/rest/v1/place_cache", json=row, headers={"Prefer": "resolution=merge-duplicates"}
            )
            answer.raise_for_status()
        except httpx.HTTPError as problem:
            log.warning("Could not save a place: %r", problem)
