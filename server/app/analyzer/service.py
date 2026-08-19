"""Analysis orchestration: run agent → parse JSON → persist RepoAnalysis.

Flow:
  1. Caller invokes `start_analysis(db, repo, agent)`.
  2. We create a RepoAnalysis row (status=running) and an agent session with
     a fixed analysis prompt.
  3. A background task waits for the session to finish, extracts JSON from
     the events, and updates the analysis row.
  4. If the agent produced any file changes (it shouldn't for read-only
     analysis, but we cannot trust that), we discard them.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import datetime

from sqlalchemy.orm import Session

from app.agents import session as agent_session
from app.agents.config import AgentConfig
from app.analyzer.prompts import render_analysis_prompt
from app.git import service as git_svc
from app.store.db import AgentEvent, AgentSession, Repo, RepoAnalysis, SessionLocal

logger = logging.getLogger(__name__)


ANALYSIS_TAG_RE = re.compile(r"<ANALYSIS>\s*(.*?)\s*</ANALYSIS>", re.DOTALL)

# Hold strong references to background watcher tasks so they aren't gc'd.
_pending: set[asyncio.Task] = set()


class AnalysisError(RuntimeError):
    pass


async def start_analysis(
    db: Session,
    repo: Repo,
    agent: AgentConfig,
    sections: list[str] | None = None,
    *,
    audience_level: str | None = None,
    locale: str | None = None,
) -> RepoAnalysis:
    """Kick off a new analysis. Returns the RepoAnalysis row immediately;
    the background task will populate it when the agent finishes.

    - `sections=None` → full analysis (domains + concepts + directories + flows)
    - `sections=["concepts"]` → only regenerate that section. Other sections'
      values remain visible because `latest_analysis` merges per-section
      across multiple analysis rows.

    Analysis reads the CURRENT worktree (including uncommitted / untracked
    files). We snapshot the pre-analysis dirty state and, after the agent
    finishes, revert only the paths that *became* dirty during analysis —
    preserving the user's WIP.
    """
    try:
        head = git_svc.head_sha(repo.path)
    except git_svc.GitError:
        head = None

    try:
        branch = git_svc.current_branch(repo.path)
    except git_svc.GitError:
        branch = None

    prior_snapshot = git_svc.dirty_paths_snapshot(repo.path)

    analysis = RepoAnalysis(
        repo_id=repo.id,
        analyzed_sha=head,
        analyzed_branch=branch,
        agent_id=agent.id,
        status="running",
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    task = render_analysis_prompt(
        repo_name=repo.name,
        repo_path=repo.path,
        default_branch=repo.default_branch,
        sections=sections,
        audience_level=audience_level,
        locale=locale,
    )

    try:
        session = await agent_session.start_session(
            db, repo, agent, task, require_clean=False
        )
    except Exception as e:  # noqa: BLE001
        analysis.status = "failed"
        analysis.error = f"failed to start agent: {e}"
        analysis.ended_at = datetime.utcnow()
        db.commit()
        raise

    analysis.agent_session_id = session.id
    db.commit()

    # Persist a chat message pair so the analysis run shows up in the chat
    # history panel and survives refresh. Analyses land in whichever
    # conversation is currently active for this repo.
    try:
        from app.chat import history as chat_history
        is_zh = (locale or "").lower().startswith("zh")
        if is_zh:
            section_hint = (
                f"（{ '、'.join(sections) }）" if sections else ""
            )
            label = f"🔍 分析仓库架构{section_hint} · {repo.name}"
        else:
            section_hint = f" ({', '.join(sections)})" if sections else ""
            label = f"🔍 Analyzing architecture{section_hint} · {repo.name}"
        conv = chat_history.get_or_create_active(db, repo.id)
        chat_history.append_pair(
            db,
            repo.id,
            conv.id,
            label,
            session.id,
            kind="analysis",
        )
    except Exception:  # noqa: BLE001
        logger.exception("failed to persist analysis chat pair")

    t = asyncio.create_task(
        _watch_session(analysis.id, session.id, repo.id, prior_snapshot, sections)
    )
    _pending.add(t)
    t.add_done_callback(_pending.discard)
    return analysis


async def _watch_session(
    analysis_id: str,
    session_id: str,
    repo_id: str,
    prior_snapshot: set[str],
    sections: list[str] | None,
) -> None:
    """Wait for the underlying agent session to finish, then process it."""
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

    await _finalize(analysis_id, session_id, repo_id, prior_snapshot, sections)


async def _finalize(
    analysis_id: str,
    session_id: str,
    repo_id: str,
    prior_snapshot: set[str],
    sections: list[str] | None,
) -> None:
    db = SessionLocal()
    try:
        analysis: RepoAnalysis | None = db.get(RepoAnalysis, analysis_id)
        if not analysis:
            return

        session = db.get(AgentSession, session_id)
        repo = db.get(Repo, repo_id)
        if not session or not repo:
            analysis.status = "failed"
            analysis.error = "orphaned analysis"
            analysis.ended_at = datetime.utcnow()
            db.commit()
            return

        events = (
            db.query(AgentEvent)
            .filter(AgentEvent.session_id == session_id)
            .order_by(AgentEvent.seq)
            .all()
        )
        text_blob_parts: list[str] = []
        for ev in events:
            payload = ev.payload or {}
            if ev.type == "text":
                text_blob_parts.append(payload.get("content", ""))
            elif ev.type == "finish":
                msg = payload.get("message") or ""
                if msg:
                    text_blob_parts.append(msg)
        # Concat with NO separator: text events are token-level deltas; adding
        # a newline between them would break tags like "<ANALYSIS>" that were
        # split across chunks (e.g. one delta is "<A", the next is "NALYSIS>").
        text_blob = "".join(text_blob_parts)

        parsed = _extract_analysis_json(text_blob, sections=sections)
        if parsed is None:
            analysis.status = "failed"
            if session.status == "cancelled":
                analysis.error = "Analysis cancelled"
            elif session.status == "failed":
                analysis.error = "Agent session failed (check CLI auth / network)"
            else:
                analysis.error = "Agent did not emit a valid <ANALYSIS>...</ANALYSIS> JSON block"
            analysis.ended_at = datetime.utcnow()
            db.commit()
            _cleanup_working_tree(repo, prior_snapshot)
            return

        # Only write the sections that were requested (or all sections when
        # `sections is None`). Unspecified sections stay NULL on this row,
        # and `latest_analysis` will surface the latest non-null value from
        # a previous row for those.
        wanted = set(sections) if sections else {"overview", "domains", "concepts", "directories", "flows"}
        if "overview" in wanted:
            analysis.overview_json = parsed.get("overview") or None
        if "domains" in wanted:
            analysis.domains_json = {
                "domains": parsed.get("domains", []),
                "edges": parsed.get("edges", []),
            }
        if "concepts" in wanted:
            analysis.concepts_json = {"concepts": parsed.get("concepts", [])}
        if "directories" in wanted:
            analysis.directories_json = {"directories": parsed.get("directories", [])}
        if "flows" in wanted:
            analysis.flows_json = {"flows": parsed.get("flows", [])}

        analysis.status = "succeeded" if session.status == "succeeded" else "failed"
        analysis.error = None if analysis.status == "succeeded" else "agent session failed"
        analysis.ended_at = datetime.utcnow()
        db.commit()

        _cleanup_working_tree(repo, prior_snapshot)
    finally:
        db.close()


def _cleanup_working_tree(repo: Repo, prior_snapshot: set[str]) -> None:
    """Revert only the changes agent introduced during analysis.

    Files that were already dirty before analysis are left untouched so the
    user's WIP is preserved. Also removes the CONTEXT.md we wrote (which is
    gitignored, so the revert step won't catch it).
    """
    try:
        from app.agents.context import clear_context
        clear_context(repo)
    except Exception:
        logger.exception("analysis cleanup: clear_context failed")
    try:
        result = git_svc.revert_new_changes(repo.path, prior_snapshot)
        if result["reverted_tracked"] or result["deleted_untracked"]:
            logger.info(
                "analysis cleanup: reverted %d tracked, deleted %d untracked",
                len(result["reverted_tracked"]),
                len(result["deleted_untracked"]),
            )
    except git_svc.GitError:
        logger.exception("failed to clean up analysis changes")


def _extract_analysis_json(
    blob: str, sections: list[str] | None = None
) -> dict | None:
    """Return the newest tagged analysis that contains useful requested data.

    Some CLIs echo the submitted prompt, including its valid placeholder
    `<ANALYSIS>` example. Searching newest-first prevents that example from
    shadowing the assistant's final result, while validation keeps a lone
    echoed example from being reported as a successful analysis.
    """
    candidates = [candidate.strip() for candidate in ANALYSIS_TAG_RE.findall(blob)]
    for candidate in reversed(candidates):
        parsed = _parse_json_candidate(candidate)
        if parsed is not None and _has_useful_analysis(parsed, sections):
            return parsed

    if not candidates:
        # Fallback: try to find the largest {...} block that parses
        for candidate in _brace_candidates(blob):
            parsed = _parse_json_candidate(candidate)
            if parsed is not None and _has_useful_analysis(parsed, sections):
                return parsed
    return None


def _parse_json_candidate(candidate: str) -> dict | None:
    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        # Best effort: strip trailing commas and retry
        cleaned = re.sub(r",\s*([}\]])", r"\1", candidate)
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError:
            return None
    return parsed if isinstance(parsed, dict) else None


def _has_useful_analysis(parsed: dict, sections: list[str] | None) -> bool:
    wanted = set(sections or ("overview", "domains", "concepts", "directories", "flows"))
    minimum_items = {"domains": 3, "concepts": 5, "directories": 10, "flows": 3}

    for section in wanted:
        value = parsed.get(section)
        if section == "overview":
            if not isinstance(value, dict):
                return False
            if value.get("pitch") in (None, "", "...", "…"):
                return False
            if len(value.get("mental_model") or []) < 3:
                return False
            if len(value.get("reading_order") or []) < 5:
                return False
        else:
            if not isinstance(value, list) or len(value) < minimum_items[section]:
                return False
            first = value[0]
            if not isinstance(first, dict):
                return False
            identity_key = {
                "domains": "id",
                "concepts": "name",
                "directories": "path",
                "flows": "id",
            }[section]
            if first.get(identity_key) in (None, "", "...", "…"):
                return False
    return True


def _brace_candidates(text: str) -> list[str]:
    """Yield substrings that look like top-level JSON objects (largest first)."""
    results: list[str] = []
    depth = 0
    start = -1
    for i, ch in enumerate(text):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start != -1:
                results.append(text[start : i + 1])
                start = -1
    results.sort(key=len, reverse=True)
    return results
