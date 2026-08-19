"""Agent config + session endpoints, incl. SSE stream."""
from __future__ import annotations

import asyncio
import json
import os
import shlex
import tempfile
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents import config as agent_cfg
from app.agents import session as agent_session
from app.agents.context import clear_context
from app.agents.registry import new_parser
from app.git import service as git_svc
from app.store.db import AgentEvent, AgentSession, Repo, SyncHistory, get_db

router = APIRouter(prefix="/api", tags=["agents"])


class AgentInfo(BaseModel):
    id: str
    display_name: str
    command: str
    parser: str
    is_default: bool


def _agent_info(agent: agent_cfg.AgentConfig) -> AgentInfo:
    return AgentInfo(
        id=agent.id,
        display_name=agent.display_name,
        command=agent.command,
        parser=agent.parser,
        is_default=agent.id == agent_cfg.get_default_agent_id(),
    )


@router.get("/agents", response_model=list[AgentInfo])
def list_agents() -> list[AgentInfo]:
    return [_agent_info(agent) for agent in agent_cfg.list_agents()]


class SetDefaultAgentBody(BaseModel):
    agent_id: str


@router.put("/agents/default", response_model=AgentInfo)
def set_default_agent(body: SetDefaultAgentBody) -> AgentInfo:
    try:
        agent_cfg.set_default_agent(body.agent_id)
    except KeyError:
        raise HTTPException(404, f"unknown agent: {body.agent_id}")
    agent = agent_cfg.get_agent(body.agent_id)
    if agent is None:  # Defensive: configuration changed between the two reads.
        raise HTTPException(404, f"unknown agent: {body.agent_id}")
    return _agent_info(agent)


class UpdateAgentBody(BaseModel):
    command: str


@router.put("/agents/{agent_id}", response_model=AgentInfo)
def update_agent(agent_id: str, body: UpdateAgentBody) -> AgentInfo:
    try:
        updated = agent_cfg.update_agent(agent_id, body.command.strip())
    except KeyError:
        raise HTTPException(404, f"unknown agent: {agent_id}")
    return _agent_info(updated)


class AgentTestBody(BaseModel):
    task: str | None = None
    timeout_seconds: int | None = 90


@router.post("/agents/{agent_id}/test")
async def test_agent(agent_id: str, body: AgentTestBody | None = None) -> dict:
    """Run the agent with a short prompt via /bin/bash and return its response.

    Runs in a temp directory so it doesn't touch any user repo. Times out
    after ~90s by default. Returns whatever the agent prints.
    """
    agent = agent_cfg.get_agent(agent_id)
    if not agent:
        raise HTTPException(404, f"unknown agent: {agent_id}")

    task = (body.task if body and body.task else "你是谁？请用一句话简短回答。")
    timeout = (body.timeout_seconds if body and body.timeout_seconds else 90)

    shell_cmd = agent.command.replace("{task}", shlex.quote(task))

    with tempfile.TemporaryDirectory(prefix="repo-assistant-test-") as tmp:
        try:
            proc = await asyncio.create_subprocess_shell(
                shell_cmd,
                cwd=tmp,
                env=os.environ.copy(),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                executable="/bin/bash",
                limit=10 * 1024 * 1024,  # match session._STREAM_LIMIT
            )
        except FileNotFoundError:
            return {
                "ok": False,
                "error": "failed to spawn /bin/bash",
                "command": shell_cmd,
            }

        try:
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()
            return {
                "ok": False,
                "error": f"timeout after {timeout}s",
                "command": shell_cmd,
            }

    raw = stdout.decode("utf-8", errors="replace") if stdout else ""
    parser = new_parser(agent.parser)

    texts: list[str] = []
    finish_msg: str | None = None
    for line in raw.splitlines():
        try:
            for ev in parser.parse(line):
                if ev.get("type") == "text":
                    c = (ev.get("content") or "").strip()
                    if c:
                        texts.append(c)
                elif ev.get("type") == "finish":
                    m = (ev.get("message") or "").strip()
                    if m:
                        finish_msg = m
        except Exception:
            continue

    if finish_msg and not texts:
        texts.append(finish_msg)

    output = "\n".join(texts).strip() or raw.strip()[:2000]
    ok = proc.returncode == 0 and bool(output)
    return {
        "ok": ok,
        "exit_code": proc.returncode,
        "output": output,
        "raw_preview": raw[:2000] if not ok else None,
        "command": shell_cmd,
    }


class StartSessionBody(BaseModel):
    agent_id: str
    task: str


class SessionOut(BaseModel):
    id: str
    repo_id: str
    agent_id: str
    task: str
    status: str
    base_sha: str
    final_sha: str | None
    exit_code: int | None
    started_at: datetime
    ended_at: datetime | None

    class Config:
        from_attributes = True


@router.post("/repos/{repo_id}/agent-sessions", response_model=SessionOut, status_code=201)
async def start_session(
    repo_id: str, body: StartSessionBody, db: Session = Depends(get_db)
) -> AgentSession:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")

    if not git_svc.is_clean(repo.path):
        raise HTTPException(
            409,
            {
                "error": "working tree is not clean",
                "hint": "commit or stash your changes before starting an agent",
                "dirty": git_svc.dirty_summary(repo.path),
            },
        )

    agent = agent_cfg.get_agent(body.agent_id)
    if not agent:
        raise HTTPException(400, f"unknown agent_id: {body.agent_id}")

    try:
        row = await agent_session.start_session(db, repo, agent, body.task)
    except RuntimeError as e:
        raise HTTPException(500, str(e))
    return row


@router.get("/agent-sessions/{sid}", response_model=SessionOut)
def get_session(sid: str, db: Session = Depends(get_db)) -> AgentSession:
    s = db.get(AgentSession, sid)
    if not s:
        raise HTTPException(404, "session not found")
    return s


@router.get("/agent-sessions/{sid}/events")
def get_session_events(sid: str, db: Session = Depends(get_db)) -> dict:
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.session_id == sid)
        .order_by(AgentEvent.seq)
        .all()
    )
    return {
        "events": [
            {
                "seq": r.seq,
                "type": r.type,
                "payload": r.payload,
                "timestamp": r.timestamp.isoformat(),
            }
            for r in rows
        ]
    }


@router.get("/agent-sessions/{sid}/stream")
async def stream_session(
    sid: str,
    request: Request,
    since_seq: int = 0,
    db: Session = Depends(get_db),
):
    s = db.get(AgentSession, sid)
    if not s:
        raise HTTPException(404, "session not found")

    async def gen():
        yield f"event: hello\ndata: {json.dumps({'session_id': sid})}\n\n"
        try:
            async for ev in agent_session.stream_events(sid, since_seq=since_seq):
                if await request.is_disconnected():
                    break
                data = json.dumps(ev, ensure_ascii=False)
                yield f"event: {ev.get('type', 'message')}\ndata: {data}\n\n"
            yield "event: done\ndata: {}\n\n"
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.delete("/agent-sessions/{sid}", status_code=204)
async def cancel_session(sid: str, db: Session = Depends(get_db)) -> None:
    s = db.get(AgentSession, sid)
    if not s:
        raise HTTPException(404, "session not found")
    await agent_session.cancel_session(sid)


class AcceptBody(BaseModel):
    commit_message: str


@router.post("/agent-sessions/{sid}/accept")
def accept(sid: str, body: AcceptBody, db: Session = Depends(get_db)) -> dict:
    s = db.get(AgentSession, sid)
    if not s:
        raise HTTPException(404, "session not found")
    if s.status == "running":
        raise HTTPException(409, "session is still running")

    repo = db.get(Repo, s.repo_id)
    if not repo:
        raise HTTPException(500, "orphan session")

    if git_svc.is_clean(repo.path):
        return {"status": "no_changes", "final_sha": s.base_sha}

    try:
        new_head = git_svc.commit_all(repo.path, body.commit_message)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))

    files = git_svc.changed_files(repo.path, s.base_sha, new_head)

    s.final_sha = new_head
    history = SyncHistory(
        repo_id=repo.id,
        from_sha=s.base_sha,
        to_sha=new_head,
        changed_files=files,
        commit_count=len(git_svc.commits_between(repo.path, s.base_sha, new_head)),
        source="agent_session",
        agent_session_id=s.id,
        summary=s.task,
    )
    repo.last_synced_at = datetime.utcnow()
    repo.last_synced_sha = new_head
    db.add(history)
    db.commit()

    clear_context(repo)

    return {"status": "ok", "final_sha": new_head, "changed_files": files}


@router.post("/agent-sessions/{sid}/discard")
def discard(sid: str, db: Session = Depends(get_db)) -> dict:
    s = db.get(AgentSession, sid)
    if not s:
        raise HTTPException(404, "session not found")

    repo = db.get(Repo, s.repo_id)
    if not repo:
        raise HTTPException(500, "orphan session")

    try:
        git_svc.reset_working_tree(repo.path)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))

    clear_context(repo)

    s.status = "discarded"
    if not s.ended_at:
        s.ended_at = datetime.utcnow()
    db.commit()
    return {"status": "ok"}


@router.get("/repos/{repo_id}/agent-sessions", response_model=list[SessionOut])
def list_sessions(repo_id: str, db: Session = Depends(get_db)) -> list[AgentSession]:
    return (
        db.query(AgentSession)
        .filter(AgentSession.repo_id == repo_id)
        .order_by(AgentSession.started_at.desc())
        .limit(50)
        .all()
    )


@router.get("/repos/{repo_id}/agent-diff")
def repo_agent_diff(repo_id: str, base_sha: str | None = None, db: Session = Depends(get_db)) -> dict:
    """Return the diff of the working tree relative to base_sha (or HEAD)."""
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    try:
        base = base_sha or git_svc.head_sha(repo.path)
        return {"base_sha": base, "diff": git_svc.diff_since(repo.path, base)}
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))
