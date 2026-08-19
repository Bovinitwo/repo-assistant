# Codex Analysis Extraction Design

## Problem

`codex exec` emits the submitted prompt as part of its text stream. The prompt contains a valid `<ANALYSIS>` example filled with placeholder values. The analyzer currently selects the first tagged JSON object, persists those placeholders, and reports success because the process exited normally.

## Design

Keep agent execution and storage unchanged. At finalization, inspect every tagged analysis block from newest to oldest and accept the first block that both parses as JSON and has useful content for the requested analysis sections. This selects the final Codex answer while preserving compatibility with Claude and OpenCode sessions that emit only one block.

Validation rejects prompt examples and structurally empty results. A full analysis must contain useful values for all five sections; a partial regeneration validates only its requested sections. Invalid output continues to use the existing failed-analysis path.

## Recovery

Existing Codex event rows retain the real final JSON. After deploying the extractor, those events can be re-finalized or recovered separately without rerunning the model. Automatic historical database mutation is outside this patch.

## Tests

- A placeholder example followed by a real result selects the real result.
- A placeholder-only block is rejected.
- A valid single block remains accepted.
- Partial analysis validation checks only requested sections.
