# Analysis Cards ZIP Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export the five standard analysis cards and a deterministic architecture key-ideas card as six high-resolution PNG files in one ZIP.

**Architecture:** Refactor the existing browser exporter so both single-card downloads and bulk ZIP generation consume the same PNG-blob renderer. Derive architecture insights with a pure function over `DomainNode[]` and `DomainEdge[]`, render the result as a normal card, and let `ArchitecturePanel` coordinate six refs, ordered progress, and one archive download.

**Tech Stack:** Next.js 14, React 18, TypeScript, html-to-image, JSZip, Node test runner

---

### Task 1: Derive architecture insights

**Files:**
- Create: `web/lib/architecture-insights.ts`
- Create: `tests/frontend/architecture-insights.test.ts`

- [ ] **Step 1: Write failing derivation tests**

Cover layer/domain/edge counts, central-domain ranking by in-degree plus out-degree, omission of absent impact and entry-point data, deterministic tie breaking by source order, and a fully empty input.

```ts
const result = deriveArchitectureInsights(domains, edges);
assert.deepEqual(result.shape, { domainCount: 3, layerCount: 2, edgeCount: 2 });
assert.deepEqual(result.centers.map((item) => item.id), ["api", "core"]);
assert.deepEqual(result.entryPoints, [{ domain: "API", path: "src/api.ts" }]);
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/frontend/architecture-insights.test.ts`

Expected: module-not-found failure for `web/lib/architecture-insights.ts`.

- [ ] **Step 3: Implement the pure model**

Define focused exported types and derive only evidence-backed content:

```ts
export interface ArchitectureInsights {
  shape: { domainCount: number; layerCount: number; edgeCount: number; layers: string[] };
  boundaries: { id: string; name: string; purpose: string; layer: string }[];
  centers: { id: string; name: string; connections: number; impact?: string }[];
  entryPoints: { domain: string; path: string }[];
}

export function deriveArchitectureInsights(
  domains: DomainNode[],
  edges: DomainEdge[],
): ArchitectureInsights;
```

Central domains are sorted by connection count descending and original domain order ascending, capped at three. Boundaries are capped at five and entry points at four.

- [ ] **Step 4: Run the test and verify GREEN**

Run: `node --test tests/frontend/architecture-insights.test.ts`

Expected: all architecture-insight tests pass.

### Task 2: Render the architecture key-ideas card

**Files:**
- Create: `web/components/architecture-insights-card.tsx`
- Modify: `web/lib/i18n.tsx`
- Modify: `web/components/architecture-panel.tsx`

- [ ] **Step 1: Add localized labels**

Add English and Chinese strings for the section title, system shape, boundary strategy, dependency centers, change impact, reading entry points, and empty values.

- [ ] **Step 2: Build a presentation-only card**

`ArchitectureInsightsCard` accepts `insights` and `locale`. It renders the system-shape summary, up to five boundary rows, up to three dependency-center rows with optional removal impact, and up to four entry points. It must not calculate graph metrics internally.

- [ ] **Step 3: Add the card after Service Domains**

In `ArchitecturePanel`, derive insights with `useMemo`, create `insightsExportRef`, wrap the new `Card`, and attach the existing `ExportCardButton` with slug `architecture-key-ideas`.

- [ ] **Step 4: Type-check the card integration**

Run: `cd web && npx tsc --noEmit`

Expected: exit code 0.

### Task 3: Produce reusable PNG blobs and ZIP names

**Files:**
- Modify: `web/lib/export-card.ts`
- Create: `web/lib/export-analysis-zip.ts`
- Modify: `tests/frontend/export-card.test.ts`
- Create: `tests/frontend/export-analysis-zip.test.ts`
- Modify: `web/package.json`
- Modify: `web/package-lock.json`

- [ ] **Step 1: Write failing helper tests**

Test privacy-safe ZIP naming and fixed ordered entry names:

```ts
assert.equal(
  buildAnalysisZipFilename({ repoName: "Repo / 本地", branch: "feature/zip", date }),
  "repo-本地-feature-zip-analysis-cards-2026-08-18.zip",
);
assert.deepEqual(ANALYSIS_ZIP_ENTRIES.map((entry) => entry.filename), [
  "01-overview.png",
  "02-service-domains.png",
  "03-architecture-key-ideas.png",
  "04-directories.png",
  "05-data-flows.png",
  "06-key-concepts.png",
]);
```

- [ ] **Step 2: Run the tests and verify RED**

Run: `node --test tests/frontend/export-analysis-zip.test.ts`

Expected: module-not-found failure.

- [ ] **Step 3: Refactor single-card rendering**

Extract `renderNodeToPngBlob(target, metadata): Promise<Blob>` from `exportNodeAsPng`. The renderer owns the temporary shell, metadata, high-resolution ratio, and cleanup; `exportNodeAsPng` only downloads the returned blob.

- [ ] **Step 4: Install ZIP support and implement ordered archive generation**

Run: `cd web && npm install jszip`

Implement:

```ts
export interface AnalysisExportTarget {
  key: AnalysisZipEntryKey;
  node: HTMLElement;
  metadata: ExportCardMetadata;
}

export async function exportAnalysisZip(
  targets: AnalysisExportTarget[],
  context: { repoName: string; branch: string },
  onProgress?: (completed: number, total: number) => void,
): Promise<void>;
```

Validate all six keys before rendering. Render sequentially to limit peak memory, add each blob to JSZip under the fixed entry name, call progress after each PNG, generate one ZIP blob, download it, and clean up the archive Object URL.

- [ ] **Step 5: Run helper and regression tests**

Run: `node --test tests/frontend/*.test.ts`

Expected: all frontend tests pass.

### Task 4: Add the bulk-export action

**Files:**
- Create: `web/components/export-analysis-zip-button.tsx`
- Modify: `web/components/architecture-panel.tsx`
- Modify: `web/lib/i18n.tsx`

- [ ] **Step 1: Add localized bulk states**

Add `Export all`, `Generating {completed}/{total}…`, `Complete the analysis before exporting`, and `ZIP export failed` in both locales.

- [ ] **Step 2: Build the coordinator button**

The button accepts six refs plus repo/branch/section metadata. It is disabled unless every ref is mounted, prevents duplicate runs, reports `completed/6`, calls `exportAnalysisZip`, and renders a localized inline error on failure.

- [ ] **Step 3: Place it in the analysis header**

Add the bulk action beside the existing analysis controls. The card-local PNG buttons remain available.

- [ ] **Step 4: Type-check and test**

Run: `cd web && npx tsc --noEmit`

Run: `node --test tests/frontend/*.test.ts`

Expected: both commands exit 0.

### Task 5: Verify the real archive

**Files:**
- Modify only if verification exposes a defect.

- [ ] **Step 1: Run the production build**

Run: `cd web && npm run build`

Expected: optimized Next.js build succeeds.

- [ ] **Step 2: Run the app and export from a complete repository analysis**

Use the local backend and frontend. Click `Export all` once and wait for the progress label to return to idle.

- [ ] **Step 3: Inspect the ZIP**

Use `unzip -l` to prove there are exactly six PNG entries with the specified names and order. Extract to a temporary directory and use `sips` to verify every file is PNG and every axis is at most 8192 pixels.

- [ ] **Step 4: Visually inspect representative output**

Inspect `01-overview.png`, `03-architecture-key-ideas.png`, and `05-data-flows.png`. Confirm readable Chinese text, repository/branch metadata, no local absolute paths, no export controls, complete React Flow nodes and edges, and a useful architecture interpretation.

- [ ] **Step 5: Final regression**

Run: `node --test tests/frontend/*.test.ts`

Run: `cd web && npx tsc --noEmit`

Run: `git diff --check`

Expected: all pass with no whitespace errors.
