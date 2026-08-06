"""SQLAlchemy models and database bootstrap."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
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
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ChatMessage(Base):
    """A persistent log of chat panel messages per repo.

    User messages carry `content`. Assistant messages point to an
    `agent_session_id`; their rendered content is reconstructed on demand from
    the associated `agent_events` rows.
    """
    __tablename__ = "chat_messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    seq: Mapped[int] = mapped_column(Integer)
    role: Mapped[str] = mapped_column(String(16))  # "user" | "assistant"
    kind: Mapped[str] = mapped_column(String(32), default="chat")  # "chat" | "analysis"
    content: Mapped[str | None] = mapped_column(Text, nullable=True)
    agent_session_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agent_sessions.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)


class FlowFavorite(Base):
    """Per-branch bookmark of a data flow diagram (usually saved from a chat
    reply's <FLOW> block). Enables users to re-visit interesting flows
    without re-asking the agent.
    """
    __tablename__ = "flow_favorites"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uid)
    repo_id: Mapped[str] = mapped_column(String(32), ForeignKey("repos.id"), index=True)
    branch: Mapped[str] = mapped_column(String(255), index=True)
    name: Mapped[str] = mapped_column(String(255))
    flow_json: Mapped[Any] = mapped_column(JSON)  # full DataFlow object
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now)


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
    _backfill_analyzed_branch()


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
