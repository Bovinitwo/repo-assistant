# Analysis Progress Card Design

## Goal

Replace raw agent output during architecture analysis with the approved five-stage timeline card. Normal repository chat keeps its existing detailed streaming behavior.

## Presentation

An analysis assistant message renders one dedicated card with elapsed time, current stage (`N / 5`), current-stage title and description, live input/output token counters, and five vertically stacked timeline rows. Completed rows use a green check, the current row uses the primary color, and future rows stay muted.

The stages are: scan repository structure, identify service domains, extract core concepts, restore key data flows, and generate visual results. Labels are bilingual.

## Progress model

The UI never renders analysis text/tool segments. It consumes those events only as progress and token-count signals. Stage advancement uses stable markers in the streamed `<ANALYSIS>` JSON when available, plus conservative activity thresholds before structured output begins. Token counters are visibly marked with `≈` because the CLIs do not provide exact continuous usage. If Codex emits a final `tokens used` total, the estimates are proportionally calibrated to that actual total. No percentage or remaining-time estimate is displayed.

On SSE completion, the card remains in a finalizing state until `latestAnalysis` returns succeeded or failed. Success marks all five stages complete. Failure preserves the card and shows the existing error. Historical analysis messages use their persisted session status and event segments to reconstruct the same card rather than exposing old raw output.

## Data and scope

No database migration is required. Existing AgentEvent rows remain intact for extraction and diagnostics. Only rendering and client-side progress derivation change; analyzer parsing, persistence, and ordinary chat are unchanged.
