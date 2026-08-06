"""Parser for `codex exec` output.

Codex CLI outputs plain-text-with-headers. We treat each non-empty line as text,
and let the UI render it. Tool-call detection is best-effort.
"""
from __future__ import annotations

import re
from typing import Iterator

from app.agents.base import Event

_TOOL_LINE = re.compile(r"^\[tool\s+(\S+)\]\s*(.*)$", re.IGNORECASE)


class CodexTextParser:
    def parse(self, line: str) -> Iterator[Event]:
        line = line.rstrip("\n")
        if not line.strip():
            return

        m = _TOOL_LINE.match(line)
        if m:
            yield {"type": "tool_use", "tool": m.group(1), "input": {"raw": m.group(2)}}
            return

        yield {"type": "text", "content": line}


def new_parser() -> CodexTextParser:
    return CodexTextParser()
