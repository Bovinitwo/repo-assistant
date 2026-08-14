"""Heuristic history compression.

The chat prompt today includes the ENTIRE conversation history verbatim.
After ~10 turns the prompt becomes bloated (token cost + latency grow
linearly with turn count). This module folds early turns into a compact
"summary" block while keeping the last K pairs full-fidelity — the agent
still sees exactly what was said recently, plus a bulleted recap of older
Q&A.

Purely heuristic: NO agent call. We just truncate. Quality is best-effort
but it's zero-cost and immediately available. A future improvement can
run an async agent summarization pass and stash the result on
Conversation.summary_text.
"""
from __future__ import annotations

import re
from typing import Iterable


# Keep the last N (user, assistant) pairs at full fidelity. Everything
# earlier gets folded into the heuristic summary.
KEEP_LAST_K_PAIRS = 8

# Tags we render as rich blocks in the UI — their JSON payloads bloat the
# summary line with no benefit, so strip them from the assistant's text
# before extracting a preview.
_STRUCTURED_TAG_RE = re.compile(
    r"<(ANALYSIS|FLOW|TIMELINE|COMPARE|MENTAL_MODEL)>[\s\S]*?</\1>",
    re.MULTILINE,
)


def _tail_paragraph(assistant_text: str, max_chars: int = 150) -> str:
    """Return a short preview of the assistant's answer — its final
    paragraph, structured-tag blocks removed, truncated to `max_chars`."""
    cleaned = _STRUCTURED_TAG_RE.sub("", assistant_text or "").strip()
    if not cleaned:
        return "(仅结构化块)"
    paragraphs = [p.strip() for p in cleaned.split("\n\n") if p.strip()]
    tail = paragraphs[-1] if paragraphs else cleaned
    # Collapse whitespace so multi-line paragraphs stay on one line in
    # the summary bullet.
    tail = re.sub(r"\s+", " ", tail).strip()
    if len(tail) > max_chars:
        tail = tail[: max_chars - 1] + "…"
    return tail


def _short_question(user_text: str, max_chars: int = 80) -> str:
    q = re.sub(r"\s+", " ", (user_text or "")).strip()
    if len(q) > max_chars:
        q = q[: max_chars - 1] + "…"
    return q


def compress_history(
    history: list[dict],
) -> tuple[str | None, list[dict]]:
    """Split `history` into an early-turns summary + recent-turns full text.

    Input contract: `history` is the pre-existing shape used by the chat
    prompt — a flat list of {role: "user"|"assistant", content: str}
    dicts, in conversation order, typically alternating user/assistant.

    Output:
      - `early_summary`: None when history is short enough to send whole;
        otherwise a markdown-friendly bullet list summarizing the older
        pairs (one bullet per Q&A).
      - `recent_history`: the tail suffix that should be inlined verbatim
        into the prompt — at most 2 * KEEP_LAST_K_PAIRS entries.

    Non-alternating turns / orphaned messages are handled defensively:
    each user is paired with the next assistant if any; unmatched
    trailing entries are just kept in the recent slice.
    """
    if not history:
        return None, []

    pairs: list[tuple[dict, dict | None]] = []
    i = 0
    while i < len(history):
        cur = history[i]
        if cur.get("role") == "user":
            nxt = history[i + 1] if i + 1 < len(history) else None
            if nxt and nxt.get("role") == "assistant":
                pairs.append((cur, nxt))
                i += 2
                continue
            pairs.append((cur, None))
            i += 1
        else:
            # Stray assistant turn (rare — analysis piping without a
            # matching user row could produce this). Fold it as an
            # unpaired entry so we don't drop it.
            pairs.append(({"role": "user", "content": ""}, cur))
            i += 1

    if len(pairs) <= KEEP_LAST_K_PAIRS:
        return None, history

    early_pairs = pairs[:-KEEP_LAST_K_PAIRS]
    recent_pairs = pairs[-KEEP_LAST_K_PAIRS:]

    bullets: list[str] = []
    for u, a in early_pairs:
        q = _short_question(u.get("content", ""))
        a_text = (a or {}).get("content", "") if a else ""
        preview = _tail_paragraph(a_text)
        bullets.append(f"- **Q**: {q}\n  **A**: {preview}")
    early_summary = "\n".join(bullets)

    recent_flat: list[dict] = []
    for u, a in recent_pairs:
        recent_flat.append(u)
        if a is not None:
            recent_flat.append(a)

    return early_summary, recent_flat
