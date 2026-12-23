from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import Database
from app.planner.routes import router as planner
from app.planner.service import Turns


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.db = Database(get_settings())
    app.state.turns = Turns()
    # The free map servers want to know which app is asking.
    async with httpx.AsyncClient(headers={"User-Agent": "RevCrew/0.1"}) as app.state.web:
        yield
    await app.state.db.web.aclose()


app = FastAPI(title="RevCrew API", version="0.1.0", lifespan=lifespan)
# Phones don't need this. It is for testing the app in the browser on the PC.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8081"],
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(planner)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
