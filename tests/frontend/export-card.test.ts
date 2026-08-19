import assert from "node:assert/strict";
import test from "node:test";

import {
  buildExportFilename,
  calculateExportPixelRatio,
  getFixedCanvasExportOptions,
} from "../../web/lib/export-card.ts";

test("builds a privacy-safe stable PNG filename", () => {
  assert.equal(
    buildExportFilename({
      repoName: "Repo Assistant / 本地",
      branch: "feature/export cards",
      sectionSlug: "service domains",
      date: new Date("2026-08-17T12:00:00Z"),
    }),
    "repo-assistant-本地-feature-export-cards-service-domains-2026-08-17.png",
  );
});

test("uses the user's local calendar date in PNG filenames", () => {
  assert.equal(
    buildExportFilename({
      repoName: "repo",
      branch: "main",
      sectionSlug: "overview",
      date: new Date(2026, 7, 18, 0, 30),
    }),
    "repo-main-overview-2026-08-18.png",
  );
});

test("uses the preferred ratio for a normal card", () => {
  assert.equal(calculateExportPixelRatio(1200, 900), 3);
});

test("reduces the ratio so neither output axis exceeds 8192 pixels", () => {
  const ratio = calculateExportPixelRatio(4000, 3000);
  assert.equal(ratio, 8192 / 4000);
  assert.ok(4000 * ratio <= 8192);
  assert.ok(3000 * ratio <= 8192);
});

test("returns a positive ratio for an element larger than the canvas limit", () => {
  const ratio = calculateExportPixelRatio(10000, 12000);
  assert.ok(ratio > 0);
  assert.ok(12000 * ratio <= 8192);
});

test("rejects elements without measurable dimensions", () => {
  assert.throws(
    () => calculateExportPixelRatio(0, 900),
    /positive export dimensions/,
  );
});

test("exports share cards at their exact native 3:4 canvas size", () => {
  assert.deepEqual(getFixedCanvasExportOptions(), {
    width: 1242,
    height: 1660,
    pixelRatio: 1,
    backgroundColor: "#f7f3e9",
  });
});
