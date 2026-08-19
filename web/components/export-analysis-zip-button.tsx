"use client";

import { useState } from "react";
import { Archive, Loader2 } from "lucide-react";
import {
  ANALYSIS_ZIP_ENTRIES,
  exportAnalysisZip,
  type AnalysisExportTarget,
  type DetailAnalysisZipEntryKey,
  type ShareAnalysisZipEntryKey,
} from "@/lib/export-analysis-zip";
import type { ExportCardMetadata } from "@/lib/export-card";
import { useT } from "@/lib/i18n";

export type AnalysisExportTargetRef =
  | {
      key: ShareAnalysisZipEntryKey;
      kind: "share";
      getNode: () => HTMLElement | null;
    }
  | {
      key: DetailAnalysisZipEntryKey;
      kind: "detail";
      getNode: () => HTMLElement | null;
      metadata: ExportCardMetadata;
    };

export function ExportAnalysisZipButton({
  targets,
  repoName,
  branch,
  disabled = false,
}: {
  targets: AnalysisExportTargetRef[];
  repoName: string;
  branch: string;
  disabled?: boolean;
}) {
  const { t } = useT();
  const [exporting, setExporting] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const total = ANALYSIS_ZIP_ENTRIES.length;

  async function exportAll() {
    const resolved = targets
      .map((target): AnalysisExportTarget | null => {
        const node = target.getNode();
        if (!node) return null;
        return target.kind === "share"
          ? { key: target.key, kind: "share", node }
          : {
              key: target.key,
              kind: "detail",
              node,
              metadata: target.metadata,
            };
      })
      .filter((target): target is AnalysisExportTarget => target !== null);

    if (resolved.length !== total) {
      setError(t("export.all_incomplete"));
      return;
    }

    setExporting(true);
    setCompleted(0);
    setError(null);
    try {
      await exportAnalysisZip(
        resolved,
        { repoName, branch },
        (nextCompleted) => setCompleted(nextCompleted),
      );
    } catch {
      setError(t("export.all_failed"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={exportAll}
        disabled={disabled || exporting}
        title={disabled ? t("export.all_incomplete") : t("export.all")}
        className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md border border-primary/30 bg-primary/5 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {exporting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Archive className="h-3.5 w-3.5" />
        )}
        {exporting
          ? t("export.all_progress", { completed, total })
          : t("export.all")}
      </button>
      {error && (
        <span className="max-w-48 text-[10px] text-red-600" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
