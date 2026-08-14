"""Chat orchestration: build prompt → run agent → revert any file changes."""
from __future__ import annotations

import asyncio
import logging

from sqlalchemy.orm import Session

from app.agents import session as agent_session
from app.agents.config import AgentConfig
from app.agents.context import clear_context
from app.chat import history as chat_history
from app.chat.compress import compress_history
from app.chat.prompts import render_chat_prompt
from app.git import service as git_svc
from app.store.db import AgentSession, Conversation, Repo, SessionLocal

logger = logging.getLogger(__name__)

# Hold strong references to background watcher tasks so they aren't gc'd.
_pending: set[asyncio.Task] = set()


async def start_chat_turn(
    db: Session,
    repo: Repo,
    agent: AgentConfig,
    history: list[dict],
    message: str,
    image_paths: list[str] | None = None,
    *,
    audience_level: str | None = None,
    conversation_id: str | None = None,
    locale: str | None = None,
) -> AgentSession:
    # If the caller didn't pass a conversation_id, fall back to the repo's
    # most-recently-active conversation (creating one on the fly). This
    # keeps analyzer piping and older frontend versions working.
    conv = db.get(Conversation, conversation_id) if conversation_id else None
    if not conv:
        conv = chat_history.get_or_create_active(db, repo.id)

    early_summary, recent_history = compress_history(history)

    task_str = render_chat_prompt(
        repo_name=repo.name,
        repo_path=repo.path,
        history=recent_history,
        message=message,
        image_paths=image_paths,
        audience_level=audience_level,
        history_summary=early_summary,
        locale=locale,
    )

    prior_snapshot = git_svc.dirty_paths_snapshot(repo.path)

    session = await agent_session.start_session(
        db, repo, agent, task_str, require_clean=False
    )

    # Persist the (user, assistant) pair so history survives page refresh.
    # If images were attached, annotate the user message so it's obvious in
    # the reloaded history.
    stored = message
    if image_paths:
        is_zh = (locale or "").lower().startswith("zh")
        if is_zh:
            stored = f"{message}\n📎 附图 {len(image_paths)} 张"
        else:
            stored = f"{message}\n📎 {len(image_paths)} image(s) attached"
    chat_history.append_pair(db, repo.id, conv.id, stored, session.id, kind="chat")

    t = asyncio.create_task(_watch_and_revert(session.id, repo.id, prior_snapshot))
    _pending.add(t)
    t.add_done_callback(_pending.discard)
    return session


async def _watch_and_revert(session_id: str, repo_id: str, prior_snapshot: set[str]) -> None:
    """Wait for the session to finish, then revert any file changes it caused."""
    logger.info("chat watcher started for session=%s snapshot_size=%d", session_id, len(prior_snapshot))
    try:
        while True:
            state = agent_session.get_state(session_id)
            if state and state.finished:
                logger.info("chat watcher: session %s finished (in-memory state)", session_id)
                break
            if state is None:
                db = SessionLocal()
                try:
                    s = db.get(AgentSession, session_id)
                    if s and s.status != "running":
                        logger.info("chat watcher: session %s finished (db status=%s)", session_id, s.status)
                        break
                finally:
                    db.close()
            await asyncio.sleep(0.5)
    except Exception:
        logger.exception("chat watcher loop crashed for session %s", session_id)
        return

    db = SessionLocal()
    try:
        repo = db.get(Repo, repo_id)
        if not repo:
            logger.warning("chat watcher: repo %s not found", repo_id)
            return
        # Always remove the CONTEXT.md we wrote (it's gitignored so revert won't catch it).
        try:
            clear_context(repo)
        except Exception:
            logger.exception("chat cleanup: clear_context failed")
        try:
            result = git_svc.revert_new_changes(repo.path, prior_snapshot)
            logger.info(
                "chat cleanup: session=%s reverted %d tracked, deleted %d untracked",
                session_id,
                len(result["reverted_tracked"]),
                len(result["deleted_untracked"]),
            )
        except git_svc.GitError:
            logger.exception("chat cleanup failed for session %s", session_id)
    finally:
        db.close()
