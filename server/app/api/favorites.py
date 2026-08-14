"""API endpoints for chat favorites (per-branch bookmarks).

Two shapes share one table: kind='flow' saves a DataFlow diagram, and
kind='message' saves the raw markdown of an assistant reply so users can
revisit a whole answer without re-asking.
"""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.store.db import FlowFavorite, Repo, get_db

router = APIRouter(prefix="/api", tags=["favorites"])


class FlowFavoriteIn(BaseModel):
    branch: str
    name: str
    kind: Literal["flow", "message"] = "flow"
    flow: dict | None = None
    content_md: str | None = None
    notes: str | None = None


class FlowFavoritePatch(BaseModel):
    name: str | None = None
    notes: str | None = None


class FlowFavoriteOut(BaseModel):
    id: str
    repo_id: str
    branch: str
    kind: str
    name: str
    flow: dict | None
    content_md: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


def _to_out(r: FlowFavorite) -> FlowFavoriteOut:
    return FlowFavoriteOut(
        id=r.id,
        repo_id=r.repo_id,
        branch=r.branch,
        kind=r.kind or "flow",
        name=r.name,
        flow=r.flow_json,
        content_md=r.content_md,
        notes=r.notes,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


@router.get("/repos/{repo_id}/favorites", response_model=list[FlowFavoriteOut])
def list_favorites(
    repo_id: str,
    branch: str | None = None,
    db: Session = Depends(get_db),
) -> list[FlowFavoriteOut]:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    q = db.query(FlowFavorite).filter(FlowFavorite.repo_id == repo_id)
    if branch:
        q = q.filter(FlowFavorite.branch == branch)
    rows = q.order_by(FlowFavorite.created_at.desc()).all()
    return [_to_out(r) for r in rows]


@router.post("/repos/{repo_id}/favorites", response_model=FlowFavoriteOut, status_code=201)
def create_favorite(
    repo_id: str, body: FlowFavoriteIn, db: Session = Depends(get_db)
) -> FlowFavoriteOut:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    if body.kind == "flow":
        if not body.flow:
            raise HTTPException(400, "flow is required when kind='flow'")
        default_name = "未命名流程图"
    else:
        if not (body.content_md and body.content_md.strip()):
            raise HTTPException(400, "content_md is required when kind='message'")
        default_name = "未命名回答"
    row = FlowFavorite(
        repo_id=repo_id,
        branch=body.branch,
        kind=body.kind,
        name=body.name.strip() or default_name,
        flow_json=body.flow if body.kind == "flow" else None,
        content_md=body.content_md if body.kind == "message" else None,
        notes=body.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _to_out(row)


@router.patch("/repos/{repo_id}/favorites/{fid}", response_model=FlowFavoriteOut)
def update_favorite(
    repo_id: str,
    fid: str,
    body: FlowFavoritePatch,
    db: Session = Depends(get_db),
) -> FlowFavoriteOut:
    row = db.get(FlowFavorite, fid)
    if not row or row.repo_id != repo_id:
        raise HTTPException(404, "favorite not found")
    if body.name is not None:
        row.name = body.name.strip() or row.name
    if body.notes is not None:
        row.notes = body.notes
    db.commit()
    return _to_out(row)


@router.delete("/repos/{repo_id}/favorites/{fid}", status_code=204)
def delete_favorite(repo_id: str, fid: str, db: Session = Depends(get_db)) -> None:
    row = db.get(FlowFavorite, fid)
    if not row or row.repo_id != repo_id:
        raise HTTPException(404, "favorite not found")
    db.delete(row)
    db.commit()
