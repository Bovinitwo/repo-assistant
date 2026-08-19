import assert from "node:assert/strict";
import test from "node:test";

import { deriveArchitectureInsights } from "../../web/lib/architecture-insights.ts";

const domains = [
  {
    id: "web",
    name: "Web Console",
    purpose: "Accepts user requests and presents progress.",
    layer: "Interface",
    paths: ["web/"],
    key_files: ["web/app.tsx"],
    entry_point: "web/app.tsx",
  },
  {
    id: "core",
    name: "Task Core",
    purpose: "Owns workflow state and business decisions.",
    layer: "Domain",
    paths: ["core/"],
    key_files: ["core/task.ts"],
    entry_point: "core/task.ts",
    if_removed: "Tasks can no longer make progress.",
  },
  {
    id: "store",
    name: "Event Store",
    purpose: "Persists workflow events for replay.",
    layer: "Infrastructure",
    paths: ["store/"],
    key_files: ["store/events.ts"],
    if_removed: "Workflow state can no longer be recovered.",
  },
];

const edges = [
  { from: "web", to: "core", kind: "calls", reason: "submit tasks" },
  { from: "core", to: "store", kind: "writes", reason: "append events" },
];

test("derives shape and ranks dependency centers deterministically", () => {
  const result = deriveArchitectureInsights(domains, edges);

  assert.deepEqual(result.shape, {
    domainCount: 3,
    layerCount: 3,
    edgeCount: 2,
    layers: ["Interface", "Domain", "Infrastructure"],
  });
  assert.deepEqual(
    result.centers.map(({ id, connections }) => ({ id, connections })),
    [
      { id: "core", connections: 2 },
      { id: "web", connections: 1 },
      { id: "store", connections: 1 },
    ],
  );
});

test("keeps evidence-backed boundaries, impacts, and reading entry points", () => {
  const result = deriveArchitectureInsights(domains, edges);

  assert.equal(result.boundaries.length, 3);
  assert.equal(result.boundaries[0].purpose, domains[0].purpose);
  assert.equal(result.centers[0].impact, domains[1].if_removed);
  assert.equal(result.centers[1].impact, undefined);
  assert.deepEqual(result.entryPoints, [
    { domain: "Task Core", path: "core/task.ts" },
    { domain: "Web Console", path: "web/app.tsx" },
  ]);
});

test("returns an empty evidence model for empty analysis", () => {
  assert.deepEqual(deriveArchitectureInsights([], []), {
    shape: {
      domainCount: 0,
      layerCount: 0,
      edgeCount: 0,
      layers: [],
    },
    boundaries: [],
    centers: [],
    entryPoints: [],
  });
});
