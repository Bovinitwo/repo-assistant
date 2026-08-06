"""Agent subprocess runner + in-memory session manager.

Design:
- Each agent session is a subprocess whose `cwd` is the local repo root.
- The command is a full shell command with `{task}` as a placeholder; it's run
  via /bin/sh so shell features (source, alias, pipes, env vars) all work.
- stdout is read line-by-line, fed through the agent's parser to produce Events.
- Events are BOTH persisted to the DB (agent_events) AND broadcast to any
  currently-attached SSE subscribers. Multiple subscribers per session are
  supported (e.g. after a browser refresh, a fresh subscription can join a
  still-running session and replay past events + tail live ones).
- Session lifecycle: pending → running → succeeded/failed/cancelled/discarded.
"""
from __future__ import annotations

import asyncio
import logging
import os
import shlex
import signal
from datetime import datetime
from typing import AsyncIterator

from sqlalchemy.orm import Session

from app.agents.base import Event
from app.agents.config import AgentConfig
from app.agents.context import clear_context, write_context
from app.agents.registry import new_parser
from app.git import service as git_svc
from app.store.db import AgentEvent, AgentSession, Repo, SessionLocal

logger = logging.getLogger(__name__)


class SessionState:
    """In-memory bookkeeping for a running session."""

    def __init__(self, session_id: str):
        self.session_id = session_id
        self.process: asyncio.subprocess.Process | None = None
        # Each subscriber gets its own queue. Reader broadcasts every event to
        # all subscribers. When session ends, we push None to each queue as a
        # terminator.
        self.subscribers: list[asyncio.Queue] = []
        self.seq: int = 0
        self.finished: bool = False


_registry: dict[str, SessionState] = {}

# asyncio.StreamReader.readline default buffer is 64 KiB. Claude Code's
# stream-json can emit assistant/tool_result JSON lines that comfortably exceed
# that (e.g. large `ls` outputs, big file reads). Bump this way up so we don't
# hit LimitOverrunError mid-analysis.
_STREAM_LIMIT = 10 * 1024 * 1024  # 10 MiB per line


def get_state(session_id: str) -> SessionState | None:
    return _registry.get(session_id)


def build_shell_command(agent: AgentConfig, task: str) -> str:
    """Substitute {task} in the agent's command template.

    The task is shell-quoted, so users can write `... {task} ...` in their
    command without worrying about spaces, quotes, or shell metacharacters.
    """
    quoted = shlex.quote(task)
    return agent.command.replace("{task}", quoted)


def _broadcast(state: SessionState, item: object) -> None:
    """Push an item to all current subscribers of a session (non-blocking)."""
    for q in list(state.subscribers):
        try:
            q.put_nowait(item)
        except Exception:  # noqa: BLE001
            logger.exception("subscriber queue put failed")


async def _reader(
    state: SessionState,
    session_id: str,
    parser_name: str,
    stream: asyncio.StreamReader,
) -> None:
    parser = new_parser(parser_name)
    while True:
        try:
            raw = await stream.readline()
        except asyncio.LimitOverrunError as e:
            # A single line exceeded even our generous buffer limit. Skip it
            # (consume until the next newline) and continue instead of crashing
            # the whole session. Log a warning so we can tune the limit if it
            # keeps happening.
            logger.warning(
                "stream line exceeded limit (%d bytes), skipping. session=%s",
                e.consumed,
                session_id,
            )
            try:
                await stream.readuntil(b"\n")
            except Exception:  # noqa: BLE001
                pass
            state.seq += 1
            skip_ev: Event = {
                "type": "error",
                "message": f"agent 输出的一行超过 {_STREAM_LIMIT // (1024 * 1024)} MB 限制，已跳过",
            }
            _persist_event(session_id, state.seq, skip_ev)
            _broadcast(state, {**skip_ev, "_seq": state.seq})
            continue
        except Exception as e:  # noqa: BLE001
            logger.exception("stream read error, session=%s", session_id)
            state.seq += 1
            err_ev: Event = {"type": "error", "message": f"stream read error: {e}"}
            _persist_event(session_id, state.seq, err_ev)
            _broadcast(state, {**err_ev, "_seq": state.seq})
            break

        if not raw:
            break
        try:
            line = raw.decode("utf-8", errors="replace")
        except Exception:
            continue
        try:
            events = list(parser.parse(line))
        except Exception as e:  # noqa: BLE001
            logger.exception("parser %s failed on line: %r", parser_name, line[:200])
            events = [Event(type="error", message=f"parser error: {e}")]
        for ev in events:
            state.seq += 1
            _persist_event(session_id, state.seq, ev)
            _broadcast(state, {**ev, "_seq": state.seq})


def _persist_event(session_id: str, seq: int, event: Event) -> None:
    db = SessionLocal()
    try:
        row = AgentEvent(
            session_id=session_id,
            seq=seq,
            type=event.get("type", "text"),
            payload={k: v for k, v in event.items() if k != "type"},
        )
        db.add(row)
        db.commit()
    finally:
        db.close()


def _finalize(session_id: str, status: str, exit_code: int | None) -> None:
    db = SessionLocal()
    try:
        s = db.get(AgentSession, session_id)
        if not s:
            return
        s.status = status
        s.exit_code = exit_code
        s.ended_at = datetime.utcnow()
        db.commit()
    finally:
        db.close()


async def start_session(
    db: Session,
    repo: Repo,
    agent: AgentConfig,
    task: str,
    *,
    require_clean: bool = True,
) -> AgentSession:
    """Create the DB record, spawn the subprocess, kick off reader task.

    Preconditions:
    - When `require_clean=True` (default), the caller must have verified
      `git_svc.is_clean(repo.path)`. Interactive agent sessions use this so
      diffs are easy to review.
    - Analysis / chat pass `require_clean=False` — they snapshot dirty state
      beforehand and revert only new changes afterward.
    """
    write_context(repo)
    prefixed_task = (
        "请先阅读 .repo-assistant/CONTEXT.md 了解项目背景，然后完成任务：\n\n" + task
    )

    row = AgentSession(
        repo_id=repo.id,
        agent_id=agent.id,
        task=task,
        cwd=repo.path,
        status="running",
        base_sha=git_svc.head_sha_or_empty(repo.path),
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    argv_str = build_shell_command(agent, prefixed_task)
    logger.info("spawning agent session %s: %s (cwd=%s)", row.id, argv_str, repo.path)

    try:
        process = await asyncio.create_subprocess_shell(
            argv_str,
            cwd=repo.path,
            env=os.environ.copy(),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            executable="/bin/bash",
            limit=_STREAM_LIMIT,
        )
    except FileNotFoundError as e:
        row.status = "failed"
        row.ended_at = datetime.utcnow()
        db.commit()
        clear_context(repo)
        raise RuntimeError(f"failed to spawn shell: {e}") from e

    state = SessionState(row.id)
    state.process = process
    _registry[row.id] = state

    asyncio.create_task(_watch_process(row.id, process, agent.parser, state, repo_id=repo.id))
    return row


async def _watch_process(
    session_id: str,
    process: asyncio.subprocess.Process,
    parser_name: str,
    state: SessionState,
    repo_id: str,
) -> None:
    try:
        await _reader(state, session_id, parser_name, process.stdout)
        rc = await process.wait()
    except Exception as e:  # noqa: BLE001
        logger.exception("session %s crashed", session_id)
        state.seq += 1
        err_ev: Event = {"type": "error", "message": str(e)}
        _persist_event(session_id, state.seq, err_ev)
        _broadcast(state, {**err_ev, "_seq": state.seq})
        rc = -1

    status = "succeeded" if rc == 0 else "failed"
    _finalize(session_id, status, rc)

    finish_ev: Event = {"type": "finish", "status": "ok" if rc == 0 else "error"}
    state.seq += 1
    _persist_event(session_id, state.seq, finish_ev)
    _broadcast(state, {**finish_ev, "_seq": state.seq})

    state.finished = True
    _broadcast(state, None)  # end-of-stream sentinel


async def cancel_session(session_id: str) -> None:
    state = _registry.get(session_id)
    if not state or not state.process or state.finished:
        return
    try:
        state.process.send_signal(signal.SIGTERM)
        try:
            await asyncio.wait_for(state.process.wait(), timeout=3.0)
        except asyncio.TimeoutError:
            state.process.kill()
    except ProcessLookupError:
        pass
    _finalize(session_id, "cancelled", state.process.returncode)


async def stream_events(
    session_id: str, *, since_seq: int = 0
) -> AsyncIterator[Event]:
    """Yield events for a session, starting after `since_seq`.

    - If the session is running in-process (state exists, not finished):
      register as a subscriber, replay past events > since_seq from DB, then
      tail the live queue for new events (with seq-based dedup for events
      that get persisted between subscribe and DB read).
    - If the session is finished / not registered: replay from DB > since_seq.

    Supports multiple concurrent subscribers per session, so browser refresh
    can resume watching a running session by passing `since_seq` = the last
    seq the client has already rendered.
    """
    state = _registry.get(session_id)

    if state and not state.finished:
        # Register subscriber FIRST so no event slips through the crack
        my_queue: asyncio.Queue = asyncio.Queue()
        state.subscribers.append(my_queue)
        try:
            past_max_seq = since_seq
            db = SessionLocal()
            try:
                rows = (
                    db.query(AgentEvent)
                    .filter(AgentEvent.session_id == session_id)
                    .filter(AgentEvent.seq > since_seq)
                    .order_by(AgentEvent.seq)
                    .all()
                )
                for r in rows:
                    yield {"type": r.type, **(r.payload or {})}
                    if r.seq > past_max_seq:
                        past_max_seq = r.seq
            finally:
                db.close()

            # Tail the live queue; skip events we've already replayed above
            while True:
                item = await my_queue.get()
                if item is None:
                    break
                seq = item.pop("_seq", 0) if isinstance(item, dict) else 0
                if seq > past_max_seq:
                    yield item  # type: ignore[misc]
        finally:
            try:
                state.subscribers.remove(my_queue)
            except ValueError:
                pass
        return

    # Session finished (or never registered in-process, e.g. after restart)
    db = SessionLocal()
    try:
        rows = (
            db.query(AgentEvent)
            .filter(AgentEvent.session_id == session_id)
            .filter(AgentEvent.seq > since_seq)
            .order_by(AgentEvent.seq)
            .all()
        )
        for r in rows:
            yield {"type": r.type, **(r.payload or {})}
    finally:
        db.close()


def cleanup_orphan_sessions() -> None:
    """Called at startup: mark any AgentSession left in 'running' state as
    'cancelled' — the subprocess died with the previous process. Same for
    RepoAnalysis rows still in running/pending state.
    """
    from app.store.db import RepoAnalysis

    db = SessionLocal()
    now = datetime.utcnow()
    try:
        orphan_sessions = (
            db.query(AgentSession).filter(AgentSession.status == "running").all()
        )
        for s in orphan_sessions:
            s.status = "cancelled"
            s.ended_at = now

        orphan_analyses = (
            db.query(RepoAnalysis)
            .filter(RepoAnalysis.status.in_(["running", "pending"]))
            .all()
        )
        for a in orphan_analyses:
            a.status = "failed"
            a.error = "分析被中断（服务重启）"
            a.ended_at = now

        if orphan_sessions or orphan_analyses:
            db.commit()
            logger.info(
                "startup cleanup: %d orphan sessions, %d orphan analyses",
                len(orphan_sessions),
                len(orphan_analyses),
            )
    finally:
        db.close()
