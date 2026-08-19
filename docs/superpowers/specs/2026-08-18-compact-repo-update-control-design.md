# Compact Repository Update Control Design

## Goal

Replace the repository detail page's standalone Sync tab, sync card, and timeline with a compact update control in the top navigation row.

## Approved layout

- Keep the Architecture directory item on the left.
- On the right, show `Last updated <relative time>` followed by an outlined `Update` button.
- On narrow screens, allow the row to wrap without covering the architecture content.
- Do not render sync history, commit previews, or a separate update card on this page.

## Interaction

`Update` is a one-click action:

1. Check the configured remote branch for new commits.
2. If no commits are available, do not call sync and show a compact `Up to date` status beside the control.
3. If commits are available, sync the repository, refresh repository metadata, and show the number of updated commits.
4. While working, disable the button and rotate its refresh icon.
5. Show failures as compact inline status text; do not create a page-level error or card.

The server's existing `/check-updates` and `/sync` endpoints remain unchanged. Existing sync history remains stored and queryable, but is no longer loaded or displayed by the repository detail page.

## Code boundaries

- A pure `updateRepository` coordinator owns check-then-sync branching and is covered by Node tests.
- A small `RepoUpdateControl` React component owns transient UI state.
- The repository detail page owns placement and refreshes its `RepoSummary` after a successful sync.
- New copy is added to both English and Chinese dictionaries.

## Non-goals

- No backend or database changes.
- No confirmation dialog or commit preview.
- No automatic reanalysis after syncing; the existing architecture analysis workflow remains independent.
- No deletion of the legacy `SyncPanel` source file, so other consumers can migrate independently.

