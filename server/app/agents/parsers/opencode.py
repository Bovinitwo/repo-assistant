"""Parser for `opencode run` output. Plain-text passthrough."""
from __future__ import annotations

from typing import Iterator

from app.agents.base import Event


class OpenCodeTextParser:
    def parse(self, line: str) -> Iterator[Event]:
        line = line.rstrip("\n")
        if not line.strip():
            return
        yield {"type": "text", "content": line}


def new_parser() -> OpenCodeTextParser:
    return OpenCodeTextParser()
