# Analysis Card PNG Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add privacy-safe, high-resolution PNG export to every scoped analysis module while preserving the existing card UI and current interaction state.

**Architecture:** A browser-only export helper clones a rendered section into an off-screen white shell, removes controls, adds safe metadata, and rasterizes it with `html-to-image`. A shared button owns progress/error UI; existing analysis cards only provide refs and metadata. Pure filename and scaling rules are developed test-first.

**Tech Stack:** Next.js 14, React 18, TypeScript, Tailwind CSS, React Flow, `html-to-image`, Node test runner.

**Worktree note:** `web/components/architecture-panel.tsx` already contains user-owned uncommitted changes. Preserve them and leave implementation changes unstaged rather than creating commits that would capture unrelated work.

---

## File map

- Create `web/lib/export-card.ts`: pure filename/scaling helpers plus the DOM-to-PNG pipeline.
- Create `web/components/export-card-button.tsx`: reusable localized export action and inline error state.
- Create `tests/frontend/export-card.test.ts`: pure helper tests.
- Modify `web/components/architecture-panel.tsx`: refs and export buttons for overview, domains, directories, flows, and concepts.
- Modify `web/components/flow-favorites-card.tsx`: export an individual full-screen pinned item.
- Modify `web/lib/i18n.tsx`: English and Chinese export strings.
- Modify `web/package.json` and `web/package-lock.json`: add `html-to-image`.

### Task 1: Specify filename and pixel-ratio behavior with failing tests

**Files:**
- Create: `tests/frontend/export-card.test.ts`
- Create later: `web/lib/export-card.ts`

- [ ] **Step 1: Write the failing helper tests**

```ts
import assert from "node:assert/strict";
import test from "node:test";

import {
  buildExportFilename,
  calculateExportPixelRatio,
} from "../../web/lib/export-card.ts";

test("builds a privacy-safe stable PNG filename", () => {
  assert.equal(
    buildExportFilename({
      repoName: "Repo Assistant / 本地",
      branch: "feature/export cards",
      sectionSlug: "service domains",
      date: new Date("2026-08-17T12:00:00Z"),
    }),
    "repo-assistant-本地-feature-export-cards-service-domains-2026-08-17.png",
  );
});

test("uses the preferred ratio for a normal card", () => {
  assert.equal(calculateExportPixelRatio(1200, 900), 3);
});

test("reduces the ratio so neither output axis exceeds 8192 pixels", () => {
  const ratio = calculateExportPixelRatio(4000, 3000);
  assert.equal(ratio, 8192 / 4000);
  assert.ok(4000 * ratio <= 8192);
  assert.ok(3000 * ratio <= 8192);
});

test("returns a positive ratio for an element larger than the canvas limit", () => {
  const ratio = calculateExportPixelRatio(10000, 12000);
  assert.ok(ratio > 0);
  assert.ok(12000 * ratio <= 8192);
});
```

- [ ] **Step 2: Run the new test and verify RED**

Run: `node --test tests/frontend/export-card.test.ts`

Expected: FAIL because `web/lib/export-card.ts` does not exist.

### Task 2: Implement the export helper and make helper tests green

**Files:**
- Create: `web/lib/export-card.ts`
- Test: `tests/frontend/export-card.test.ts`

- [ ] **Step 1: Implement pure helpers**

Define:

```ts
export interface ExportFilenameParts {
  repoName: string;
  branch: string;
  sectionSlug: string;
  date?: Date;
}

export function calculateExportPixelRatio(
  width: number,
  height: number,
  preferredRatio = 3,
  maxDimension = 8192,
): number;

export function buildExportFilename(parts: ExportFilenameParts): string;
```

Normalize filename segments to lower case, preserve Unicode letters/numbers, convert path separators and whitespace to `-`, collapse repeated hyphens, and fall back to `export` for an empty segment.

- [ ] **Step 2: Implement `exportNodeAsPng`**

Define metadata:

```ts
export interface ExportCardMetadata extends ExportFilenameParts {
  sectionTitle: string;
  generatedByLabel: string;
}
```

The function must wait for fonts, deep-clone the target, remove `[data-export-ignore]`, render an off-screen shell, dynamically import `html-to-image`, call `toPng` with a white background and computed ratio, trigger a download, and clean up the shell and anchor in `finally`.

- [ ] **Step 3: Run helper tests and verify GREEN**

Run: `node --test tests/frontend/export-card.test.ts`

Expected: 4 tests pass, 0 fail.

- [ ] **Step 4: Run existing frontend tests**

Run: `node --test tests/frontend/*.test.ts`

Expected: all existing and new tests pass.

### Task 3: Add dependency, localized strings, and shared button

**Files:**
- Modify: `web/package.json`
- Modify: `web/package-lock.json`
- Modify: `web/lib/i18n.tsx`
- Create: `web/components/export-card-button.tsx`

- [ ] **Step 1: Install the DOM export dependency**

Run from `web`: `npm install html-to-image`

Expected: `html-to-image` appears in dependencies and the lockfile is updated.

- [ ] **Step 2: Add locale keys**

Add English and Chinese values for:

```ts
"export.png": "Export PNG" / "导出 PNG"
"export.exporting": "Exporting…" / "导出中…"
"export.failed": "Export failed" / "导出失败"
"export.generated_by": "Generated by Repo Assistant" / "由 Repo Assistant 生成"
```

- [ ] **Step 3: Create `ExportCardButton`**

The component accepts:

```ts
interface ExportCardButtonProps {
  targetRef: React.RefObject<HTMLElement>;
  repoName: string;
  branch: string;
  sectionTitle: string;
  sectionSlug: string;
}
```

Render a compact outline-style button with `Download`/`Loader2`, set `data-export-ignore`, disable while exporting, call `exportNodeAsPng`, and show a localized inline error without throwing into the page.

### Task 4: Wire export into every architecture module

**Files:**
- Modify: `web/components/architecture-panel.tsx`

- [ ] **Step 1: Add section refs**

Create refs for overview, domains, directories, flows, and concepts. Wrap each existing `Card` in a plain ref-bearing `<div>` so the shared `Card` primitive does not need to change.

- [ ] **Step 2: Extend section actions**

Extend `SectionActions` with an `exportButton` slot and render it beside AI edit and regenerate actions. Every interactive action container receives `data-export-ignore`.

- [ ] **Step 3: Add export metadata for all five sections**

Use the current localized section labels, `repo.name`, and `branchKey`. Slugs are `overview`, `service-domains`, `directories`, `data-flows`, and `key-concepts`.

- [ ] **Step 4: Exclude non-card controls**

Mark the service-domain detail `<details>`, React Flow control containers, and graph full-screen buttons with `data-export-ignore`. Keep graph legends and selected detail content.

### Task 5: Export individual pinned flows and replies

**Files:**
- Modify: `web/components/flow-favorites-card.tsx`

- [ ] **Step 1: Pass repository metadata to the full-screen viewer**

Pass `repoName` and `branch` from `ArchitecturePanel` through `FlowFavoritesCard` to `FullscreenViewer`. Keep existing refresh behavior unchanged.

- [ ] **Step 2: Add a capture ref and export action**

Attach a ref to the full-screen white content container. Add `ExportCardButton` in its header using the favorite name and a slug based on `pinned-flow` or `pinned-reply`. Mark close controls as ignored.

- [ ] **Step 3: Preserve full content in the export**

For pinned replies, temporarily clone the complete scroll content rather than only the visible viewport. For pinned flows, preserve the rendered flow and legend.

### Task 6: Verify behavior and requirement coverage

**Files:**
- Verify all modified files.

- [ ] **Step 1: Run the full frontend unit suite**

Run: `node --test tests/frontend/*.test.ts`

Expected: all tests pass with zero failures.

- [ ] **Step 2: Run the production build**

Run from `web`: `npm run build`

Expected: Next.js build exits 0 with no TypeScript errors.

- [ ] **Step 3: Inspect the diff**

Run: `git diff --check`

Expected: no whitespace errors.

Run: `git diff -- web tests/frontend`

Confirm the existing default-agent selection change in `architecture-panel.tsx` remains intact and no unrelated user changes were overwritten.

- [ ] **Step 4: Browser verification**

Start the existing app and verify PNG download for overview, service domains, directories, a selected data flow, a selected concept, a pinned flow, and a pinned reply. Inspect dimensions, sharpness, metadata privacy, controls exclusion, Chinese text, and unchanged live UI after export.

