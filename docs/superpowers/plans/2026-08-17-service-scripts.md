# Service Lifecycle Scripts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add safe background lifecycle commands for the local development stack.

**Architecture:** Store launcher PIDs and logs under `.run`; keep process creation in start, validated recursive termination in stop, and compose both in restart.

**Tech Stack:** Bash, uv/Uvicorn, npm/Next.js

---

- [ ] Add executable root-level start, stop, and restart scripts.
- [ ] Ignore `.run/` and document usage in both READMEs.
- [ ] Validate shell syntax, live startup, HTTP health, restart, and shutdown.
