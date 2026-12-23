import json
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, StringConstraints

from app.config import get_settings

router = APIRouter(prefix="/planner")
login = HTTPBearer(auto_error=False)


async def rider_id(
    request: Request, given: Annotated[HTTPAuthorizationCredentials | None, Depends(login)]
) -> str:
    rider = await request.app.state.db.rider_of(given.credentials) if given else None
    if not rider:
        raise HTTPException(401, "Please sign in again")
    return rider


class NewMessage(BaseModel):
    # The app picks the id, so sending again after a lost answer can't cost a second credit.
    id: UUID
    # Matches the check on public.planner_messages in supabase/schema.sql.
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


@router.post("/{ride_id}/messages")
async def send(
    ride_id: UUID, message: NewMessage, request: Request, rider: Annotated[str, Depends(rider_id)]
) -> StreamingResponse:
    """Answers with one JSON object per line: {"step"} while working, then {"done"} or {"error"}."""
    app = request.app.state
    turn = {"p_user_id": rider, "p_ride_id": str(ride_id), "p_message_id": str(message.id)}
    news = app.turns.start(get_settings(), app.db, app.web, turn, message.text)

    async def lines() -> AsyncIterator[str]:
        while True:
            item = await news.get()
            yield json.dumps(item) + "\n"
            if "step" not in item:
                return

    return StreamingResponse(lines(), media_type="application/x-ndjson")
