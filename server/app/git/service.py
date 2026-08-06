"""High-level git operations used by the app.

All git operations go through this module. Other layers must not
`import git` or shell out to `git` directly.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

from git import GitCommandError, InvalidGitRepositoryError, Repo as GitRepo

logger = logging.getLogger(__name__)


class GitError(RuntimeError):
    pass


class DirtyWorkingTreeError(GitError):
    pass


@dataclass
class CommitInfo:
    sha: str
    short_sha: str
    author: str
    message: str
    timestamp: str

    @classmethod
    def from_commit(cls, c) -> "CommitInfo":
        return cls(
            sha=c.hexsha,
            short_sha=c.hexsha[:8],
            author=c.author.name or "",
            message=c.message.strip(),
            timestamp=c.committed_datetime.isoformat(),
        )


def _open(path: str | Path) -> GitRepo:
    try:
        return GitRepo(path)
    except (InvalidGitRepositoryError, Exception) as e:
        raise GitError(f"Not a git repository: {path} ({e})") from e


def open_repo(path: str | Path) -> GitRepo:
    return _open(path)


def is_clean(path: str | Path) -> bool:
    """True if working tree has no changes and no untracked files."""
    repo = _open(path)
    return not repo.is_dirty(untracked_files=True)


def dirty_summary(path: str | Path) -> dict[str, list[str]]:
    """Return the current dirty state, so the API can tell the user what's in the way."""
    repo = _open(path)
    modified = [item.a_path for item in repo.index.diff(None)]
    staged = [item.a_path for item in repo.index.diff("HEAD")] if repo.head.is_valid() else []
    untracked = list(repo.untracked_files)
    return {"modified": modified, "staged": staged, "untracked": untracked}


def head_sha(path: str | Path) -> str:
    repo = _open(path)
    try:
        return repo.head.commit.hexsha
    except (ValueError, Exception) as e:
        raise GitError(f"repo has no commits yet: {e}") from e


def head_sha_or_empty(path: str | Path) -> str:
    """Same as head_sha but returns '' for repos with no commits."""
    try:
        return head_sha(path)
    except GitError:
        return ""


def has_commits(path: str | Path) -> bool:
    repo = _open(path)
    try:
        _ = repo.head.commit.hexsha
        return True
    except Exception:
        return False


def current_branch(path: str | Path) -> str:
    repo = _open(path)
    try:
        return repo.active_branch.name
    except (TypeError, ValueError):
        return "HEAD"  # detached or unborn


def fetch(path: str | Path) -> None:
    repo = _open(path)
    try:
        for remote in repo.remotes:
            remote.fetch()
    except GitCommandError as e:
        raise GitError(f"git fetch failed: {e}") from e


def commits_between(path: str | Path, from_sha: str, to_ref: str) -> list[CommitInfo]:
    """Commits in `to_ref` that are not in `from_sha` (ancestors excluded)."""
    repo = _open(path)
    try:
        rev = f"{from_sha}..{to_ref}"
        commits = list(repo.iter_commits(rev))
    except GitCommandError as e:
        raise GitError(f"git log {rev} failed: {e}") from e
    return [CommitInfo.from_commit(c) for c in commits]


def check_updates(path: str | Path, last_synced_sha: str | None, branch: str) -> dict:
    """Fetch + describe what's new relative to last sync."""
    fetch(path)
    repo = _open(path)
    try:
        remote_ref = f"origin/{branch}"
        repo.commit(remote_ref)  # validate
    except Exception:
        remote_ref = branch

    base_sha = last_synced_sha or head_sha(path)
    commits = commits_between(path, base_sha, remote_ref)
    return {
        "base_sha": base_sha,
        "remote_ref": remote_ref,
        "remote_sha": repo.commit(remote_ref).hexsha,
        "new_commits": len(commits),
        "commits": [c.__dict__ for c in commits],
    }


def pull(path: str | Path) -> str:
    """Fast-forward pull the current branch. Returns the new HEAD sha."""
    repo = _open(path)
    try:
        repo.git.pull("--ff-only")
    except GitCommandError as e:
        raise GitError(f"git pull failed: {e}") from e
    return head_sha(path)


def changed_files(path: str | Path, from_sha: str, to_sha: str) -> list[str]:
    repo = _open(path)
    try:
        raw = repo.git.diff("--name-only", f"{from_sha}..{to_sha}")
    except GitCommandError as e:
        raise GitError(f"git diff failed: {e}") from e
    return [line for line in raw.splitlines() if line.strip()]


def recent_commits(path: str | Path, limit: int = 20) -> list[CommitInfo]:
    repo = _open(path)
    if not has_commits(path):
        return []
    return [CommitInfo.from_commit(c) for c in repo.iter_commits(max_count=limit)]


def commit_all(path: str | Path, message: str) -> str:
    """git add -A && git commit. Returns new HEAD sha. Raises if nothing to commit."""
    repo = _open(path)
    try:
        repo.git.add("--all")
        repo.git.commit("-m", message)
    except GitCommandError as e:
        raise GitError(f"git commit failed: {e}") from e
    return head_sha(path)


def reset_working_tree(path: str | Path) -> None:
    """Restore working tree to HEAD state and remove untracked files.

    ⚠️ Destructive. Callers must have confirmed with the user.
    """
    repo = _open(path)
    try:
        repo.git.checkout(".")
        repo.git.clean("-fd")
    except GitCommandError as e:
        raise GitError(f"reset failed: {e}") from e


def dirty_paths_snapshot(path: str | Path) -> set[str]:
    """Return a set of file paths that are currently modified/staged/untracked.

    Used to remember pre-analysis state so we can revert only newly-introduced
    changes after analysis completes, while preserving the user's WIP.
    """
    repo = _open(path)
    paths: set[str] = set()
    try:
        paths.update(item.a_path for item in repo.index.diff(None))
    except Exception:
        pass
    try:
        if repo.head.is_valid():
            paths.update(item.a_path for item in repo.index.diff("HEAD"))
    except Exception:
        pass
    paths.update(repo.untracked_files)
    return paths


def revert_new_changes(path: str | Path, prior_snapshot: set[str]) -> dict:
    """Revert any changes that appeared AFTER `prior_snapshot` was taken.

    - Files that became modified but weren't in the snapshot → `git checkout -- <file>`
    - Files that became untracked but weren't in the snapshot → delete
    - Files that were already dirty at snapshot time → left alone (user's WIP)

    Returns a summary dict of what was reverted.
    """
    repo = _open(path)
    current = dirty_paths_snapshot(path)
    to_revert = current - prior_snapshot

    reverted_tracked: list[str] = []
    deleted_untracked: list[str] = []

    if not to_revert:
        return {"reverted_tracked": [], "deleted_untracked": []}

    untracked_now = set(repo.untracked_files)
    for p in to_revert:
        full = Path(path) / p
        if p in untracked_now:
            try:
                if full.is_dir() and not full.is_symlink():
                    import shutil
                    shutil.rmtree(full, ignore_errors=True)
                elif full.exists() or full.is_symlink():
                    full.unlink(missing_ok=True)
                deleted_untracked.append(p)
            except OSError:
                pass
        else:
            try:
                repo.git.checkout("HEAD", "--", p)
                reverted_tracked.append(p)
            except GitCommandError:
                pass

    return {
        "reverted_tracked": reverted_tracked,
        "deleted_untracked": deleted_untracked,
    }


def diff_since(path: str | Path, base_sha: str) -> str:
    """Return unified diff of working tree relative to base_sha."""
    repo = _open(path)
    try:
        return repo.git.diff(base_sha)
    except GitCommandError as e:
        raise GitError(f"git diff failed: {e}") from e


@dataclass
class BranchInfo:
    name: str
    is_current: bool
    is_remote: bool
    upstream: str | None = None
    ahead: int | None = None
    behind: int | None = None


def list_branches(path: str | Path) -> list[BranchInfo]:
    """Return local branches + remote-only branches (deduped).

    - Local branches come first (with their upstream, if any).
    - Remote branches are included when there is no local branch that tracks
      them, so users can switch to a branch that only exists on the remote.
    - Ordering: current first, then local, then remote, alphabetically.
    """
    repo = _open(path)
    try:
        current = current_branch(path)
    except Exception:
        current = ""

    result: dict[str, BranchInfo] = {}
    tracked_remotes: set[str] = set()

    try:
        for head in repo.branches:  # local heads
            up = head.tracking_branch()
            up_name = up.name if up else None
            result[head.name] = BranchInfo(
                name=head.name,
                is_current=(head.name == current),
                is_remote=False,
                upstream=up_name,
            )
            if up_name:
                tracked_remotes.add(up_name)
    except Exception as e:  # noqa: BLE001
        raise GitError(f"list local branches failed: {e}") from e

    try:
        for remote in repo.remotes:
            for ref in remote.refs:
                # Skip HEAD alias (e.g. origin/HEAD -> origin/main)
                if ref.remote_head == "HEAD":
                    continue
                # Skip remote branches already tracked by a local branch
                if ref.name in tracked_remotes:
                    continue
                # And skip if a local branch of the same short name exists
                short = ref.remote_head
                if short in result:
                    continue
                result[ref.name] = BranchInfo(
                    name=ref.name,
                    is_current=False,
                    is_remote=True,
                    upstream=None,
                )
    except Exception:  # noqa: BLE001
        # Remote enumeration failure is non-fatal (repos with no remote, etc.)
        pass

    branches = list(result.values())
    branches.sort(key=lambda b: (not b.is_current, b.is_remote, b.name))
    return branches


def checkout(path: str | Path, branch: str) -> None:
    """Switch to a branch. Requires clean working tree.

    - Local branch name → plain checkout.
    - Remote ref (e.g. `origin/feature/x`) → create local tracking branch
      first, then checkout.
    """
    if not is_clean(path):
        raise GitError(
            "working tree is not clean; commit or stash your changes before switching branches"
        )
    repo = _open(path)

    # Detect if this is a remote ref like "origin/foo/bar"
    local_name = branch
    remote_ref: str | None = None
    for remote in repo.remotes:
        prefix = remote.name + "/"
        if branch.startswith(prefix):
            candidate = branch[len(prefix):]
            if candidate:
                remote_ref = branch
                local_name = candidate
                break

    try:
        # Already-existing local branch → simple checkout
        if any(b.name == local_name for b in repo.branches):
            repo.git.checkout(local_name)
        elif remote_ref is not None:
            # Create a local branch that tracks the remote ref
            repo.git.checkout("-b", local_name, "--track", remote_ref)
        else:
            # Fallback: let git DWIM (may create tracking branch automatically)
            repo.git.checkout(branch)
    except GitCommandError as e:
        raise GitError(f"git checkout {branch} failed: {e.stderr or e}") from e
