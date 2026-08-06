"""Repo CRUD, check-updates, sync, activity."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.git import service as git_svc
from app.store.db import Repo, SyncHistory, get_db

router = APIRouter(prefix="/api", tags=["repos"])


class RepoCreate(BaseModel):
    path: str
    name: str | None = None


class RepoOut(BaseModel):
    id: str
    name: str
    path: str
    default_branch: str
    last_synced_at: datetime | None
    last_synced_sha: str | None
    created_at: datetime

    class Config:
        from_attributes = True


class RepoSummary(RepoOut):
    head_sha: str | None = None
    current_branch: str | None = None
    is_clean: bool | None = None


@router.post("/repos", response_model=RepoOut, status_code=201)
def create_repo(body: RepoCreate, db: Session = Depends(get_db)) -> Repo:
    path = str(Path(body.path).expanduser().resolve())
    p = Path(path)
    if not p.exists() or not p.is_dir():
        raise HTTPException(400, f"path does not exist or is not a directory: {path}")

    try:
        git_svc.open_repo(path)
    except git_svc.GitError as e:
        raise HTTPException(400, str(e))

    if db.query(Repo).filter(Repo.path == path).first():
        raise HTTPException(409, "repo already added")

    name = body.name or p.name
    try:
        branch = git_svc.current_branch(path)
    except git_svc.GitError:
        branch = "main"

    repo = Repo(name=name, path=path, default_branch=branch)
    db.add(repo)
    db.commit()
    db.refresh(repo)
    return repo


@router.get("/repos", response_model=list[RepoOut])
def list_repos(db: Session = Depends(get_db)) -> list[Repo]:
    return db.query(Repo).order_by(Repo.created_at.desc()).all()


@router.get("/repos/{repo_id}", response_model=RepoSummary)
def get_repo(repo_id: str, db: Session = Depends(get_db)) -> RepoSummary:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    try:
        head = git_svc.head_sha(repo.path)
        branch = git_svc.current_branch(repo.path)
        clean = git_svc.is_clean(repo.path)
    except git_svc.GitError:
        head = branch = None
        clean = None
    return RepoSummary(
        id=repo.id,
        name=repo.name,
        path=repo.path,
        default_branch=repo.default_branch,
        last_synced_at=repo.last_synced_at,
        last_synced_sha=repo.last_synced_sha,
        created_at=repo.created_at,
        head_sha=head,
        current_branch=branch,
        is_clean=clean,
    )


@router.delete("/repos/{repo_id}", status_code=204)
def delete_repo(repo_id: str, db: Session = Depends(get_db)) -> None:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    db.delete(repo)
    db.commit()


@router.get("/repos/{repo_id}/status")
def repo_status(repo_id: str, db: Session = Depends(get_db)) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    try:
        return {
            "head_sha": git_svc.head_sha(repo.path),
            "current_branch": git_svc.current_branch(repo.path),
            "is_clean": git_svc.is_clean(repo.path),
            "dirty": git_svc.dirty_summary(repo.path),
        }
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))


@router.get("/repos/{repo_id}/commits")
def repo_commits(repo_id: str, limit: int = 20, db: Session = Depends(get_db)) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    commits = git_svc.recent_commits(repo.path, limit=limit)
    return {"commits": [c.__dict__ for c in commits]}


@router.get("/repos/{repo_id}/branches")
def repo_branches(repo_id: str, db: Session = Depends(get_db)) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    try:
        branches = git_svc.list_branches(repo.path)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))
    return {
        "branches": [
            {
                "name": b.name,
                "is_current": b.is_current,
                "is_remote": b.is_remote,
                "upstream": b.upstream,
            }
            for b in branches
        ]
    }


class CheckoutBody(BaseModel):
    branch: str


@router.post("/repos/{repo_id}/checkout")
def repo_checkout(
    repo_id: str, body: CheckoutBody, db: Session = Depends(get_db)
) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    if not git_svc.is_clean(repo.path):
        raise HTTPException(
            409,
            {
                "error": "working tree is not clean",
                "hint": "commit or stash your changes before switching branches",
                "dirty": git_svc.dirty_summary(repo.path),
            },
        )
    try:
        git_svc.checkout(repo.path, body.branch)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))
    return {
        "current_branch": git_svc.current_branch(repo.path),
        "head_sha": git_svc.head_sha_or_empty(repo.path),
    }


@router.get("/repos/{repo_id}/check-updates")
def check_updates(repo_id: str, db: Session = Depends(get_db)) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    branch = repo.default_branch
    try:
        return git_svc.check_updates(repo.path, repo.last_synced_sha, branch)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))


class SyncOut(BaseModel):
    from_sha: str | None
    to_sha: str
    changed_files: list[str]
    commit_count: int
    synced_at: datetime


@router.post("/repos/{repo_id}/sync", response_model=SyncOut)
def sync(repo_id: str, db: Session = Depends(get_db)) -> SyncOut:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")

    try:
        base_sha = repo.last_synced_sha or git_svc.head_sha(repo.path)
        new_head = git_svc.pull(repo.path)
        if new_head == base_sha:
            files: list[str] = []
        else:
            files = git_svc.changed_files(repo.path, base_sha, new_head)
        commits = git_svc.commits_between(repo.path, base_sha, new_head)
    except git_svc.GitError as e:
        raise HTTPException(500, str(e))

    history = SyncHistory(
        repo_id=repo.id,
        from_sha=base_sha,
        to_sha=new_head,
        changed_files=files,
        commit_count=len(commits),
        source="manual_sync",
    )
    repo.last_synced_at = datetime.utcnow()
    repo.last_synced_sha = new_head
    db.add(history)
    db.commit()

    return SyncOut(
        from_sha=base_sha,
        to_sha=new_head,
        changed_files=files,
        commit_count=len(commits),
        synced_at=history.synced_at,
    )


@router.get("/repos/{repo_id}/sync-history")
def sync_history(repo_id: str, db: Session = Depends(get_db)) -> dict:
    repo = db.get(Repo, repo_id)
    if not repo:
        raise HTTPException(404, "repo not found")
    rows = (
        db.query(SyncHistory)
        .filter(SyncHistory.repo_id == repo_id)
        .order_by(SyncHistory.synced_at.desc())
        .limit(50)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "from_sha": r.from_sha,
                "to_sha": r.to_sha,
                "commit_count": r.commit_count,
                "changed_files": r.changed_files,
                "source": r.source,
                "agent_session_id": r.agent_session_id,
                "synced_at": r.synced_at.isoformat(),
            }
            for r in rows
        ]
    }
