# Analysis Card PNG Export Design

## Goal

Add high-resolution PNG export to the existing Repo Assistant card-based UI without changing its visual direction. Users can export each analysis module as a shareable image while preserving the module's current selected state.

## Scope

The following content is exportable:

1. **5-minute onboarding** — the full overview content.
2. **Service domains** — the domain React Flow graph and its visible summary; the collapsible domain detail list is excluded.
3. **Directory map** — the currently visible directory tree and selected directory detail.
4. **Data flows** — the currently selected data flow, its purpose, graph, and legend.
5. **Key concepts** — the concept graph, current concept detail, and legend.
6. **Pinned content** — an individual pinned flow or reply from its full-screen viewer.

The architecture-analysis control card, empty states, errors, and sync timeline are not exportable in this change. There is no bulk "export all" operation.

## Output Contract

- Format: PNG only.
- Preferred pixel ratio: `3`.
- Maximum canvas dimension: `8192px` on either axis. The exporter lowers the pixel ratio when needed so the rendered image remains inside this limit.
- Background: solid white.
- Content: the currently rendered and selected UI state.
- Metadata: a small export-only header/footer containing `Repo Assistant`, repository display name, branch, and section title.
- Privacy: local absolute repository paths are never added to export metadata.
- Filename: `<repo>-<branch>-<section>-<YYYY-MM-DD>.png`, with unsafe filename characters replaced by hyphens.

## UX

Each exportable analysis card gets a compact **Export PNG** action in its existing section action area. The action:

1. changes to an exporting state and disables itself;
2. creates and downloads the PNG in the browser;
3. returns to its idle state on success;
4. shows a localized inline error next to the action on failure.

Pinned items receive the same action in the full-screen viewer header because that view contains the complete flow or reply.

Export actions, React Flow controls, full-screen buttons, regeneration controls, AI-edit controls, and destructive controls are excluded from the PNG. Content titles, counts, graph legends, current selection details, and source references remain visible.

## Architecture

### `web/lib/export-card.ts`

Owns the browser-only export pipeline and pure naming/scaling helpers.

Public operations:

- `buildExportFilename(...)`
- `calculateExportPixelRatio(width, height, preferredRatio, maxDimension)`
- `exportNodeAsPng(target, metadata)`

`exportNodeAsPng` performs this sequence:

1. wait for `document.fonts.ready` when available;
2. create an off-screen white export shell sized from the target's rendered width;
3. add the privacy-safe metadata header;
4. deep-clone the target's current DOM, including the current React Flow SVG viewport and selected content;
5. remove descendants marked `data-export-ignore`;
6. add the metadata footer;
7. append the shell off-screen so browser-computed layout is available;
8. call `html-to-image` `toPng` with the calculated pixel ratio, white background, cache busting, and filtering;
9. download the data URL through a temporary anchor;
10. remove all temporary DOM in `finally`.

The detached shell prevents export-only metadata from flashing in the live interface and avoids mutating the React tree during capture.

### `web/components/export-card-button.tsx`

A reusable client component that owns:

- idle/exporting/error UI state;
- localized labels;
- the call to `exportNodeAsPng`;
- a `data-export-ignore` marker so the button never captures itself.

It accepts the target element ref plus repository, branch, section title, and section slug. It contains no section-specific logic.

### Section integration

`ArchitecturePanel` keeps one target ref per exportable section and places the shared button beside the existing section actions. The target ref wraps the existing section card rather than changing each visualization's internals.

The export captures current interaction state by design:

- the selected data-flow tab remains selected;
- the selected directory and its detail remain selected;
- the selected concept and detail remain selected;
- any user pan/zoom already visible in a React Flow graph is preserved.

The service-domain `<details>` list is always marked `data-export-ignore` to keep that card concise even when the user has expanded the list on screen.

`FlowFavoritesCard` uses the same exporter from `FullscreenViewer`. A pinned flow exports its graph and legend; a pinned reply exports its rendered Markdown.

## Dependency Choice

Use `html-to-image` because the current modules combine regular DOM, inline SVG, and React Flow. It provides one client-side path for PNG output, pixel ratio control, background color, cache busting, and node filtering.

`html2canvas` is not selected because it implements its own DOM renderer and would add a second interpretation of the current layout. A custom React Flow SVG exporter is not selected because it would require a separate implementation for non-graph cards.

## Error Handling

- A missing target ref produces a localized export error and no download.
- Rendering or canvas failures are caught by the button and do not affect analysis state.
- Temporary export DOM and temporary download anchors are removed in `finally` paths.
- The pixel-ratio calculation never returns more than `3` and never requests a canvas axis larger than `8192px` based on measured dimensions.
- Exporting is client-only; no PNG or repository content is uploaded to the backend.

## Localization

Add English and Chinese strings for:

- Export PNG
- Exporting…
- Export failed
- Generated by Repo Assistant

Section titles already come from the current locale and are reused in metadata and filenames where safe.

## Testing

### Automated

Add pure frontend tests for:

- filename sanitization and stable date formatting;
- preservation of meaningful repository, branch, and section tokens;
- preferred `3x` ratio for normal-sized cards;
- automatic ratio reduction for oversized cards;
- the `8192px` maximum-dimension invariant;
- minimum positive scale behavior for valid measured elements.

Run the existing frontend tests, the new export helper tests, and the production Next.js build.

### Browser verification

Verify at least one export from every scoped module with an analyzed repository:

- the PNG downloads and opens;
- text is sharp at high zoom;
- React Flow nodes and edges are present;
- no controls or export buttons appear;
- selected directory, data flow, and concept state is preserved;
- metadata contains no absolute local path;
- both English and Chinese titles render correctly;
- the live page is unchanged after success or failure.

## Non-goals

- SVG, PDF, JPEG, clipboard copy, or server-side rendering.
- A new visual theme or redesign of existing cards.
- Fixed social-media aspect ratios or decorative poster templates.
- Bulk ZIP download or automatic upload/share links.
- Re-layout of React Flow graphs specifically for export.
