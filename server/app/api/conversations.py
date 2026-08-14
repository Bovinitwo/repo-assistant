"""Conversation CRUD — enables the chat panel's "新对话/历史对话" dropdown.

A Conversation is a thread of chat messages inside a repo. Users can:
- create a fresh thread (isolate a new topic)
- pin threads they want to keep on top
- rename them (typically auto-titled from the first user question)
- soft-delete stale ones

Messages themselves stay under `/api/repos/{id}/chat/messages` — this
router only manages the thread metadata + listing.
"""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.chat import history as chat_history
from app.store.db import Conversation, Repo, get_db

router = APIRouter(prefix="/api", tags=["conversations"])


class ConversationOut(BaseModel):
    id: str
    repo_id: str
    title: str | None
    pinned: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ConversationUpdate(BaseModel):
    title: str | None = None
    pinned: bool | None = None


def _to_out(c: Conversation) -> ConversationOut:
    return ConversationOut(
        id=c.id,
        repo_id=c.repo_id,
        title=c.title,
        pinned=bool(c.pinned),
        is_active=bool(c.is_active),
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


@router.get("/repos/{repo_id}/conversations", response_model=list[ConversationOut])
def list_conversations(
    repo_id: str, db: Session = Depends(get_db)
) -> list[ConversationOut]:
    if not db.get(Repo, repo_id):
        raise HTTPException(404, "repo not found")
    return [_to_out(c) for c in chat_history.list_conversations(db, repo_id)]


@router.post(
    "/repos/{repo_id}/conversations",
    response_model=ConversationOut,
    status_code=201,
)
def create_conversation(
    repo_id: str, db: Session = Depends(get_db)
) -> ConversationOut:
    if not db.get(Repo, repo_id):
        raise HTTPException(404, "repo not found")
    return _to_out(chat_history.create_conversation(db, repo_id, title=None))


@router.patch(
    "/repos/{repo_id}/conversations/{cid}",
    response_model=ConversationOut,
)
def update_conversation(
    repo_id: str,
    cid: str,
    body: ConversationUpdate,
    db: Session = Depends(get_db),
) -> ConversationOut:
    conv = db.get(Conversation, cid)
    if not conv or conv.repo_id != repo_id:
        raise HTTPException(404, "conversation not found")
    if body.title is not None:
        conv.title = body.title.strip() or None
    if body.pinned is not None:
        conv.pinned = body.pinned
    db.commit()
    db.refresh(conv)
    return _to_out(conv)


@router.delete("/repos/{repo_id}/conversations/{cid}", status_code=204)
def delete_conversation(
    repo_id: str, cid: str, db: Session = Depends(get_db)
) -> None:
    """Soft-delete: mark inactive so we can restore later if needed. The
    underlying chat_messages rows are preserved (in case the user wants
    to un-delete)."""
    conv = db.get(Conversation, cid)
    if not conv or conv.repo_id != repo_id:
        raise HTTPException(404, "conversation not found")
    conv.is_active = False
    db.commit()
