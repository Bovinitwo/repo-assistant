# Story Share Deck and Research Appendix Design

## Goal

Turn one completed repository analysis into two complementary visual products:

- a nine-image, story-driven carousel designed for Xiaohongshu and other mobile feeds;
- the existing six high-resolution research cards for readers who want the complete technical material.

One browser-side action downloads both sets in a single ZIP archive. The share carousel is newly composed from structured analysis data; it is not a resized screenshot of the current page.

## Why the current export does not work for sharing

The existing cards are documentation artifacts. Their unconstrained height, dense paragraphs, full React Flow canvases, and small node text work for zooming and archiving but collapse when fitted to a phone screen. The data-flow card also preserves a wide graph inside a tall page, which creates large empty areas and unreadable nodes.

The new design separates two jobs instead of asking one image to serve both:

- **Share cards attract and explain.** Each page makes one claim with a strict content budget.
- **Research cards preserve evidence.** They keep the full overview, graphs, directories, concepts, and architecture interpretation.

## Archive and user experience

The current bulk action becomes an `Export publishing package` action. It remains disabled until the five standard analysis sections are complete. While exporting, it reports deterministic progress across all 15 images and prevents duplicate runs. A failure downloads no partial archive and shows a localized error.

The archive name remains privacy-safe:

`<repo>-<branch>-analysis-cards-<date>.zip`

The archive contains:

```text
share/
  01-cover.png
  02-what-it-solves.png
  03-system-map.png
  04-key-idea.png
  05-domain-boundaries.png
  06-golden-flow.png
  07-code-reading-path.png
  08-surprising-findings.png
  09-summary.png

detail/
  01-overview.png
  02-service-domains.png
  03-architecture-key-ideas.png
  04-directories.png
  05-data-flows.png
  06-key-concepts.png
```

Individual export buttons on the six existing research cards remain unchanged.

## Share-card format

Every share image is exactly 1242 × 1660 pixels, a 3:4 portrait canvas. It has an 80-pixel safe area, a visible page number, a small Repo Assistant signature, and the repository name. The public-facing image does not show the local path or branch name.

The visual system is editorial rather than dashboard-like:

- warm off-white base with deep navy text;
- indigo and cyan accents for architecture and flow;
- amber only for risk, failure impact, or gotchas;
- one dominant headline, one visual anchor, and at most three supporting points;
- large type sized for phone viewing, with no text smaller than 28 pixels;
- diagrams use short labels and numbered steps instead of paragraph-filled React Flow nodes.

Fixed-label chrome follows the current UI locale. Analysis-generated prose stays in its source language; the exporter does not machine-translate or invent content.

## Nine-page story

### 1. Cover

Shows the repository name, the localized series label `5 minutes to understand`, the overview pitch, and compact counts for domains, layers, and flows. The cover leads with the project's value rather than Repo Assistant branding.

### 2. What it solves

Uses the overview pitch and core narrative to answer three questions: what problem exists, what the project coordinates, and why a code reader should care. Content is reduced to one short lead and no more than three supporting statements.

### 3. System map

Replaces the full domain React Flow with three large layer bands. It selects at most seven representative domains, guarantees one domain from every available layer when possible, then fills remaining positions by connection count and source order. The card shows overall domain and dependency counts, but it does not imply edges that are not present in the analysis.

### 4. Key idea

Focuses on the highest-connected domain. It shows that domain's responsibility, connection count, removal impact when available, and one available entry point. The headline states the evidence-backed architectural conclusion, such as the domain being the system's coordination center; it does not make claims beyond the supplied purpose, graph degree, and `if_removed` data.

### 5. Domain boundaries

Shows up to three contrasting domain responsibilities, favoring different layers and central domains. Each boundary receives a short role statement and layer badge. Paragraph descriptions are sentence-clamped rather than copied in full.

### 6. Golden flow

Uses the first analyzed data flow as the default golden path. It renders a vertical, numbered sequence with no more than seven visible steps. When the flow has more than seven nodes, the selector keeps the first two, the last two, and the most informative decision/storage steps; a `+N intermediate steps` marker makes the omission explicit. The full, unabridged flow remains in `detail/05-data-flows.png`.

### 7. Code reading path

Combines architecture entry points and important directories into at most three reading stops. It gives a numbered starting order and explains what the reader will learn at each stop. Absolute local paths never appear; only repository-relative paths already present in the analysis are used.

### 8. Surprising findings

Combines up to three non-obvious, evidence-backed findings from `one_gotcha`, central-domain removal impact, and concept `without_it` or `why_key` fields. Amber is used to create visual contrast, but the card remains analytical rather than alarmist.

### 9. Summary

Builds three concise takeaways from the project's pitch, top architecture center, golden-flow purpose, and first reading entry point. It closes with a neutral `Save this reading map` prompt and the Repo Assistant signature; it does not add marketing metrics or unsupported popularity claims.

## Content derivation

`buildShareDeckModel` is a pure function over the existing `RepoAnalysis` data plus repository display metadata. It owns selection, ordering, omission markers, sentence clamping, and fallback behavior. Presentation components do not calculate graph metrics or choose content.

Content limits are deterministic:

- headline: at most 28 Chinese characters or 64 Latin characters;
- lead paragraph: at most 90 Chinese characters or 180 Latin characters;
- supporting list: at most three items;
- system map: at most seven domains;
- golden flow: at most seven visible nodes;
- code path and findings: at most three items each.

Missing optional fields are omitted. A complete analysis always has enough domain, flow, directory, and concept material to keep all nine pages meaningful. Fallbacks reuse those fields instead of generating generic prose.

## Frontend architecture

The change is split into focused units:

- `web/lib/share-deck.ts` defines the nine-page view model and all pure derivation helpers.
- `web/components/share-cards/share-card-frame.tsx` owns the fixed 1242 × 1660 canvas, typography, safe area, footer, and color tokens.
- `web/components/share-cards/share-card-deck.tsx` renders the nine template variants from the view model. It contains no analysis-selection logic.
- `web/components/share-cards/share-card-export-targets.tsx` mounts the nine exact-size cards in an off-screen, exportable container and exposes their element refs.
- `web/lib/export-card.ts` gains a fixed-canvas PNG renderer for share cards while preserving the current framed high-resolution renderer for research cards.
- `web/lib/export-analysis-zip.ts` owns the fixed `share/` and `detail/` archive paths, validates all 15 targets, renders sequentially to control memory use, and reports progress.
- `web/components/export-analysis-zip-button.tsx` coordinates the 15 refs and the one-click export state.
- `web/components/architecture-panel.tsx` derives the deck model, mounts export targets, and passes both target groups to the button.

ZIP generation remains entirely in the browser. No image or analysis data is uploaded, and no new runtime dependency is needed beyond the existing html-to-image and JSZip packages.

## Rendering and failure handling

Before capture, the exporter waits for `document.fonts.ready`. Share targets render without the generic research-card header and footer because their frame already contains public-facing metadata. Each share canvas is captured at its native 1242 × 1660 size with an opaque background.

Research cards retain the existing scale and 8192-pixel maximum-axis policy. Rendering remains sequential so the browser does not hold 15 full-resolution canvases at once.

The exporter validates every required key before the first render. If a target is missing, font loading fails, image capture fails, or ZIP generation fails, it revokes temporary object URLs, removes temporary DOM shells, resets progress, and downloads nothing.

## Verification

Automated tests cover:

- deterministic nine-card ordering and content budgets;
- representative-domain selection across layers;
- long-flow condensation with an explicit omission marker;
- evidence-only fallbacks for sparse optional fields;
- fixed `share/` and `detail/` ZIP paths;
- validation of all 15 targets and progress from 1/15 through 15/15;
- regression coverage for existing single-card filenames and research-card rendering.

TypeScript checking and the production Next.js build must pass. Browser verification downloads a real archive and confirms:

- exactly nine 1242 × 1660 PNG files under `share/`;
- exactly six high-resolution PNG files under `detail/`;
- no local absolute paths or export controls in any image;
- phone-scale readability of the cover, system map, golden flow, and summary;
- the complete graphs remain available in the research appendix.

## Non-goals

- No second AI analysis or image-generation request.
- No automatic claims about GitHub stars, popularity, benchmarks, or trend rank.
- No platform publishing API or direct Xiaohongshu upload.
- No user-facing template editor, drag-and-drop layout editor, or theme picker in this iteration.
- No replacement of the interactive on-page React Flow visualizations.
