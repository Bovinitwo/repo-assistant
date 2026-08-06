"""Helpers for persisting chat panel messages (chat turns + analysis runs)."""
from __future__ import annotations

from typing import Iterable

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.store.db import AgentEvent, AgentSession, ChatMessage, SessionLocal


def append_pair(
    db: Session,
    repo_id: str,
    user_content: str,
    assistant_session_id: str,
    kind: str = "chat",
) -> None:
    """Append a (user, assistant) message pair to the repo's chat history.

    The assistant row references an AgentSession; its rendered content is
    reconstructed from `agent_events` when fetched.
    """
    next_seq = (
        db.query(func.coalesce(func.max(ChatMessage.seq), 0))
        .filter(ChatMessage.repo_id == repo_id)
        .scalar()
    )
    seq = int(next_seq or 0)
    user_row = ChatMessage(
        repo_id=repo_id,
        seq=seq + 1,
        role="user",
        kind=kind,
        content=user_content,
    )
    assistant_row = ChatMessage(
        repo_id=repo_id,
        seq=seq + 2,
        role="assistant",
        kind=kind,
        agent_session_id=assistant_session_id,
    )
    db.add(user_row)
    db.add(assistant_row)
    db.commit()


def events_to_segments(events: Iterable[AgentEvent]) -> list[dict]:
    """Convert agent_events rows into `Segment` dicts consumed by the frontend.

    - Consecutive text events merge into one segment (avoid tiny 1-char chunks
      on the wire).
    - tool_use events become their own segments.
    - Other event types (tool_result, finish, error, diff) are skipped for the
      UI stream — the assistant bubble just shows text + tools.
    """
    segments: list[dict] = []
    for ev in events:
        payload = ev.payload or {}
        etype = ev.type
        if etype == "text":
            text = payload.get("content") or ""
            if not text:
                continue
            if segments and segments[-1]["kind"] == "text":
                segments[-1]["text"] += text
            else:
                segments.append({"kind": "text", "text": text})
        elif etype == "tool_use":
            segments.append(
                {
                    "kind": "tool",
                    "tool": payload.get("tool") or "",
                    "input": payload.get("input") or {},
                }
            )
    return segments


def load_messages(db: Session, repo_id: str) -> list[dict]:
    """Load all chat messages for a repo, with segments reconstructed."""
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.repo_id == repo_id)
        .order_by(ChatMessage.seq)
        .all()
    )

    # Batch-load segments per unique agent_session_id
    session_ids = [r.agent_session_id for r in rows if r.agent_session_id]
    segments_by_sid: dict[str, list[dict]] = {}
    max_seq_by_sid: dict[str, int] = {}
    session_status: dict[str, dict] = {}
    if session_ids:
        events = (
            db.query(AgentEvent)
            .filter(AgentEvent.session_id.in_(session_ids))
            .order_by(AgentEvent.session_id, AgentEvent.seq)
            .all()
        )
        by_sid: dict[str, list[AgentEvent]] = {}
        for e in events:
            by_sid.setdefault(e.session_id, []).append(e)
            max_seq_by_sid[e.session_id] = max(max_seq_by_sid.get(e.session_id, 0), e.seq)
        for sid, evs in by_sid.items():
            segments_by_sid[sid] = events_to_segments(evs)

        sessions = (
            db.query(AgentSession).filter(AgentSession.id.in_(session_ids)).all()
        )
        for s in sessions:
            session_status[s.id] = {"status": s.status}

    out: list[dict] = []
    for r in rows:
        if r.role == "user":
            out.append(
                {
                    "id": r.id,
                    "role": "user",
                    "kind": r.kind,
                    "content": r.content or "",
                    "created_at": r.created_at.isoformat(),
                }
            )
        else:
            sid = r.agent_session_id or ""
            out.append(
                {
                    "id": r.id,
                    "role": "assistant",
                    "kind": r.kind,
                    "session_id": sid,
                    "session_status": session_status.get(sid, {}).get("status")
                    if sid
                    else None,
                    "segments": segments_by_sid.get(sid, []),
                    "last_seq": max_seq_by_sid.get(sid, 0),
                    "created_at": r.created_at.isoformat(),
                }
            )
    return out


def clear_messages(db: Session, repo_id: str) -> int:
    """Delete all chat messages for a repo. Returns count deleted."""
    n = db.query(ChatMessage).filter(ChatMessage.repo_id == repo_id).delete()
    db.commit()
    return n
