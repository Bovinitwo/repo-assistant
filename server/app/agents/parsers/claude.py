"""Parser for Claude Code `--output-format stream-json` output.

Two modes:
- Coarse-grained: assistant messages arrive whole (one text block per turn).
- Fine-grained: when the CLI is invoked with `--include-partial-messages`,
  `stream_event` events with `text_delta` arrive per token, followed by a
  final `assistant` message with the consolidated text.

We track per-session state so we can skip the final assistant text when we
have already streamed it via deltas (avoids the response appearing twice).
"""
from __future__ import annotations

import json
from typing import Iterator

from app.agents.base import Event


class ClaudeStreamJsonParser:
    def __init__(self) -> None:
        self._seen_delta = False

    def parse(self, line: str) -> Iterator[Event]:
        line = line.strip()
        if not line:
            return
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            # Non-JSON lines are noise (CLI warnings on stderr redirected to
            # stdout). Filter well-known warnings; anything else surface as text.
            if _is_cli_noise(line):
                return
            yield {"type": "text", "content": line}
            return

        msg_type = obj.get("type")

        # Token-level streaming (with --include-partial-messages)
        if msg_type == "stream_event":
            ev = obj.get("event", {}) or {}
            if ev.get("type") == "content_block_delta":
                delta = ev.get("delta", {}) or {}
                if delta.get("type") == "text_delta":
                    text = delta.get("text", "")
                    if text:
                        self._seen_delta = True
                        yield {"type": "text", "content": text}
            return

        if msg_type == "assistant":
            message = obj.get("message", {}) or {}
            for block in message.get("content", []) or []:
                btype = block.get("type")
                if btype == "text":
                    # Skip text blocks in delta mode; we already streamed them.
                    if not self._seen_delta:
                        yield {"type": "text", "content": block.get("text", "")}
                elif btype == "tool_use":
                    yield {
                        "type": "tool_use",
                        "tool": block.get("name", ""),
                        "input": block.get("input", {}) or {},
                    }
        elif msg_type == "user":
            message = obj.get("message", {}) or {}
            for block in message.get("content", []) or []:
                if block.get("type") == "tool_result":
                    content = block.get("content")
                    output = ""
                    if isinstance(content, str):
                        output = content
                    elif isinstance(content, list):
                        output = "\n".join(
                            c.get("text", "") for c in content if isinstance(c, dict)
                        )
                    yield {
                        "type": "tool_result",
                        "tool": block.get("tool_use_id", ""),
                        "output": output,
                        "is_error": bool(block.get("is_error")),
                    }
        elif msg_type == "result":
            subtype = obj.get("subtype", "")
            status = "ok" if subtype == "success" else "error"
            # In delta mode we've already streamed the text via deltas; don't
            # re-emit it as "message" on finish.
            yield {
                "type": "finish",
                "status": status,
                "message": "" if self._seen_delta else (obj.get("result", "") or ""),
            }
        elif msg_type == "system":
            return
        else:
            yield {"type": "text", "content": line}


def new_parser() -> ClaudeStreamJsonParser:
    return ClaudeStreamJsonParser()


_NOISE_PREFIXES = (
    "Warning:",
    "warning:",
    "[warning]",
    "Note:",
    "note:",
)


def _is_cli_noise(line: str) -> bool:
    return any(line.startswith(p) for p in _NOISE_PREFIXES)
