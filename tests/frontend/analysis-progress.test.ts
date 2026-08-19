import assert from "node:assert/strict";
import test from "node:test";

import {
  deriveAnalysisProgress,
  deriveAnalysisTokenUsage,
} from "../../web/lib/analysis-progress.ts";

test("keeps echoed closed prompt examples from completing progress", () => {
  const text = '<ANALYSIS>{"overview":{},"domains":[],"concepts":[],"directories":[],"flows":[]}</ANALYSIS> tool output';
  const progress = deriveAnalysisProgress({ text, elapsedSeconds: 12, done: false });
  assert.equal(progress.stage, 2);
  assert.ok(progress.percent < 50);
});

test("advances through the newest open analysis block", () => {
  const text = 'prompt <ANALYSIS>{}</ANALYSIS>\nanswer <ANALYSIS>{"overview":{},"domains":[],"concepts":[';
  const progress = deriveAnalysisProgress({ text, elapsedSeconds: 80, done: false });
  assert.equal(progress.stage, 3);
});

test("uses the furthest section marker in an open analysis block", () => {
  const text = '<ANALYSIS>{"domains":[],"concepts":[],"directories":[';
  const progress = deriveAnalysisProgress({ text, elapsedSeconds: 80, done: false });
  assert.equal(progress.stage, 4);
});

test("marks every stage complete only when analysis is done", () => {
  const progress = deriveAnalysisProgress({ text: "", elapsedSeconds: 5, done: true });
  assert.deepEqual(progress, { stage: 5, percent: 100 });
});

test("counts pre-result activity as input and open result text as output", () => {
  const usage = deriveAnalysisTokenUsage({
    text: `read files and tool output <ANALYSIS>${"result ".repeat(20)}`,
    toolResultChars: 80,
    done: false,
  });
  assert.ok(usage.inputTokens > 0);
  assert.ok(usage.outputTokens > 0);
  assert.equal(usage.exact, false);
});

test("does not mistake a closed echoed prompt example for live output", () => {
  const usage = deriveAnalysisTokenUsage({
    text: '<ANALYSIS>{"overview":"..."}</ANALYSIS> reading repository files',
    toolResultChars: 0,
    done: false,
  });
  assert.equal(usage.outputTokens, 0);
  assert.ok(usage.inputTokens > 0);
});

test("calibrates estimates to a final CLI token total", () => {
  const usage = deriveAnalysisTokenUsage({
    text: `tool activity <ANALYSIS>${"answer ".repeat(20)}</ANALYSIS>tokens used 1,000`,
    toolResultChars: 100,
    done: true,
  });
  assert.equal(usage.inputTokens + usage.outputTokens, 1000);
  assert.equal(usage.exact, true);
});
