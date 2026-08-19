# Codex Analysis Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent echoed prompt examples from being persisted as Codex architecture results.

**Architecture:** Extract all tagged JSON blocks in reverse order and accept the newest block with useful content for the requested sections. Keep the parser and persistence schema unchanged, and enforce the behavior with focused unit tests.

**Tech Stack:** Python 3.12, pytest, JSON, regular expressions

---

### Task 1: Add extraction regression tests

**Files:**
- Create: `server/tests/analyzer/test_service.py`

- [ ] Write a test where placeholder JSON precedes real JSON and assert the real object is selected.
- [ ] Write tests that reject placeholder-only output and preserve valid single-block and partial-section behavior.
- [ ] Run `uv run --project server pytest server/tests/analyzer/test_service.py -v` and confirm the new regression test fails for the expected first-match behavior.

### Task 2: Select and validate the newest useful result

**Files:**
- Modify: `server/app/analyzer/service.py`
- Modify: `server/tests/analyzer/test_service.py`

- [ ] Change `_extract_analysis_json` to iterate tagged blocks newest-first.
- [ ] Add section-aware useful-content validation and pass requested sections from `_finalize`.
- [ ] Run the focused test file and confirm all cases pass.

### Task 3: Verify the patch and historical recovery

**Files:**
- No production files added.

- [ ] Run the complete server test suite.
- [ ] Run Ruff against the modified Python files.
- [ ] Rebuild the latest Codex session text from `data/app.db`, call the fixed extractor, and verify it returns real values rather than `"..."`.
- [ ] Review `git diff --check` and the final diff.
