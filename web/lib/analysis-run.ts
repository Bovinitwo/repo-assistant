import type { RepoAnalysis } from "@/lib/api";

/**
 * Keep metadata tied to the run the user just started, while retaining the
 * most recent content for sections that a running or partial analysis has not
 * produced yet.
 */
export function composeActiveAnalysis(
  active: RepoAnalysis,
  composed: RepoAnalysis | null,
): RepoAnalysis {
  return {
    ...(composed || active),
    ...active,
    overview: active.overview ?? composed?.overview ?? null,
    domains: active.domains ?? composed?.domains ?? null,
    concepts: active.concepts ?? composed?.concepts ?? null,
    directories: active.directories ?? composed?.directories ?? null,
    flows: active.flows ?? composed?.flows ?? null,
  };
}

export interface AnalysisPollerOptions {
  analysisId: string;
  getAnalysis: (analysisId: string) => Promise<RepoAnalysis>;
  onUpdate: (analysis: RepoAnalysis) => void;
  intervalMs?: number;
  schedule?: (callback: () => void, delayMs: number) => unknown;
  cancel?: (handle: unknown) => void;
}

/** Prevent delayed requests from taking ownership after a newer run starts. */
export function createAnalysisRequestGate(): {
  next: () => () => boolean;
  invalidate: () => void;
} {
  let generation = 0;
  return {
    next() {
      const token = ++generation;
      return () => token === generation;
    },
    invalidate() {
      generation += 1;
    },
  };
}

/** Poll one concrete analysis run serially and ignore results after stop(). */
export function startAnalysisPoller(options: AnalysisPollerOptions): {
  stop: () => void;
} {
  const intervalMs = options.intervalMs ?? 1500;
  const schedule =
    options.schedule ??
    ((callback: () => void, delayMs: number) =>
      globalThis.setTimeout(callback, delayMs));
  const cancel =
    options.cancel ??
    ((handle: unknown) =>
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>));

  let stopped = false;
  let handle: unknown = null;

  function scheduleNext() {
    if (stopped) return;
    handle = schedule(() => {
      handle = null;
      void poll();
    }, intervalMs);
  }

  async function poll() {
    let active: RepoAnalysis;
    try {
      active = await options.getAnalysis(options.analysisId);
    } catch {
      scheduleNext();
      return;
    }

    if (stopped) return;
    options.onUpdate(active);
    if (active.status === "running" || active.status === "pending") {
      scheduleNext();
    }
  }

  scheduleNext();

  return {
    stop() {
      stopped = true;
      if (handle !== null) cancel(handle);
      handle = null;
    },
  };
}
