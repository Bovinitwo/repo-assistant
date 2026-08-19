# Default Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist one global default agent and remove redundant agent selection from repository pages.

**Architecture:** Persist `default_agent_id` in the existing YAML configuration and expose it through `AgentInfo.is_default`. Repository components derive their agent id from that response, while only the settings page can update it.

**Tech Stack:** FastAPI, PyYAML, React, Next.js, TypeScript, Python unittest

---

### Task 1: Default-agent configuration

**Files:**
- Modify: `server/app/agents/config.py`
- Create: `server/tests/agents/test_config.py`

- [ ] Write failing tests for persisted selection, missing-id rejection, and first-agent fallback.
- [ ] Run the focused tests and confirm failure for missing default-agent functions.
- [ ] Implement read/write helpers while preserving `default_agent_id` during command edits.
- [ ] Re-run the focused tests.

### Task 2: Default-agent API

**Files:**
- Modify: `server/app/api/agents.py`
- Modify: `web/lib/api.ts`

- [ ] Add `is_default` to each `AgentInfo` response.
- [ ] Add `PUT /api/agents/default` with an `agent_id` body.
- [ ] Add matching TypeScript types and client method.

### Task 3: Settings-page selection

**Files:**
- Modify: `web/app/agents/page.tsx`

- [ ] Render current-default state and a set-default action on each card.
- [ ] Persist selection through the API and refresh cards.
- [ ] Surface update failures without losing command edits.

### Task 4: Repository consumers

**Files:**
- Modify: `web/components/chat-panel.tsx`
- Modify: `web/components/architecture-panel.tsx`
- Modify: `web/components/agent-panel.tsx`

- [ ] Select `is_default`, falling back to the first returned agent.
- [ ] Remove repo-page agent switcher controls.
- [ ] Preserve historical agent provenance labels.

### Task 5: Verification

**Files:**
- No additional files.

- [ ] Run all Python tests and compilation checks.
- [ ] Run the production frontend build.
- [ ] Run `git diff --check` and review the final diff.
