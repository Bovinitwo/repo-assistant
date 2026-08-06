"""Shared types for the agent layer."""
from __future__ import annotations

from typing import Any, Literal, TypedDict


class Event(TypedDict, total=False):
    """Unified event schema across all agents.

    Aligned with Claude Code's stream-json format; other parsers normalize into this.
    """
    type: Literal["text", "tool_use", "tool_result", "diff", "finish", "error"]
    content: str
    tool: str
    input: dict[str, Any]
    output: str
    is_error: bool
    file: str
    patch: str
    status: str
    message: str
