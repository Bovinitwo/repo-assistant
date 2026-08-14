"""FastAPI application entry point."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import agents as agents_api
from app.api import analysis as analysis_api
from app.api import chat as chat_api
from app.api import conversations as conversations_api
from app.api import deep_dive as deep_dive_api
from app.api import favorites as favorites_api
from app.api import repos as repos_api
from app.settings import CORS_ORIGINS
from app.store.db import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    from app.agents.session import cleanup_orphan_sessions
    cleanup_orphan_sessions()
    yield


app = FastAPI(title="Repo Assistant", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(repos_api.router)
app.include_router(agents_api.router)
app.include_router(analysis_api.router)
app.include_router(chat_api.router)
app.include_router(conversations_api.router)
app.include_router(favorites_api.router)
app.include_router(deep_dive_api.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
