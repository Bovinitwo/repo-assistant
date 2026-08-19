import JSZip from "jszip";
import type { ExportCardMetadata } from "@/lib/export-card";
import type { ShareCardKey } from "@/lib/share-deck";

export type DetailAnalysisZipEntryKey =
  | "overview"
  | "domains"
  | "insights"
  | "directories"
  | "flows"
  | "concepts";

export type ShareAnalysisZipEntryKey =
  | "share-cover"
  | "share-problem"
  | "share-system"
  | "share-key-idea"
  | "share-boundaries"
  | "share-flow"
  | "share-reading"
  | "share-findings"
  | "share-summary";

export type AnalysisZipEntryKey =
  | DetailAnalysisZipEntryKey
  | ShareAnalysisZipEntryKey;

export type AnalysisZipEntryKind = "share" | "detail";

export const SHARE_ANALYSIS_ZIP_TARGETS: ReadonlyArray<{
  cardKey: ShareCardKey;
  zipKey: ShareAnalysisZipEntryKey;
}> = [
  { cardKey: "cover", zipKey: "share-cover" },
  { cardKey: "problem", zipKey: "share-problem" },
  { cardKey: "system", zipKey: "share-system" },
  { cardKey: "key-idea", zipKey: "share-key-idea" },
  { cardKey: "boundaries", zipKey: "share-boundaries" },
  { cardKey: "flow", zipKey: "share-flow" },
  { cardKey: "reading", zipKey: "share-reading" },
  { cardKey: "findings", zipKey: "share-findings" },
  { cardKey: "summary", zipKey: "share-summary" },
];

export const ANALYSIS_ZIP_ENTRIES: ReadonlyArray<{
  key: AnalysisZipEntryKey;
  kind: AnalysisZipEntryKind;
  filename: string;
}> = [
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
];

export type AnalysisExportTarget =
  | {
      key: ShareAnalysisZipEntryKey;
      kind: "share";
      node: HTMLElement;
    }
  | {
      key: DetailAnalysisZipEntryKey;
      kind: "detail";
      node: HTMLElement;
      metadata: ExportCardMetadata;
    };

export interface AnalysisZipFilenameParts {
  repoName: string;
  branch: string;
  date?: Date;
}

export interface AnalysisArchiveRenderers {
  share: (node: HTMLElement) => Promise<Blob>;
  detail: (
    node: HTMLElement,
    metadata: ExportCardMetadata,
  ) => Promise<Blob>;
}

function sanitizeArchiveSegment(value: string): string {
  return (
    value
      .normalize("NFKC")
      .trim()
      .toLowerCase()
      .replace(/[\\/\s]+/g, "-")
      .replace(/[^\p{L}\p{N}._-]+/gu, "-")
      .replace(/-+/g, "-")
      .replace(/^[._-]+|[._-]+$/g, "") || "export"
  );
}

export function buildAnalysisZipFilename({
  repoName,
  branch,
  date,
}: AnalysisZipFilenameParts): string {
  const resolvedDate = date || new Date();
  const day = [
    resolvedDate.getFullYear(),
    String(resolvedDate.getMonth() + 1).padStart(2, "0"),
    String(resolvedDate.getDate()).padStart(2, "0"),
  ].join("-");
  return [repoName, branch, "analysis-cards", day]
    .map(sanitizeArchiveSegment)
    .join("-") + ".zip";
}

export async function createAnalysisZipBlob(
  targets: AnalysisExportTarget[],
  onProgress?: (completed: number, total: number) => void,
  renderers?: AnalysisArchiveRenderers,
): Promise<Blob> {
  const targetsByKey = new Map(targets.map((target) => [target.key, target]));
  const missing = ANALYSIS_ZIP_ENTRIES.filter(
    (entry) => !targetsByKey.has(entry.key),
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing analysis export targets: ${missing.map((entry) => entry.key).join(", ")}`,
    );
  }

  const zip = new JSZip();
  const resolvedRenderers: AnalysisArchiveRenderers = renderers
    ? renderers
    : await import("@/lib/export-card").then((module) => ({
      share: module.renderFixedNodeToPngBlob,
      detail: module.renderNodeToPngBlob,
    }));
  for (let index = 0; index < ANALYSIS_ZIP_ENTRIES.length; index += 1) {
    const entry = ANALYSIS_ZIP_ENTRIES[index];
    const target = targetsByKey.get(entry.key)!;
    if (target.kind !== entry.kind) {
      throw new Error(`Invalid analysis export target kind: ${entry.key}`);
    }
    const png =
      target.kind === "share"
        ? await resolvedRenderers.share(target.node)
        : await resolvedRenderers.detail(target.node, target.metadata);
    zip.file(entry.filename, await png.arrayBuffer());
    onProgress?.(index + 1, ANALYSIS_ZIP_ENTRIES.length);
  }

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/zip",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

export async function exportAnalysisZip(
  targets: AnalysisExportTarget[],
  context: AnalysisZipFilenameParts,
  onProgress?: (completed: number, total: number) => void,
): Promise<void> {
  const archive = await createAnalysisZipBlob(targets, onProgress);
  const { downloadBlob } = await import("@/lib/export-card");
  downloadBlob(archive, buildAnalysisZipFilename(context));
}
