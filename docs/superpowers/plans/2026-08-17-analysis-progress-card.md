# Analysis Progress Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hide raw architecture-analysis streams behind the approved five-stage timeline card.

**Architecture:** Extend analysis message state with progress metadata, derive stages from stream activity without rendering raw segments, and route analysis messages to a dedicated card. Preserve ordinary chat rendering and backend event storage.

**Tech Stack:** React, TypeScript, SSE, Next.js

---

- [ ] Add pure progress-derivation helpers and focused tests.
- [ ] Track elapsed time, stage, completion, and finalization on analysis messages.
- [ ] Render the approved vertical timeline card for live and historical analyses.
- [ ] Keep raw text/tool rendering unchanged for normal chat messages.
- [ ] Verify TypeScript, production build, and a live analysis stream.
