# Compact Repository Update Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move repository updating into a compact control at the right side of the Architecture navigation row and remove the standalone Sync page UI.

**Architecture:** A pure async coordinator checks for remote commits and syncs only when needed. A focused client component renders the relative timestamp, button, and short-lived result state; the detail page only places the control and refreshes repository metadata.

**Tech Stack:** Next.js 14, React 18, TypeScript, Tailwind CSS, Node test runner

---

### Task 1: Check-then-sync coordinator

**Files:**
- Create: `tests/frontend/repo-update.test.ts`
- Create: `web/lib/repo-update.ts`

- [ ] **Step 1: Write failing tests**

Add tests proving that zero remote commits returns `up-to-date` without syncing, while positive remote commits invoke sync exactly once and return its commit/file counts.

- [ ] **Step 2: Verify the tests fail for the missing module**

Run: `node --experimental-strip-types --test tests/frontend/repo-update.test.ts`

Expected: FAIL because `web/lib/repo-update.ts` does not exist.

- [ ] **Step 3: Implement the minimal coordinator**

Create `updateRepository(repoId, dependencies)` with typed `checkUpdates` and `sync` dependencies. Return a discriminated union with `status: "up-to-date" | "updated"`.

- [ ] **Step 4: Verify the focused tests pass**

Run: `node --experimental-strip-types --test tests/frontend/repo-update.test.ts`

Expected: two passing tests and zero failures.

### Task 2: Compact update control and page placement

**Files:**
- Create: `web/components/repo-update-control.tsx`
- Modify: `web/app/repos/[id]/page.tsx`
- Modify: `web/lib/i18n.tsx`

- [ ] **Step 1: Add bilingual compact-control copy**

Add labels for last update, update/update-in-progress, up-to-date, success counts, and failure.

- [ ] **Step 2: Build the compact client component**

Render a responsive inline group with relative update time, an outlined small button, and an accessible status message. Call the coordinator with existing API methods and await `onUpdated` after a sync.

- [ ] **Step 3: Replace the Sync tab and timeline**

Remove `SyncPanel`, sync-history loading/state, the Sync trigger, and Sync content. Put `RepoUpdateControl` to the right of the Architecture `TabsList`, wrapping on small screens.

- [ ] **Step 4: Run focused and full frontend tests**

Run: `node --experimental-strip-types --test tests/frontend/*.test.ts`

Expected: all frontend tests pass.

- [ ] **Step 5: Build the production frontend**

Run: `npm run build` from `web/`.

Expected: Next.js production build exits with code 0.

### Task 3: Final review

**Files:**
- Review all files above.

- [ ] **Step 1: Inspect the scoped diff**

Confirm the page no longer fetches sync history or renders standalone sync UI, and that unrelated dirty-worktree changes are untouched.

- [ ] **Step 2: Re-run verification**

Run the full frontend test command and production build again immediately before reporting completion.

