"""Lazy per-entity deep-dive: run a small agent session focused on a single
concept / directory / domain / flow, extract <DETAIL> JSON, cache by
(repo_id, branch, kind, ref)."""
from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import datetime

from sqlalchemy.orm import Session

from app.agents import session as agent_session
from app.agents.config import AgentConfig
from app.agents.context import clear_context
from app.analyzer.deep_dive_prompts import render_deep_dive_prompt
from app.git import service as git_svc
from app.store.db import AgentEvent, AgentSession, EntityDetail, Repo, SessionLocal

logger = logging.getLogger(__name__)

_DETAIL_RE = re.compile(r"<DETAIL>\s*(.*?)\s*</DETAIL>", re.DOTALL)
_pending: set[asyncio.Task] = set()


async def start_deep_dive(
    db: Session,
    repo: Repo,
    agent: AgentConfig,
    branch: str,
    kind: str,
    ref: str,
    context: str,
    *,
    audience_level: str | None = None,
    locale: str | None = None,
) -> EntityDetail:
    """Spawn a small deep-dive analysis. Returns the row immediately with
    status='running'; the background watcher fills detail_json on completion."""
    prior_snapshot = git_svc.dirty_paths_snapshot(repo.path)

    row = EntityDetail(
        repo_id=repo.id,
        branch=branch,
        kind=kind,
        ref=ref,
        agent_id=agent.id,
        status="running",
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    is_zh = (locale or "").lower().startswith("zh")
    task = render_deep_dive_prompt(
        repo_name=repo.name,
        repo_path=repo.path,
        branch=branch,
        kind=kind,
        ref=ref,
        context=context or ("(无额外上下文)" if is_zh else "(no extra context)"),
        audience_level=audience_level,
        locale=locale,
    )

    try:
        session = await agent_session.start_session(
            db, repo, agent, task, require_clean=False
        )
    except Exception as e:  # noqa: BLE001
        row.status = "failed"
        row.error = f"failed to start agent: {e}"
        row.ended_at = datetime.utcnow()
        db.commit()
        raise

    row.agent_session_id = session.id
    db.commit()

    t = asyncio.create_task(
        _watch(row.id, session.id, repo.id, prior_snapshot)
    )
    _pending.add(t)
    t.add_done_callback(_pending.discard)
    return row


async def _watch(
    detail_id: str, session_id: str, repo_id: str, prior_snapshot: set[str]
) -> None:
    while True:
        state = agent_session.get_state(session_id)
        if state and state.finished:
            break
        if state is None:
            db = SessionLocal()
            try:
                s = db.get(AgentSession, session_id)
                if s and s.status != "running":
                    break
            finally:
                db.close()
        await asyncio.sleep(0.5)

    db = SessionLocal()
    try:
        row: EntityDetail | None = db.get(EntityDetail, detail_id)
        if not row:
            return
        session = db.get(AgentSession, session_id)
        repo = db.get(Repo, repo_id)
        if not session or not repo:
            row.status = "failed"
            row.error = "orphan detail"
            row.ended_at = datetime.utcnow()
            db.commit()
            return

        events = (
            db.query(AgentEvent)
            .filter(AgentEvent.session_id == session_id)
            .order_by(AgentEvent.seq)
            .all()
        )
        blob = "".join(
            (e.payload or {}).get("content", "")
            for e in events
            if e.type == "text"
        )
        parsed = _extract(blob)

        if parsed is None:
            row.status = "failed"
            row.error = (
                "Analysis cancelled" if session.status == "cancelled" else
                "Agent did not emit a <DETAIL>...</DETAIL> JSON block"
            )
        else:
            row.status = "succeeded"
            row.detail_json = parsed
        row.ended_at = datetime.utcnow()
        db.commit()

        # Cleanup: clear CONTEXT.md + revert new dirty paths (deep dive is
        # read-only just like the top-level analysis).
        try:
            clear_context(repo)
        except Exception:  # noqa: BLE001
            pass
        try:
            git_svc.revert_new_changes(repo.path, prior_snapshot)
        except git_svc.GitError:
            logger.exception("deep-dive cleanup failed")
    finally:
        db.close()


def _extract(blob: str) -> dict | None:
    m = _DETAIL_RE.search(blob)
    candidate = m.group(1).strip() if m else None
    if candidate:
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            cleaned = re.sub(r",\s*([}\]])", r"\1", candidate)
            try:
                return json.loads(cleaned)
            except json.JSONDecodeError:
                return None
    return None


def find_cached(
    db: Session, repo_id: str, branch: str, kind: str, ref: str
) -> EntityDetail | None:
    """Return the latest successful cache row for this (repo, branch, kind, ref)."""
    return (
        db.query(EntityDetail)
        .filter(EntityDetail.repo_id == repo_id)
        .filter(EntityDetail.branch == branch)
        .filter(EntityDetail.kind == kind)
        .filter(EntityDetail.ref == ref)
        .filter(EntityDetail.status == "succeeded")
        .order_by(EntityDetail.started_at.desc())
        .first()
    )
