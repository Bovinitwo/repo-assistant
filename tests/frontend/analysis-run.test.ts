import assert from "node:assert/strict";
import test from "node:test";

import type { RepoAnalysis } from "../../web/lib/api.ts";
import {
  composeActiveAnalysis,
  createAnalysisRequestGate,
  startAnalysisPoller,
} from "../../web/lib/analysis-run.ts";

function analysis(
  overrides: Partial<RepoAnalysis> & Pick<RepoAnalysis, "id" | "status" | "started_at">,
): RepoAnalysis {
  return {
    repo_id: "repo-1",
    analyzed_sha: "abc123",
    analyzed_branch: "master",
    agent_id: "codex",
    agent_session_id: "session-1",
    overview: null,
    domains: null,
    concepts: null,
    directories: null,
    flows: null,
    error: null,
    ended_at: null,
    ...overrides,
  };
}

test("keeps the active run metadata when the composed endpoint is still stale", () => {
  const oldOverview = { pitch: "Yesterday's architecture" };
  const stale = analysis({
    id: "old-analysis",
    status: "succeeded",
    started_at: "2026-08-17T08:00:00Z",
    ended_at: "2026-08-17T08:05:00Z",
    overview: oldOverview,
  });
  const active = analysis({
    id: "new-analysis",
    status: "running",
    started_at: "2026-08-18T08:00:00Z",
    agent_session_id: "new-session",
  });

  const displayed = composeActiveAnalysis(active, stale);

  assert.equal(displayed.id, "new-analysis");
  assert.equal(displayed.status, "running");
  assert.equal(displayed.started_at, "2026-08-18T08:00:00Z");
  assert.equal(displayed.agent_session_id, "new-session");
  assert.deepEqual(displayed.overview, oldOverview);
});

test("uses regenerated sections from the active run when it finishes", () => {
  const stale = analysis({
    id: "old-analysis",
    status: "succeeded",
    started_at: "2026-08-17T08:00:00Z",
    overview: { pitch: "Old" },
    concepts: { concepts: [] },
  });
  const active = analysis({
    id: "new-analysis",
    status: "succeeded",
    started_at: "2026-08-18T08:00:00Z",
    ended_at: "2026-08-18T08:05:00Z",
    overview: { pitch: "New" },
  });

  const displayed = composeActiveAnalysis(active, stale);

  assert.deepEqual(displayed.overview, { pitch: "New" });
  assert.deepEqual(displayed.concepts, { concepts: [] });
  assert.equal(displayed.ended_at, "2026-08-18T08:05:00Z");
});

test("retains composed sections when the active run is cancelled", () => {
  const stale = analysis({
    id: "old-analysis",
    status: "succeeded",
    started_at: "2026-08-17T08:00:00Z",
    overview: { pitch: "Still visible" },
  });
  const cancelled = analysis({
    id: "new-analysis",
    status: "failed",
    started_at: "2026-08-18T08:00:00Z",
    ended_at: "2026-08-18T08:01:00Z",
    error: "Analysis cancelled",
  });

  const displayed = composeActiveAnalysis(cancelled, stale);

  assert.equal(displayed.id, "new-analysis");
  assert.equal(displayed.status, "failed");
  assert.equal(displayed.error, "Analysis cancelled");
  assert.deepEqual(displayed.overview, { pitch: "Still visible" });
});

test("invalidates a delayed load when a newer analysis request takes ownership", () => {
  const gate = createAnalysisRequestGate();
  const firstRequestIsCurrent = gate.next();
  const secondRequestIsCurrent = gate.next();

  assert.equal(firstRequestIsCurrent(), false);
  assert.equal(secondRequestIsCurrent(), true);

  gate.invalidate();
  assert.equal(secondRequestIsCurrent(), false);
});

function flushAsyncWork(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

test("polls the requested analysis id and stops on that run's terminal state", async () => {
  const scheduled: Array<() => void> = [];
  const requestedIds: string[] = [];
  const updates: RepoAnalysis[] = [];
  const current = analysis({
    id: "new-analysis",
    status: "succeeded",
    started_at: "2026-08-18T08:00:00Z",
    ended_at: "2026-08-18T08:05:00Z",
  });

  startAnalysisPoller({
    analysisId: "new-analysis",
    getAnalysis: async (id) => {
      requestedIds.push(id);
      return current;
    },
    onUpdate: (value) => updates.push(value),
    schedule: (callback) => {
      scheduled.push(callback);
      return callback;
    },
    cancel: () => {},
  });

  assert.equal(scheduled.length, 1);
  scheduled.shift()?.();
  await flushAsyncWork();

  assert.deepEqual(requestedIds, ["new-analysis"]);
  assert.deepEqual(updates.map((value) => value.id), ["new-analysis"]);
  assert.equal(scheduled.length, 0);
});

test("ignores an in-flight result after its poller is stopped", async () => {
  const scheduled: Array<() => void> = [];
  const updates: RepoAnalysis[] = [];
  let resolveRequest!: (value: RepoAnalysis) => void;
  const pending = new Promise<RepoAnalysis>((resolve) => {
    resolveRequest = resolve;
  });

  const poller = startAnalysisPoller({
    analysisId: "old-run",
    getAnalysis: async () => pending,
    onUpdate: (value) => updates.push(value),
    schedule: (callback) => {
      scheduled.push(callback);
      return callback;
    },
    cancel: () => {},
  });

  scheduled.shift()?.();
  poller.stop();
  resolveRequest(
    analysis({
      id: "old-run",
      status: "running",
      started_at: "2026-08-17T08:00:00Z",
    }),
  );
  await flushAsyncWork();

  assert.deepEqual(updates, []);
  assert.equal(scheduled.length, 0);
});
