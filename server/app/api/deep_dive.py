"""Endpoints for lazy per-entity deep-dive."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents import config as agent_cfg
from app.analyzer import deep_dive as deep_dive_svc
from app.store.db import EntityDetail, Repo, get_db

router = APIRouter(prefix="/api", tags=["deep-dive"])


class DeepDiveIn(BaseModel):
    agent_id: str
    branch: str
    kind: Literal["domain", "concept", "directory", "flow", "file"]
    ref: str
    context: str | None = None
    audience_level: str | None = None
    locale: str | None = None


class DeepDiveOut(BaseModel):
    id: str
    repo_id: str
    branch: str
    kind: str
    ref: str
    agent_id: str
    agent_session_id: str | None
    status: str
    detail: dict | None
    error: str | None
    started_at: datetime
    ended_at: datetime | None


def _to_out(r: EntityDetail) -> DeepDiveOut:
    return DeepDiveOut(
        id=r.id,
        repo_id=r.repo_id,
        branch=r.branch,
        kind=r.kind,
        ref=r.ref,
        agent_id=r.agent_id,
        agent_session_id=r.agent_session_id,
        status=r.status,
        detail=r.detail_json,
        error=r.error,
        started_at=r.started_at,
        ended_at=r.ended_at,
    )


@router.get("/repos/{repo_id}/deep-dive")
def get_deep_dive(
    repo_id: str,
    branch: str,
    kind: str,
    ref: str,
    db: Session = Depends(get_db),
) -> DeepDiveOut | None:
    """Return the cached deep-dive for this entity, if any."""
    row = deep_dive_svc.find_cached(db, repo_id, branch, kind, ref)
    return _to_out(row) if row else None


@router.post("/repos/{repo_id}/deep-dive", response_model=DeepDiveOut, status_code=201)
async def start_deep_dive(
    repo_id: str, body: DeepDiveIn, db: Session = Depends(get_db)
) -> DeepDiveOut:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    agent = agent_cfg.get_agent(body.agent_id)
    if not agent:
        raise HTTPException(400, f"unknown agent_id: {body.agent_id}")

    row = await deep_dive_svc.start_deep_dive(
        db=db,
        repo=repo,
        agent=agent,
        branch=body.branch,
        kind=body.kind,
        ref=body.ref,
        context=body.context or "",
        audience_level=body.audience_level,
        locale=body.locale,
    )
    return _to_out(row)


@router.get("/deep-dive/{detail_id}", response_model=DeepDiveOut)
def get_by_id(detail_id: str, db: Session = Depends(get_db)) -> DeepDiveOut:
    row = db.get(EntityDetail, detail_id)
    if not row:
        raise HTTPException(404, "deep-dive not found")
    return _to_out(row)
