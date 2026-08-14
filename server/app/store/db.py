"""SQLAlchemy models and database bootstrap."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    text,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    Session,
    mapped_column,
    sessionmaker,
    relationship,
)

from app.settings import DB_URL


class Base(DeclarativeBase):
    pass


def _uid() -> str:
    return uuid.uuid4().hex[:12]


def _now() -> datetime:
    return datetime.utcnow()


class Repo(Base):
    __tablename__ = "repos"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    name: Mapped[str] = mapped_column(String(255))
    path: Mapped[str] = mapped_column(String(1024), unique=True)
    default_branch: Mapped[str] = mapped_column(String(255), default="main")
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_synced_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class SyncHistory(Base):
    __tablename__ = "sync_history"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"))
    from_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    to_sha: Mapped[str] = mapped_column(String(64))
    changed_files: Mapped[Any] = mapped_column(JSON, default=list)
    commit_count: Mapped[int] = mapped_column(Integer, default=0)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(32), default="manual_sync")  # manual_sync | agent_session
    agent_session_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    synced_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class AgentSession(Base):
    __tablename__ = "agent_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"))
    agent_id: Mapped[str] = mapped_column(String(64))
    task: Mapped[str] = mapped_column(Text)
    cwd: Mapped[str] = mapped_column(String(1024))
    status: Mapped[str] = mapped_column(String(32), default="running")  # running|succeeded|failed|cancelled|discarded
    base_sha: Mapped[str] = mapped_column(String(64))
    final_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    events: Mapped[list["AgentEvent"]] = relationship(
        "AgentEvent", back_populates="session", cascade="all, delete-orphan"
    )


class AgentEvent(Base):
    __tablename__ = "agent_events"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    session_id: Mapped[str] = mapped_column(String(32), ForeignKey("agent_sessions.id"))
    seq: Mapped[int] = mapped_column(Integer)
    type: Mapped[str] = mapped_column(String(32))
    payload: Mapped[Any] = mapped_column(JSON, default=dict)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=_now)

    session: Mapped[AgentSession] = relationship("AgentSession", back_populates="events")


class RepoAnalysis(Base):
    __tablename__ = "repo_analyses"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"))
    analyzed_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    analyzed_branch: Mapped[str | None] = mapped_column(String(255), nullable=True)
    agent_id: Mapped[str] = mapped_column(String(64))
    agent_session_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agent_sessions.id"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), default="pending")
    domains_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    concepts_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    directories_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    flows_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    overview_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ChatMessage(Base):
    """A persistent log of chat panel messages per repo.

    User messages carry `content`. Assistant messages point to an
    `agent_session_id`; their rendered content is reconstructed on demand from
    the associated `agent_events` rows.

    `conversation_id` groups messages into isolated "chats" (like Doubao's
    "新对话"). Nullable only for pre-migration rows; the migration backfills
    every row so freshly inserted messages always carry one.
    """
    __tablename__ = "chat_messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    conversation_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("conversations.id"), index=True, nullable=True
    )
    seq: Mapped[int] = mapped_column(Integer)
    role: Mapped[str] = mapped_column(String(16))  # "user" | "assistant"
    kind: Mapped[str] = mapped_column(String(32), default="chat")  # "chat" | "analysis"
    content: Mapped[str | None] = mapped_column(Text, nullable=True)
    agent_session_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agent_sessions.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class Conversation(Base):
    """A thread of chat messages inside a repo. Users can create new
    conversations to isolate different topics (like Doubao's "新对话"),
    pin the useful ones, or soft-delete.

    `title` starts as null and gets auto-filled with the first user
    question's prefix after the first assistant turn finishes.
    """
    __tablename__ = "conversations"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Reserved for a future async agent-summarization pass; not populated
    # by the current heuristic-only compression path.
    summary_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class FlowFavorite(Base):
    """Per-branch bookmark. Originally scoped to <FLOW> diagrams; now also
    stores whole assistant replies (kind='message', content_md holds the
    markdown body). Table name kept for backwards-compat.
    """
    __tablename__ = "flow_favorites"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    branch: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(16), default="flow", index=True)
    name: Mapped[str] = mapped_column(String(255))
    flow_json: Mapped[Any] = mapped_column(JSON, nullable=True)  # DataFlow when kind='flow'
    content_md: Mapped[str | None] = mapped_column(Text, nullable=True)  # markdown when kind='message'
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


class EntityDetail(Base):
    """Lazy on-demand deep-dive for a single analysis entity (a domain, a
    concept, a directory, a flow, a file, …). Populated when the user clicks
    into a card and asks for more depth; cached so repeated clicks are free.

    `key` is a stable identifier scoped by (repo_id, branch, kind, ref):
      - kind ∈ {"domain", "concept", "directory", "flow", "file"}
      - ref  ∈ e.g. domain.id, concept.name, directory.path, flow.id, file path
    """
    __tablename__ = "entity_details"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    branch: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(32), index=True)
    ref: Mapped[str] = mapped_column(String(512), index=True)
    agent_id: Mapped[str] = mapped_column(String(64))
    agent_session_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agent_sessions.id"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), default="running")  # running|succeeded|failed
    detail_json: Mapped[Any] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


engine = create_engine(DB_URL, echo=False, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def init_db() -> None:
    Base.metadata.create_all(engine)
    _migrate()


def _migrate() -> None:
    """Lightweight schema migrations for columns we've added post-hoc."""
    _add_column_if_missing("repo_analyses", "directories_json", "JSON")
    _add_column_if_missing("repo_analyses", "flows_json", "JSON")
    _add_column_if_missing("repo_analyses", "analyzed_branch", "VARCHAR(255)")
    _add_column_if_missing("repo_analyses", "overview_json", "JSON")
    _add_column_if_missing("chat_messages", "conversation_id", "VARCHAR(32)")
    _add_column_if_missing("flow_favorites", "kind", "VARCHAR(16) DEFAULT 'flow'")
    _add_column_if_missing("flow_favorites", "content_md", "TEXT")
    _backfill_analyzed_branch()
    _backfill_conversations()


def _backfill_conversations() -> None:
    """Create one default "主对话" conversation per repo and assign all
    pre-existing chat_messages rows to it. Idempotent: only fires on rows
    whose conversation_id is still NULL.
    """
    with engine.connect() as conn:
        repo_ids = [
            r[0]
            for r in conn.execute(
                text(
                    "SELECT DISTINCT repo_id FROM chat_messages "
                    "WHERE conversation_id IS NULL"
                )
            )
        ]
        for rid in repo_ids:
            existing = conn.execute(
                text(
                    "SELECT id FROM conversations WHERE repo_id=:rid "
                    "ORDER BY created_at ASC LIMIT 1"
                ),
                {"rid": rid},
            ).first()
            if existing:
                cid = existing[0]
            else:
                cid = uuid.uuid4().hex[:12]
                conn.execute(
                    text(
                        "INSERT INTO conversations "
                        "(id, repo_id, title, pinned, is_active, "
                        " created_at, updated_at) "
                        "VALUES (:id, :rid, :title, 0, 1, :now, :now)"
                    ),
                    {
                        "id": cid,
                        "rid": rid,
                        "title": "主对话",
                        "now": _now(),
                    },
                )
            conn.execute(
                text(
                    "UPDATE chat_messages SET conversation_id=:cid "
                    "WHERE repo_id=:rid AND conversation_id IS NULL"
                ),
                {"cid": cid, "rid": rid},
            )
        conn.commit()


def _backfill_analyzed_branch() -> None:
    """Old analyses were recorded before per-branch tracking existed
    (analyzed_branch IS NULL). Assign them to the owning repo's default
    branch as a best-effort so history still shows up on that branch.
    Users can always re-run analysis on the specific branch to get an
    accurate per-branch record.
    """
    with engine.connect() as conn:
        conn.execute(
            text(
                """
                UPDATE repo_analyses
                   SET analyzed_branch = (
                       SELECT default_branch FROM repos
                        WHERE repos.id = repo_analyses.repo_id
                   )
                 WHERE analyzed_branch IS NULL
                """
            )
        )
        conn.commit()


def _add_column_if_missing(table: str, column: str, sql_type: str) -> None:
    with engine.connect() as conn:
        result = conn.execute(text(f"PRAGMA table_info({table})"))
        existing = {row[1] for row in result}
        if column in existing:
            return
        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}"))
        conn.commit()


def get_db() -> Session:
    """FastAPI dependency."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
