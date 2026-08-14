"""Chat API endpoints — a chat turn spawns an agent session; the SSE stream
lives on the existing /api/agent-sessions/{sid}/stream route."""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents import config as agent_cfg
from app.chat import history as chat_history
from app.chat import service as chat_svc
from app.store.db import Repo, get_db

router = APIRouter(prefix="/api", tags=["chat"])


ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB per image


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatTurnOut(BaseModel):
    session_id: str


@router.post("/repos/{repo_id}/chat", response_model=ChatTurnOut, status_code=201)
async def chat_turn(
    repo_id: str,
    agent_id: str = Form(...),
    message: str = Form(...),
    history: str = Form("[]"),
    audience_level: str | None = Form(None),
    conversation_id: str | None = Form(None),
    locale: str | None = Form(None),
    files: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
) -> ChatTurnOut:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")

    agent = agent_cfg.get_agent(agent_id)
    if not agent:
        raise HTTPException(400, f"unknown agent_id: {agent_id}")

    if not message.strip():
        raise HTTPException(400, "message is empty")

    try:
        history_list = json.loads(history) if history else []
        if not isinstance(history_list, list):
            history_list = []
    except json.JSONDecodeError:
        history_list = []

    # Save uploaded images into the repo's .repo-assistant/uploads/ dir so
    # the agent (running with cwd=repo.path) can Read them by relative path.
    saved_paths: list[str] = []
    uploads_dir = Path(repo.path) / ".repo-assistant" / "uploads"
    for f in files or []:
        if not f or not f.filename:
            continue
        ext = Path(f.filename).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTS:
            continue
        blob = await f.read()
        if len(blob) > MAX_IMAGE_BYTES:
            raise HTTPException(413, f"image `{f.filename}` exceeds 10 MB")
        uploads_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{uuid.uuid4().hex[:12]}{ext}"
        dest = uploads_dir / fname
        dest.write_bytes(blob)
        saved_paths.append(f".repo-assistant/uploads/{fname}")

    session = await chat_svc.start_chat_turn(
        db,
        repo,
        agent,
        history_list,
        message,
        image_paths=saved_paths or None,
        audience_level=audience_level,
        conversation_id=conversation_id,
        locale=locale,
    )
    return ChatTurnOut(session_id=session.id)


@router.get("/repos/{repo_id}/chat/messages")
def get_chat_messages(
    repo_id: str,
    conversation_id: str | None = None,
    db: Session = Depends(get_db),
) -> dict:
    """Full chat history for a repo (optionally filtered to one conversation)."""
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    return {"messages": chat_history.load_messages(db, repo_id, conversation_id)}


@router.delete("/repos/{repo_id}/chat/messages", status_code=204)
def clear_chat_messages(
    repo_id: str,
    conversation_id: str | None = None,
    db: Session = Depends(get_db),
) -> None:
    """Clear chat history for a repo (optionally scoped to one conversation).
    Does NOT delete the underlying AgentSession / AgentEvent rows."""
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    chat_history.clear_messages(db, repo_id, conversation_id)
