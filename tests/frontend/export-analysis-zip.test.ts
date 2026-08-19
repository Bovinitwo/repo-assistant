import assert from "node:assert/strict";
import test from "node:test";

import {
  ANALYSIS_ZIP_ENTRIES,
  buildAnalysisZipFilename,
  createAnalysisZipBlob,
} from "../../web/lib/export-analysis-zip.ts";

test("builds a privacy-safe analysis ZIP filename", () => {
  assert.equal(
    buildAnalysisZipFilename({
      repoName: "Repo / 本地",
      branch: "feature/zip export",
      date: new Date("2026-08-18T12:00:00Z"),
    }),
    "repo-本地-feature-zip-export-analysis-cards-2026-08-18.zip",
  );
});

test("uses the user's local calendar date in ZIP filenames", () => {
  assert.equal(
    buildAnalysisZipFilename({
      repoName: "repo",
      branch: "main",
      date: new Date(2026, 7, 18, 0, 30),
    }),
    "repo-main-analysis-cards-2026-08-18.zip",
  );
});

test("keeps nine share cards and six detail cards in publishing order", () => {
  assert.deepEqual(
    ANALYSIS_ZIP_ENTRIES.map(({ key, kind, filename }) => ({
      key,
      kind,
      filename,
    })),
    [
      { key: "share-cover", kind: "share", filename: "share/01-cover.png" },
      { key: "share-problem", kind: "share", filename: "share/02-what-it-solves.png" },
      { key: "share-system", kind: "share", filename: "share/03-system-map.png" },
      { key: "share-key-idea", kind: "share", filename: "share/04-key-idea.png" },
      { key: "share-boundaries", kind: "share", filename: "share/05-domain-boundaries.png" },
      { key: "share-flow", kind: "share", filename: "share/06-golden-flow.png" },
      { key: "share-reading", kind: "share", filename: "share/07-code-reading-path.png" },
      { key: "share-findings", kind: "share", filename: "share/08-surprising-findings.png" },
      { key: "share-summary", kind: "share", filename: "share/09-summary.png" },
      { key: "overview", kind: "detail", filename: "detail/01-overview.png" },
      { key: "domains", kind: "detail", filename: "detail/02-service-domains.png" },
      { key: "insights", kind: "detail", filename: "detail/03-architecture-key-ideas.png" },
      { key: "directories", kind: "detail", filename: "detail/04-directories.png" },
      { key: "flows", kind: "detail", filename: "detail/05-data-flows.png" },
      { key: "concepts", kind: "detail", filename: "detail/06-key-concepts.png" },
    ],
  );
});

test("dispatches share and detail renderers sequentially and reports 15 steps", async () => {
  const progress: string[] = [];
  const rendered: string[] = [];
  const targets = ANALYSIS_ZIP_ENTRIES.map((entry) =>
    entry.kind === "share"
      ? {
          key: entry.key,
          kind: "share" as const,
          node: { dataset: { key: entry.key } } as unknown as HTMLElement,
        }
      : {
          key: entry.key,
          kind: "detail" as const,
          node: { dataset: { key: entry.key } } as unknown as HTMLElement,
          metadata: {
            repoName: "repo",
            branch: "main",
            sectionSlug: entry.key,
            sectionTitle: entry.key,
            generatedByLabel: "Repo Assistant",
          },
        },
  );

  const archive = await createAnalysisZipBlob(
    targets,
    (completed, total) => progress.push(`${completed}/${total}`),
    {
      share: async (node) => {
        rendered.push(`share:${node.dataset.key}`);
        return new Blob([node.dataset.key || "share"]);
      },
      detail: async (node, metadata) => {
        rendered.push(`detail:${node.dataset.key}`);
        return new Blob([metadata.sectionSlug]);
      },
    },
  );
  assert.equal(archive.type, "application/zip");
  assert.ok(archive.size > 0);
  assert.deepEqual(rendered, ANALYSIS_ZIP_ENTRIES.map((entry) => `${entry.kind}:${entry.key}`));
  assert.deepEqual(
    progress,
    Array.from({ length: 15 }, (_, index) => `${index + 1}/15`),
  );
});

test("rejects an incomplete target set before rendering", async () => {
  await assert.rejects(
    () =>
      createAnalysisZipBlob([], undefined, {
        share: async () => new Blob(),
        detail: async () => new Blob(),
      }),
    /Missing analysis export targets/,
  );
});
