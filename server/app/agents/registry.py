"""Parser registry.

Each parser is created via a factory (`new_parser`) so we get a fresh
instance per agent session — parsers can safely keep per-session state
(e.g. Claude's delta-vs-final-text dedup).
"""
from __future__ import annotations

from typing import Callable, Iterator, Protocol

from app.agents.base import Event
from app.agents.parsers import claude, codex, opencode


class Parser(Protocol):
    def parse(self, line: str) -> Iterator[Event]: ...


ParserFactory = Callable[[], Parser]

_REGISTRY: dict[str, ParserFactory] = {
    "claude_stream_json": claude.new_parser,
    "codex_text": codex.new_parser,
    "opencode_text": opencode.new_parser,
}


def get_parser_factory(name: str) -> ParserFactory:
    if name not in _REGISTRY:
        raise KeyError(f"unknown parser: {name}")
    return _REGISTRY[name]


def new_parser(name: str) -> Parser:
    """Convenience: build a fresh parser instance."""
    return get_parser_factory(name)()


# Back-compat shim: some callers may still expect a `parse(line)` callable.
def get_parser(name: str) -> Callable[[str], Iterator[Event]]:
    return new_parser(name).parse
