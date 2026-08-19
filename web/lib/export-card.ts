export interface ExportFilenameParts {
  repoName: string;
  branch: string;
  sectionSlug: string;
  date?: Date;
}

export interface ExportCardMetadata extends ExportFilenameParts {
  sectionTitle: string;
  generatedByLabel: string;
  expandScrollable?: boolean;
}

const EXPORT_IGNORE_SELECTOR =
  "button, [data-export-ignore], .react-flow__controls, .react-flow__attribution";

export interface FixedCanvasExportOptions {
  width: number;
  height: number;
  pixelRatio: number;
  backgroundColor: string;
}

export function getFixedCanvasExportOptions(): FixedCanvasExportOptions {
  return {
    width: 1242,
    height: 1660,
    pixelRatio: 1,
    backgroundColor: "#f7f3e9",
  };
}

function sanitizeFilenameSegment(value: string): string {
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

export function buildExportFilename({
  repoName,
  branch,
  sectionSlug,
  date = new Date(),
}: ExportFilenameParts): string {
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  return [repoName, branch, sectionSlug, day]
    .map(sanitizeFilenameSegment)
    .join("-") + ".png";
}

export function calculateExportPixelRatio(
  width: number,
  height: number,
  preferredRatio = 3,
  maxDimension = 8192,
): number {
  if (width <= 0 || height <= 0) {
    throw new Error("Export requires positive export dimensions");
  }
  const ratio = Math.min(
    preferredRatio,
    maxDimension / width,
    maxDimension / height,
  );
  return Math.max(Number.EPSILON, ratio);
}

function applyMetadataTextStyle(element: HTMLElement) {
  Object.assign(element.style, {
    color: "#64748b",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif',
    fontSize: "12px",
    lineHeight: "1.5",
  });
}

function buildMetadataHeader(metadata: ExportCardMetadata): HTMLElement {
  const header = document.createElement("div");
  header.setAttribute("data-export-metadata", "header");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "16px",
    paddingBottom: "16px",
    marginBottom: "20px",
    borderBottom: "1px solid #e2e8f0",
  });
  applyMetadataTextStyle(header);

  const brand = document.createElement("strong");
  brand.textContent = "Repo Assistant";
  Object.assign(brand.style, {
    color: "#0f172a",
    fontSize: "14px",
    fontWeight: "600",
  });

  const context = document.createElement("span");
  context.textContent = `${metadata.repoName} · ${metadata.branch}`;
  Object.assign(context.style, {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  });

  header.append(brand, context);
  return header;
}

function buildMetadataFooter(metadata: ExportCardMetadata): HTMLElement {
  const footer = document.createElement("div");
  footer.setAttribute("data-export-metadata", "footer");
  Object.assign(footer.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "16px",
    paddingTop: "14px",
    marginTop: "20px",
    borderTop: "1px solid #e2e8f0",
  });
  applyMetadataTextStyle(footer);

  const title = document.createElement("span");
  title.textContent = metadata.sectionTitle;
  const generatedBy = document.createElement("span");
  generatedBy.textContent = metadata.generatedByLabel;
  footer.append(title, generatedBy);
  return footer;
}

function expandScrollableClone(source: HTMLElement, clone: HTMLElement) {
  const sourceElements = [source, ...Array.from(source.querySelectorAll("*"))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll("*"))];

  sourceElements.forEach((sourceElement, index) => {
    const cloneElement = cloneElements[index];
    if (
      sourceElement instanceof HTMLElement &&
      cloneElement instanceof HTMLElement &&
      (sourceElement.scrollHeight > sourceElement.clientHeight ||
        sourceElement.scrollWidth > sourceElement.clientWidth)
    ) {
      Object.assign(cloneElement.style, {
        width: sourceElement.scrollWidth
          ? `${sourceElement.scrollWidth}px`
          : undefined,
        height: "auto",
        maxHeight: "none",
        overflow: "visible",
      });
    }
  });
}

function waitForLayout(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export async function renderNodeToPngBlob(
  target: HTMLElement,
  metadata: ExportCardMetadata,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("PNG export is only available in the browser");
  }

  const targetRect = target.getBoundingClientRect();
  const targetWidth = Math.ceil(Math.max(targetRect.width, target.scrollWidth));
  if (targetWidth <= 0) {
    throw new Error("Export target has no measurable width");
  }

  const shell = document.createElement("div");
  shell.setAttribute("aria-hidden", "true");
  Object.assign(shell.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${targetWidth + 64}px`,
    padding: "28px 32px 24px",
    boxSizing: "border-box",
    background: "#ffffff",
    color: "#0f172a",
    pointerEvents: "none",
    zIndex: "-1",
  });

  const clonedTarget = target.cloneNode(true) as HTMLElement;
  Object.assign(clonedTarget.style, {
    width: `${targetWidth}px`,
    maxWidth: "none",
    margin: "0",
    boxSizing: "border-box",
  });
  if (metadata.expandScrollable) {
    expandScrollableClone(target, clonedTarget);
  }
  clonedTarget
    .querySelectorAll(EXPORT_IGNORE_SELECTOR)
    .forEach((element) => element.remove());

  shell.append(
    buildMetadataHeader(metadata),
    clonedTarget,
    buildMetadataFooter(metadata),
  );
  document.body.appendChild(shell);

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    await waitForLayout();

    const width = Math.ceil(Math.max(shell.scrollWidth, shell.offsetWidth));
    const height = Math.ceil(Math.max(shell.scrollHeight, shell.offsetHeight));
    const pixelRatio = calculateExportPixelRatio(width, height);
    const { toBlob } = await import("html-to-image");
    const pngBlob = await toBlob(shell, {
      backgroundColor: "#ffffff",
      cacheBust: true,
      pixelRatio,
      width,
      height,
      filter: (node) =>
        !(node instanceof Element && node.matches(EXPORT_IGNORE_SELECTOR)),
    });
    if (!pngBlob) {
      throw new Error("Failed to create PNG blob");
    }
    return pngBlob;
  } finally {
    shell.remove();
  }
}

export async function renderFixedNodeToPngBlob(
  target: HTMLElement,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("PNG export is only available in the browser");
  }
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  await waitForLayout();

  const { toBlob } = await import("html-to-image");
  const pngBlob = await toBlob(target, {
    ...getFixedCanvasExportOptions(),
    cacheBust: true,
    filter: (node) =>
      !(node instanceof Element && node.matches(EXPORT_IGNORE_SELECTOR)),
  });
  if (!pngBlob) {
    throw new Error("Failed to render fixed share card PNG");
  }
  return pngBlob;
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === "undefined") {
    throw new Error("Downloads are only available in the browser");
  }

  const downloadAnchor = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  downloadAnchor.download = filename;
  downloadAnchor.href = objectUrl;
  downloadAnchor.hidden = true;
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

export async function exportNodeAsPng(
  target: HTMLElement,
  metadata: ExportCardMetadata,
): Promise<void> {
  const pngBlob = await renderNodeToPngBlob(target, metadata);
  downloadBlob(pngBlob, buildExportFilename(metadata));
}
