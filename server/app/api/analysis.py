"""Repo analysis endpoints."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents import config as agent_cfg
from app.analyzer import service as analyzer_svc
from app.analyzer.patch import PatchError, SECTION_LISTS, apply_ops
from app.store.db import Repo, RepoAnalysis, get_db

router = APIRouter(prefix="/api", tags=["analysis"])


class StartAnalysisBody(BaseModel):
    agent_id: str
    sections: list[str] | None = None
    audience_level: str | None = None
    locale: str | None = None


class AnalysisOut(BaseModel):
    id: str
    repo_id: str
    analyzed_sha: str | None
    analyzed_branch: str | None
    agent_id: str
    agent_session_id: str | None
    status: str
    overview: dict | None
    domains: dict | None
    concepts: dict | None
    directories: dict | None
    flows: dict | None
    error: str | None
    started_at: datetime
    ended_at: datetime | None


def _to_out(a: RepoAnalysis) -> AnalysisOut:
    return AnalysisOut(
        id=a.id,
        repo_id=a.repo_id,
        analyzed_sha=a.analyzed_sha,
        analyzed_branch=a.analyzed_branch,
        agent_id=a.agent_id,
        agent_session_id=a.agent_session_id,
        status=a.status,
        overview=a.overview_json,
        domains=a.domains_json,
        concepts=a.concepts_json,
        directories=a.directories_json,
        flows=a.flows_json,
        error=a.error,
        started_at=a.started_at,
        ended_at=a.ended_at,
    )


@router.post("/repos/{repo_id}/analyze", response_model=AnalysisOut, status_code=201)
async def start_analysis(
    repo_id: str, body: StartAnalysisBody, db: Session = Depends(get_db)
) -> AnalysisOut:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")

    agent = agent_cfg.get_agent(body.agent_id)
    if not agent:
        raise HTTPException(400, f"unknown agent_id: {body.agent_id}")

    try:
        analysis = await analyzer_svc.start_analysis(
            db, repo, agent, body.sections,
            audience_level=body.audience_level,
            locale=body.locale,
        )
    except analyzer_svc.AnalysisError as e:
        raise HTTPException(409, str(e))
    except RuntimeError as e:
        raise HTTPException(500, str(e))
    return _to_out(analysis)


@router.get("/repos/{repo_id}/analysis/latest", response_model=AnalysisOut | None)
def latest_analysis(
    repo_id: str,
    branch: str | None = None,
    db: Session = Depends(get_db),
) -> AnalysisOut | None:
    """Return the composed "latest analysis" for the branch.

    Because analysis can now be partial (regenerating just concepts, or just
    flows), the latest visible state is a per-section composition: for each
    section, pick the newest analysis where that section is non-null.

    Meta fields (`agent_id`, `agent_session_id`, `status`, timestamps) come
    from the most recent analysis row overall — that's the run the UI is
    currently polling/streaming from.
    """
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")

    base = db.query(RepoAnalysis).filter(RepoAnalysis.repo_id == repo_id)
    if branch:
        base = base.filter(RepoAnalysis.analyzed_branch == branch)

    latest_meta = base.order_by(RepoAnalysis.started_at.desc()).first()
    if not latest_meta:
        return None

    def latest_with(col) -> RepoAnalysis | None:
        return (
            base.filter(col.isnot(None))
            .order_by(RepoAnalysis.started_at.desc())
            .first()
        )

    latest_overview = latest_with(RepoAnalysis.overview_json)
    latest_domains = latest_with(RepoAnalysis.domains_json)
    latest_concepts = latest_with(RepoAnalysis.concepts_json)
    latest_directories = latest_with(RepoAnalysis.directories_json)
    latest_flows = latest_with(RepoAnalysis.flows_json)

    return AnalysisOut(
        id=latest_meta.id,
        repo_id=latest_meta.repo_id,
        analyzed_sha=latest_meta.analyzed_sha,
        analyzed_branch=latest_meta.analyzed_branch,
        agent_id=latest_meta.agent_id,
        agent_session_id=latest_meta.agent_session_id,
        status=latest_meta.status,
        overview=latest_overview.overview_json if latest_overview else None,
        domains=latest_domains.domains_json if latest_domains else None,
        concepts=latest_concepts.concepts_json if latest_concepts else None,
        directories=latest_directories.directories_json if latest_directories else None,
        flows=latest_flows.flows_json if latest_flows else None,
        error=latest_meta.error,
        started_at=latest_meta.started_at,
        ended_at=latest_meta.ended_at,
    )


@router.get("/repos/{repo_id}/analyses", response_model=list[AnalysisOut])
def list_analyses(
    repo_id: str,
    branch: str | None = None,
    db: Session = Depends(get_db),
) -> list[AnalysisOut]:
    q = db.query(RepoAnalysis).filter(RepoAnalysis.repo_id == repo_id)
    if branch:
        q = q.filter(RepoAnalysis.analyzed_branch == branch)
    rows = q.order_by(RepoAnalysis.started_at.desc()).limit(20).all()
    return [_to_out(r) for r in rows]


@router.get("/analyses/{analysis_id}", response_model=AnalysisOut)
def get_analysis(analysis_id: str, db: Session = Depends(get_db)) -> AnalysisOut:
    row = db.get(RepoAnalysis, analysis_id)
    if not row:
        raise HTTPException(404, "analysis not found")
    return _to_out(row)


@router.post("/analyses/{analysis_id}/cancel", response_model=AnalysisOut)
async def cancel_analysis(analysis_id: str, db: Session = Depends(get_db)) -> AnalysisOut:
    """Stop a running analysis.

    - If the analysis has an active agent_session, terminate the subprocess.
    - Mark analysis as failed with "分析已取消".
    - Safe to call even when no agent_session is attached (early failures).
    """
    from app.agents import session as agent_session
    from app.git import service as git_svc
    from datetime import datetime

    row = db.get(RepoAnalysis, analysis_id)
    if not row:
        raise HTTPException(404, "analysis not found")
    if row.status not in ("running", "pending"):
        return _to_out(row)

    # Try cancelling the underlying agent session (best effort)
    if row.agent_session_id:
        try:
            await agent_session.cancel_session(row.agent_session_id)
        except Exception:
            pass

    row.status = "failed"
    row.error = "Analysis cancelled"
    row.ended_at = datetime.utcnow()
    db.commit()

    # Best-effort cleanup of CONTEXT.md that might have been written
    try:
        from app.agents.context import clear_context
        repo = db.get(Repo, row.repo_id)
        if repo:
            clear_context(repo)
    except Exception:
        pass

    return _to_out(row)


class PatchSectionIn(BaseModel):
    branch: str
    section: str  # overview | domains | concepts | directories | flows
    ops: list[dict]


@router.patch("/repos/{repo_id}/analysis/section", response_model=AnalysisOut)
def patch_analysis_section(
    repo_id: str, body: PatchSectionIn, db: Session = Depends(get_db)
) -> AnalysisOut:
    """Apply chat-proposed small-grained edits to a single analysis section.

    The edited result is persisted as a NEW RepoAnalysis row with only
    that section filled (agent_id="__manual_edit__"), mirroring the
    existing "partial regeneration" DB pattern. Other sections keep
    surfacing from earlier rows via `latest_analysis`'s per-section
    composition.
    """
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    if body.section not in SECTION_LISTS:
        raise HTTPException(
            400,
            f"unknown section {body.section!r}, valid: {list(SECTION_LISTS.keys())}",
        )
    if not body.ops:
        raise HTTPException(400, "ops is empty")

    # Find the current value for this section from the most recent row
    # where it's non-null (matches latest_analysis's per-section pick).
    col_name = f"{body.section}_json"
    col = getattr(RepoAnalysis, col_name)
    current_row = (
        db.query(RepoAnalysis)
        .filter(
            RepoAnalysis.repo_id == repo_id,
            RepoAnalysis.analyzed_branch == body.branch,
            col.isnot(None),
        )
        .order_by(RepoAnalysis.started_at.desc())
        .first()
    )
    current_value = getattr(current_row, col_name) if current_row else None

    try:
        new_value = apply_ops(current_value, body.section, body.ops)
    except PatchError as e:
        raise HTTPException(400, str(e))

    # Find current head SHA for provenance (best-effort — won't fail the patch)
    from app.git import service as git_svc
    try:
        head = git_svc.head_sha(repo.path)
    except Exception:  # noqa: BLE001
        head = None

    now = datetime.utcnow()
    row = RepoAnalysis(
        repo_id=repo_id,
        analyzed_sha=head,
        analyzed_branch=body.branch,
        agent_id="__manual_edit__",
        status="succeeded",
        started_at=now,
        ended_at=now,
    )
    setattr(row, col_name, new_value)
    db.add(row)
    db.commit()
    db.refresh(row)

    # Return the composed latest, same as start_analysis / cancel_analysis do.
    # The caller (frontend chat) will then refresh its architecture panel.
    return latest_analysis(repo_id=repo_id, branch=body.branch, db=db)  # type: ignore[return-value]
