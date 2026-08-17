# Story Share Deck and Research Appendix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export a nine-image, 3:4 story carousel plus the six existing high-resolution research cards in one ZIP.

**Architecture:** Derive a deterministic nine-page editorial view model from the existing `RepoAnalysis`, render it through fixed-size off-screen React cards, and extend the browser ZIP pipeline to process typed `share/` and `detail/` targets sequentially. Existing interactive analysis components and individual detail-card exports remain unchanged.

**Tech Stack:** Next.js 14, React 18, TypeScript, Tailwind CSS, html-to-image, JSZip, Node test runner

---

## File structure

- Create `web/lib/share-deck.ts`: pure content selection, text budgets, and nine-card model.
- Create `tests/frontend/share-deck.test.ts`: derivation, layer coverage, long-flow condensation, sparse fallbacks, and size constants.
- Create `web/components/share-cards/share-card-frame.tsx`: fixed 1242 × 1660 editorial canvas.
- Create `web/components/share-cards/share-card-deck.tsx`: nine presentation templates and card switch.
- Create `web/components/share-cards/share-card-export-targets.tsx`: off-screen card mounting and ref registration.
- Modify `web/lib/export-card.ts`: native fixed-canvas PNG renderer.
- Modify `web/lib/export-analysis-zip.ts`: 15 typed archive entries under `share/` and `detail/`.
- Modify `tests/frontend/export-analysis-zip.test.ts`: archive order, validation, renderer selection, and 15-step progress.
- Modify `web/components/export-analysis-zip-button.tsx`: resolve both target kinds and show 15-image progress.
- Modify `web/components/architecture-panel.tsx`: derive the deck, mount targets, and coordinate export.
- Modify `web/lib/i18n.tsx`: publishing-package action and status labels.

### Task 1: Build the pure share-deck model

**Files:**
- Create: `web/lib/share-deck.ts`
- Create: `tests/frontend/share-deck.test.ts`

- [ ] **Step 1: Write failing model tests**

Create fixtures with three layers, graph-degree ties, a ten-node flow, overview text, directories, and concepts. Assert the exact nine keys, public metadata, representative layer coverage, a seven-step flow with `omittedCount === 3`, at most three reading stops/findings, and no fabricated values for sparse optional fields.

```ts
assert.deepEqual(model.cards.map((card) => card.key), [
  "cover", "problem", "system", "key-idea", "boundaries",
  "flow", "reading", "findings", "summary",
]);
assert.equal(model.cards.find((card) => card.key === "flow")?.steps.length, 7);
assert.equal(model.cards.find((card) => card.key === "flow")?.omittedCount, 3);
assert.deepEqual(
  model.cards.find((card) => card.key === "system")?.layers.map((layer) => layer.name),
  ["接入层", "业务层", "基础设施"],
);
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/frontend/share-deck.test.ts`

Expected: module-not-found failure for `web/lib/share-deck.ts`.

- [ ] **Step 3: Implement the typed view model and selectors**

Export the fixed canvas constants, card keys, union model, and builder:

```ts
export const SHARE_CARD_WIDTH = 1242;
export const SHARE_CARD_HEIGHT = 1660;

export type ShareCardKey =
  | "cover" | "problem" | "system" | "key-idea" | "boundaries"
  | "flow" | "reading" | "findings" | "summary";

export interface ShareDeckModel {
  repoName: string;
  locale: "en" | "zh";
  cards: ShareCardModel[];
}

export function buildShareDeckModel(input: {
  repoName: string;
  locale: "en" | "zh";
  analysis: RepoAnalysis;
}): ShareDeckModel;
```

Calculate graph degree once. Choose one highest-degree domain per layer, then fill up to seven by degree descending and source order ascending. For flows longer than seven nodes, keep the first two and last two, add decision/storage nodes in source order, then fill remaining slots from interior nodes; sort selected nodes back to source order and expose the omitted count. Clamp CJK and Latin text with an ellipsis and reuse only supplied analysis fields.

- [ ] **Step 4: Run the model tests and verify GREEN**

Run: `node --test tests/frontend/share-deck.test.ts`

Expected: all share-deck tests pass.

- [ ] **Step 5: Commit the isolated model files**

```bash
git add web/lib/share-deck.ts tests/frontend/share-deck.test.ts
git commit -m "feat: derive story share deck"
```

### Task 2: Render the nine editorial cards

**Files:**
- Create: `web/components/share-cards/share-card-frame.tsx`
- Create: `web/components/share-cards/share-card-deck.tsx`
- Create: `web/components/share-cards/share-card-export-targets.tsx`

- [ ] **Step 1: Implement the fixed canvas frame**

The frame must render an opaque 1242 × 1660 root, 80-pixel safe area, repository name, `page/09`, and signature. It accepts an accent and children but no analysis data:

```tsx
export function ShareCardFrame({ repoName, page, accent, children }: {
  repoName: string;
  page: number;
  accent: "indigo" | "cyan" | "amber";
  children: ReactNode;
}) {
  return (
    <article
      data-share-card
      style={{ width: SHARE_CARD_WIDTH, height: SHARE_CARD_HEIGHT }}
      className="relative overflow-hidden bg-[#f7f4ed] p-20 text-[#101828]"
    >
      {children}
      <footer className="absolute inset-x-20 bottom-16 flex items-center justify-between text-[28px]">
        <span>{repoName}</span><span>{String(page).padStart(2, "0")}/09 · Repo Assistant</span>
      </footer>
    </article>
  );
}
```

- [ ] **Step 2: Implement the nine presentation variants**

`ShareCard` switches on `card.key` and renders only fields already selected by `buildShareDeckModel`. Use minimum 28-pixel supporting type, 56–88-pixel headlines, no scrolling, a maximum of three support rows, three layer bands on the system card, a vertical numbered path on the flow card, and amber callouts only on findings/impact.

```tsx
export function ShareCard({ model, card, page }: {
  model: ShareDeckModel;
  card: ShareCardModel;
  page: number;
}) {
  switch (card.key) {
    case "cover": return <CoverCard model={model} card={card} page={page} />;
    case "problem": return <ProblemCard model={model} card={card} page={page} />;
    case "system": return <SystemCard model={model} card={card} page={page} />;
    case "key-idea": return <KeyIdeaCard model={model} card={card} page={page} />;
    case "boundaries": return <BoundariesCard model={model} card={card} page={page} />;
    case "flow": return <FlowCard model={model} card={card} page={page} />;
    case "reading": return <ReadingCard model={model} card={card} page={page} />;
    case "findings": return <FindingsCard model={model} card={card} page={page} />;
    case "summary": return <SummaryCard model={model} card={card} page={page} />;
  }
}
```

- [ ] **Step 3: Mount export targets off-screen**

Render all nine cards in a fixed container translated beyond the viewport. Register and unregister each exact card node by key through a callback; do not use `display:none`, `visibility:hidden`, or responsive scaling.

```tsx
export function ShareCardExportTargets({ model, register }: {
  model: ShareDeckModel;
  register: (key: ShareCardKey, node: HTMLElement | null) => void;
}) {
  return <div aria-hidden className="pointer-events-none fixed left-0 top-0 -translate-x-[200vw]">
    {model.cards.map((card, index) => (
      <div key={card.key} ref={(node) => register(card.key, node)}>
        <ShareCard model={model} card={card} page={index + 1} />
      </div>
    ))}
  </div>;
}
```

- [ ] **Step 4: Type-check the card components**

Run: `cd web && npx tsc --noEmit`

Expected: exit code 0.

- [ ] **Step 5: Commit new presentation files**

```bash
git add web/components/share-cards
git commit -m "feat: render social share carousel"
```

### Task 3: Add fixed-canvas PNG rendering

**Files:**
- Modify: `web/lib/export-card.ts`
- Modify: `tests/frontend/export-card.test.ts`

- [ ] **Step 1: Add failing fixed-renderer policy tests**

Expose and test the policy independently of the DOM capture:

```ts
assert.deepEqual(getFixedCanvasExportOptions(), {
  width: 1242,
  height: 1660,
  pixelRatio: 1,
  backgroundColor: "#f7f4ed",
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test tests/frontend/export-card.test.ts`

Expected: failure because `getFixedCanvasExportOptions` is not exported.

- [ ] **Step 3: Implement the native-size renderer**

Keep `renderNodeToPngBlob` unchanged for detail cards. Add:

```ts
export async function renderFixedNodeToPngBlob(node: HTMLElement): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const blob = await toBlob(node, getFixedCanvasExportOptions());
  if (!blob) throw new Error("Failed to render fixed share card PNG");
  return blob;
}
```

The option helper returns the exact native dimensions, pixel ratio 1, opaque background, and existing export filter so controls are excluded.

- [ ] **Step 4: Run export-card tests and type-check**

Run: `node --test tests/frontend/export-card.test.ts`

Run: `cd web && npx tsc --noEmit`

Expected: both commands pass.

### Task 4: Extend the ZIP to 15 typed targets

**Files:**
- Modify: `web/lib/export-analysis-zip.ts`
- Modify: `tests/frontend/export-analysis-zip.test.ts`

- [ ] **Step 1: Replace six-entry expectations with the full archive contract**

Assert nine `share/` paths followed by six `detail/` paths, share/detail kinds, missing-target validation, correct renderer dispatch, and progress `1/15` through `15/15`.

```ts
assert.deepEqual(ANALYSIS_ZIP_ENTRIES.map((entry) => entry.filename), [
  "share/01-cover.png", "share/02-what-it-solves.png",
  "share/03-system-map.png", "share/04-key-idea.png",
  "share/05-domain-boundaries.png", "share/06-golden-flow.png",
  "share/07-code-reading-path.png", "share/08-surprising-findings.png",
  "share/09-summary.png", "detail/01-overview.png",
  "detail/02-service-domains.png", "detail/03-architecture-key-ideas.png",
  "detail/04-directories.png", "detail/05-data-flows.png",
  "detail/06-key-concepts.png",
]);
```

- [ ] **Step 2: Run the ZIP tests and verify RED**

Run: `node --test tests/frontend/export-analysis-zip.test.ts`

Expected: the current six-entry assertion fails.

- [ ] **Step 3: Implement discriminated target types and renderer dispatch**

Use distinct share keys prefixed with `share-`, preserve the six current detail keys, and require metadata only for detail targets:

```ts
export type AnalysisExportTarget =
  | { key: ShareAnalysisZipEntryKey; kind: "share"; node: HTMLElement }
  | { key: DetailAnalysisZipEntryKey; kind: "detail"; node: HTMLElement; metadata: ExportCardMetadata };

type ArchiveRenderers = {
  share: (node: HTMLElement) => Promise<Blob>;
  detail: (node: HTMLElement, metadata: ExportCardMetadata) => Promise<Blob>;
};
```

Validate all 15 keys before rendering. Iterate in `ANALYSIS_ZIP_ENTRIES` order, call the matching renderer, add the blob at the descriptor path, and report total 15. Default renderers dynamically import `renderFixedNodeToPngBlob` and `renderNodeToPngBlob`.

- [ ] **Step 4: Run all helper tests**

Run: `node --test tests/frontend/*.test.ts`

Expected: all frontend tests pass.

### Task 5: Integrate the publishing-package action

**Files:**
- Modify: `web/components/export-analysis-zip-button.tsx`
- Modify: `web/components/architecture-panel.tsx`
- Modify: `web/lib/i18n.tsx`

- [ ] **Step 1: Generalize target sources in the button**

Replace direct `RefObject` coupling with a resolver that supports both normal refs and the share registry:

```ts
export interface AnalysisExportTargetSource {
  key: AnalysisZipEntryKey;
  kind: "share" | "detail";
  getNode: () => HTMLElement | null;
  metadata?: ExportCardMetadata;
}
```

Resolve all sources when the user clicks, validate metadata for detail targets, then call `exportAnalysisZip`. Progress total comes from `ANALYSIS_ZIP_ENTRIES.length` and therefore displays 15.

- [ ] **Step 2: Derive and mount the deck in ArchitecturePanel**

Use `useMemo` to call `buildShareDeckModel({ repoName: repo.name, locale, analysis })` only when analysis exists. Store nodes in `useRef<Partial<Record<ShareCardKey, HTMLElement>>>`, register them through a stable `useCallback`, and render `ShareCardExportTargets` once the five standard sections are complete.

Create nine share sources in `SHARE_CARD_KEYS` order and six detail sources from the existing refs. The existing individual detail export buttons remain unchanged.

- [ ] **Step 3: Localize publishing-package labels**

Change the bulk idle label to `导出传播包` / `Export publishing package`; retain localized progress, incomplete-analysis, and failure messages. Do not change section labels or individual export labels.

- [ ] **Step 4: Run tests and type-check**

Run: `node --test tests/frontend/*.test.ts`

Run: `cd web && npx tsc --noEmit`

Expected: both commands pass.

### Task 6: Build and verify a real publishing archive

**Files:**
- Modify only if verification exposes a defect.

- [ ] **Step 1: Run production checks**

Run: `cd web && npm run build`

Run: `git diff --check`

Expected: optimized Next.js build succeeds and no whitespace errors are reported.

- [ ] **Step 2: Export from a complete analysis**

Run the existing local backend and frontend, open the completed Evolution analysis, click `导出传播包`, and wait for progress to finish at 15/15 without a partial download.

- [ ] **Step 3: Verify the ZIP structure and image dimensions**

Run `unzip -l <archive>` and confirm exactly 15 PNG entries at the specified paths. Extract into a temporary directory. Run `sips -g pixelWidth -g pixelHeight share/*.png` and confirm every share image is exactly 1242 × 1660. Confirm every detail image is PNG with neither axis above 8192 pixels.

- [ ] **Step 4: Perform visual QA at phone scale**

Inspect `share/01-cover.png`, `share/03-system-map.png`, `share/06-golden-flow.png`, and `share/09-summary.png`. Confirm readable type, no clipping, one dominant conclusion per image, explicit flow omissions, no local paths/branch names, consistent page numbering, and a complete detail appendix.

- [ ] **Step 5: Run final regression**

Run: `node --test tests/frontend/*.test.ts`

Run: `cd web && npx tsc --noEmit`

Run: `git diff --check`

Expected: all commands pass.
