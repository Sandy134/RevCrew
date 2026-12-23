"""Checks that every account and .env value works. Never prints a key.

Run from /backend:  .venv\\Scripts\\python scripts\\check_setup.py
"""

import sys
from pathlib import Path

import httpx
from dotenv import dotenv_values

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.config import get_settings

ROOT = Path(__file__).resolve().parents[2]
TABLES = [
    "profiles",
    "rider_private",
    "push_tokens",
    "rides",
    "ride_members",
    "ride_messages",
    "expenses",
    "expense_splits",
    "settlements",
    "itineraries",
    "planner_messages",
    "ai_usage",
    "place_cache",
    "ride_last_locations",
    "listings",
    "listing_conversations",
    "listing_messages",
    "reports",
    "user_blocks",
]

failures = 0


def report(ok: bool, name: str, fix: str = "") -> bool:
    global failures
    failures += not ok
    print(f"[{'OK' if ok else 'FAIL'}] {name}" + ("" if ok else f"\n       -> {fix}"))
    return ok


def get(client: httpx.Client, url: str, headers: dict[str, str]) -> httpx.Response | None:
    try:
        return client.get(url, headers=headers)
    except (httpx.HTTPError, httpx.InvalidURL):
        return None


def main() -> int:
    s = get_settings()
    secret = s.supabase_secret_key.get_secret_value()
    openrouter = s.openrouter_api_key.get_secret_value()
    mobile = dotenv_values(ROOT / "mobile" / ".env")
    url = s.supabase_url.rstrip("/")
    publishable = mobile.get("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY") or ""
    api_url = mobile.get("EXPO_PUBLIC_API_URL") or ""

    url_ok = report(
        url.startswith("https://") and "YOUR-PROJECT" not in url,
        "backend/.env SUPABASE_URL",
        "Create backend/.env from .env.example and paste your Project URL",
    )
    secret_ok = report(
        secret.startswith("sb_secret_") and secret != "sb_secret_xxx",
        "backend/.env SUPABASE_SECRET_KEY",
        "Paste the key that starts with sb_secret_",
    )
    report(
        (mobile.get("EXPO_PUBLIC_SUPABASE_URL") or "").rstrip("/") == url and url_ok,
        "mobile/.env EXPO_PUBLIC_SUPABASE_URL",
        "Must be the same Project URL as in backend/.env",
    )
    publishable_ok = report(
        publishable.startswith("sb_publishable_") and publishable != "sb_publishable_xxx",
        "mobile/.env EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        "Paste the key that starts with sb_publishable_ (never the secret one)",
    )
    report(
        api_url.startswith("http") and "localhost" not in api_url and "127.0.0.1" not in api_url,
        "mobile/.env EXPO_PUBLIC_API_URL",
        "Use http://<this PC's Wi-Fi IPv4>:8000, not localhost",
    )

    with httpx.Client(timeout=15) as client:
        if url_ok and publishable_ok:
            r = get(client, f"{url}/auth/v1/settings", {"apikey": publishable})
            if report(
                r is not None and r.status_code == 200,
                "Supabase accepts the publishable key",
                "Check the URL and key; a paused free project also fails here",
            ):
                report(
                    r.json().get("external", {}).get("google") is True,
                    "Google sign-in is enabled in Supabase",
                    "Authentication -> Sign In / Providers -> Google -> Enable",
                )
        if url_ok and secret_ok:
            headers = {"apikey": secret}
            missing = [
                t
                for t in TABLES
                if (r := get(client, f"{url}/rest/v1/{t}?select=*&limit=1", headers)) is None
                or r.status_code != 200
            ]
            report(
                not missing,
                "Database tables exist",
                "New project: run supabase/schema.sql in the SQL Editor. Older one: the newest files in "
                f"supabase/migrations (not readable: {', '.join(missing)})",
            )
            r = get(client, f"{url}/rest/v1/rider_private?select=area_name&limit=1", headers)
            report(
                r is not None and r.status_code == 200,
                "Ride alerts: the database is up to date",
                "Run supabase/migrations/004_ride_alerts.sql in the SQL Editor",
            )
            try:
                # No ride has this id, so the answer is empty.
                r = client.post(
                    f"{url}/rest/v1/rpc/shared_plan",
                    headers=headers,
                    json={"p_ride_id": "00000000-0000-0000-0000-000000000000"},
                )
            except httpx.HTTPError:
                r = None
            report(
                r is not None and r.status_code == 200,
                "Trip planner: riders can open shared plans",
                "Run supabase/migrations/008_plan_preview.sql in the SQL Editor",
            )
            try:
                # No ride has this id, so nobody is alerted.
                nobody = {"ride_id": "00000000-0000-0000-0000-000000000000"}
                r = client.post(f"{url}/functions/v1/ride-alert", json=nobody)
            except httpx.HTTPError:
                r = None
            report(
                r is not None and r.status_code == 200,
                "Ride alerts: the Edge Function answers",
                "Deploy supabase/functions/ride-alert with Verify JWT off (see README.md)",
            )
        r = get(client, f"{s.openrouter_base_url}/key", {"Authorization": f"Bearer {openrouter}"})
        report(
            r is not None and r.status_code == 200,
            "OpenRouter accepts the API key",
            "Create a key at https://openrouter.ai/settings/keys",
        )
        if r is not None and r.status_code == 200:
            key = r.json()["data"]
            report(
                bool(key.get("limit")) and key.get("limit_reset") == "monthly",
                "OpenRouter: the key has a monthly limit",
                "Edit the key: set a credit limit, and Reset limit every: Monthly",
            )
        report(
            s.ai_max_tokens >= 3000,
            "Trip planner: long plans fit",
            "Remove the AI_MAX_TOKENS line from backend/.env",
        )

    print("\nAll good!" if not failures else f"\n{failures} item(s) to fix.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
