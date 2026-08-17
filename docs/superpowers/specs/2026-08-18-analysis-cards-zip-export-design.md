# Analysis Cards ZIP Export Design

## Goal

Add one action that exports the five standard architecture-analysis cards plus a new service-architecture key-ideas card as high-resolution PNG files inside one ZIP archive.

The export contains no pinned flows or pinned replies.

## User experience

The analysis header gains an `Export all` action. While running, it reports deterministic progress such as `Generating 3/6…` and disables repeated clicks. A successful run downloads one archive named:

`<repo>-<branch>-analysis-cards-<date>.zip`

The archive contains, in this order:

1. `01-overview.png`
2. `02-service-domains.png`
3. `03-architecture-key-ideas.png`
4. `04-directories.png`
5. `05-data-flows.png`
6. `06-key-concepts.png`

Each PNG keeps the existing 3×/8192-pixel export policy, white background, repository and branch metadata, localized section title, and control exclusion.

## Architecture key-ideas card

The new card appears immediately after Service Domains and can also be exported individually. It is a deterministic interpretation of the current domain analysis; it does not make another AI request and does not introduce facts not present in the analysis.

It contains:

- **System shape**: domain, layer, and dependency counts.
- **Boundary strategy**: concise responsibilities derived from domain `purpose` values.
- **Dependency centers**: the most connected domains calculated from incoming and outgoing edges.
- **Failure/change impact**: `if_removed` consequences for central domains.
- **Reading entry points**: available `entry_point` values from the most important domains.

When a field is absent, that subsection is omitted instead of fabricating fallback prose.

## Frontend boundaries

- `architecture-insights.ts` owns pure derivation logic and is unit tested.
- `architecture-insights-card.tsx` owns only presentation.
- `export-card.ts` exposes a reusable PNG-blob renderer; the existing single-card download uses the same renderer.
- `export-analysis-zip.ts` owns archive naming, ordered entries, progress callbacks, and ZIP generation.
- `architecture-panel.tsx` owns the six refs and the bulk-export button.

ZIP generation stays entirely in the browser. Images are never uploaded. A small ZIP library is added rather than maintaining a custom ZIP implementation.

## Error handling

The bulk action validates that all six targets are mounted before starting. If analysis is incomplete, the action is disabled and explains that a complete analysis is required. If any PNG or ZIP step fails, no partial archive is downloaded, progress resets, and a localized error is shown.

Object URLs and temporary DOM shells are always cleaned up.

## Verification

- Unit tests cover insight derivation, archive filename safety, ordering, and progress.
- Existing filename and scale tests remain green.
- TypeScript checking and the production Next.js build pass.
- Browser verification downloads a ZIP, lists exactly six PNG files in order, extracts it, validates PNG dimensions, and visually inspects the overview, key-ideas, and React Flow images.
