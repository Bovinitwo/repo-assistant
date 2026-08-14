"""Apply small-grained edit ops to an analysis section's JSON payload.

Users can ask the chat agent to propose edits to any of the 5 analysis
sections. The agent emits an `<EDIT>{...}</EDIT>` block describing a
list of ops (add / remove / update). This module owns the pure-function
that takes the current section JSON + those ops and produces the new
section JSON — the API layer then persists that as a new RepoAnalysis
row (matching the same pattern as partial regeneration).

Sections & their shapes (see `analyzer/prompts.py`):

- overview     — flat object: {pitch, core_narrative, mental_model, ...}
- domains      — {"domains": [...], "edges": [...]}      (TWO lists)
- concepts     — {"concepts": [...]}
- directories  — {"directories": [...]}
- flows        — {"flows": [...]}

Op schema (see `chat/prompts.py::<EDIT>`):

- Array item ops (need `list` name):
    {"op": "add",    "list": "concepts", "item": {...}}
    {"op": "remove", "list": "concepts", "match": {"name": "TaskSpec"}}
    {"op": "update", "list": "concepts", "match": {...}, "fields": {...}}
- Flat-field ops (only for overview):
    {"op": "update", "fields": {"pitch": "…"}}

MVP only supports top-level list mutations. Nested edits (e.g. add a node
inside flows[0].nodes) require the agent to `update` the whole flow.
"""
from __future__ import annotations

import copy
from typing import Any


SECTION_LISTS: dict[str, list[str]] = {
    # section name → list of top-level list keys inside its JSON
    "overview": [],  # flat object, no lists
    "domains": ["domains", "edges"],
    "concepts": ["concepts"],
    "directories": ["directories"],
    "flows": ["flows"],
}


class PatchError(ValueError):
    """Raised when an op cannot be applied (unknown list, match not found,
    missing required field). Surfaces as HTTP 400 in the API layer."""


def _match(item: dict, match: dict) -> bool:
    return all(item.get(k) == v for k, v in match.items())


def _empty_for(section: str) -> dict:
    """Baseline shape when there's no current data yet (fresh repo)."""
    if section == "overview":
        return {}
    return {k: [] for k in SECTION_LISTS[section]}


def apply_ops(
    current: dict | None,
    section: str,
    ops: list[dict],
) -> dict:
    """Apply patch ops to a section's JSON, returning the new JSON.

    - `current` may be None (first-ever content for the section)
    - Ops are applied in order; the first failure raises PatchError
    - The input dict is NEVER mutated (deep-copied)
    """
    if section not in SECTION_LISTS:
        raise PatchError(f"unknown section: {section}")

    working = copy.deepcopy(current) if current else _empty_for(section)

    for i, op in enumerate(ops):
        op_name = op.get("op")
        list_name = op.get("list")

        if op_name == "update" and not list_name:
            # Flat-field update (overview only)
            if section != "overview":
                raise PatchError(
                    f"op #{i}: update without `list` is only valid for "
                    f"overview section (got section={section!r})"
                )
            fields = op.get("fields") or {}
            if not isinstance(fields, dict):
                raise PatchError(f"op #{i}: `fields` must be an object")
            working.update(fields)
            continue

        # Array-item ops need a valid list name
        if list_name not in SECTION_LISTS[section]:
            raise PatchError(
                f"op #{i}: unknown list {list_name!r} for section {section!r} "
                f"(valid: {SECTION_LISTS[section]})"
            )

        # Ensure the list exists on the working dict
        arr = working.setdefault(list_name, [])
        if not isinstance(arr, list):
            raise PatchError(
                f"op #{i}: {list_name!r} is not a list on current section JSON"
            )

        if op_name == "add":
            item = op.get("item")
            if not isinstance(item, dict):
                raise PatchError(f"op #{i}: `item` must be an object")
            arr.append(item)

        elif op_name == "remove":
            match = op.get("match")
            if not isinstance(match, dict) or not match:
                raise PatchError(f"op #{i}: `match` must be a non-empty object")
            idx = next(
                (j for j, it in enumerate(arr) if isinstance(it, dict) and _match(it, match)),
                None,
            )
            if idx is None:
                raise PatchError(
                    f"op #{i}: no item in {list_name!r} matches {match}"
                )
            arr.pop(idx)

        elif op_name == "update":
            match = op.get("match")
            fields = op.get("fields")
            if not isinstance(match, dict) or not match:
                raise PatchError(f"op #{i}: `match` must be a non-empty object")
            if not isinstance(fields, dict) or not fields:
                raise PatchError(f"op #{i}: `fields` must be a non-empty object")
            hit = next(
                (it for it in arr if isinstance(it, dict) and _match(it, match)),
                None,
            )
            if hit is None:
                raise PatchError(
                    f"op #{i}: no item in {list_name!r} matches {match}"
                )
            hit.update(fields)

        else:
            raise PatchError(f"op #{i}: unknown op {op_name!r}")

    return working
