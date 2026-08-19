import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { RepoAnalysis } from "../../web/lib/api.ts";
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_KEYS,
  SHARE_CARD_WIDTH,
  buildShareDeckModel,
} from "../../web/lib/share-deck.ts";

function analysisFixture(): RepoAnalysis {
  return {
    id: "analysis-1",
    repo_id: "repo-1",
    analyzed_sha: "abc123",
    analyzed_branch: "main",
    agent_id: "codex",
    agent_session_id: null,
    status: "succeeded",
    overview: {
      pitch: "一个把训练请求编排成可恢复工作流的平台。",
      core_narrative:
        "用户从控制台提交任务，任务管理服务负责调度工作流，最终把状态与产物写入存储。",
      mental_model: ["控制面负责协调，运行时负责执行。"],
      reading_order: ["先读任务入口", "再读工作流状态机"],
      one_gotcha: ["任务状态通过事件回放恢复。"],
    },
    domains: {
      domains: [
        {
          id: "web",
          name: "网页控制台",
          layer: "接入层",
          purpose: "接收用户请求并转发给后端服务。",
          paths: ["components/web"],
          key_files: ["components/web/server.py"],
          entry_point: "components/web/server.py",
        },
        {
          id: "task",
          name: "任务管理",
          layer: "业务层",
          purpose: "创建任务并编排整个训练工作流。",
          paths: ["components/task_manager"],
          key_files: ["components/task_manager/app.py"],
          entry_point: "components/task_manager/app.py",
          if_removed: "训练、评测和证明流程都无法启动。",
        },
        {
          id: "workflow",
          name: "工作流引擎",
          layer: "业务层",
          purpose: "运行状态机并恢复失败步骤。",
          paths: ["components/workflow"],
          key_files: ["components/workflow/runner.py"],
          entry_point: "components/workflow/runner.py",
        },
        {
          id: "runtime",
          name: "Runtime 连接器",
          layer: "基础设施",
          purpose: "把统一任务协议适配到具体 Agent Runtime。",
          paths: ["components/runtime"],
          key_files: ["components/runtime/connector.py"],
        },
        {
          id: "storage",
          name: "存储层",
          layer: "基础设施",
          purpose: "保存任务、事件和产物。",
          paths: ["components/storage"],
          key_files: ["components/storage/repository.py"],
          if_removed: "服务重启后状态归零。",
        },
      ],
      edges: [
        { from: "web", to: "task", kind: "uses", reason: "提交任务" },
        { from: "task", to: "workflow", kind: "orchestrates", reason: "启动流程" },
        { from: "task", to: "runtime", kind: "uses", reason: "执行任务" },
        { from: "task", to: "storage", kind: "uses", reason: "持久化" },
        { from: "workflow", to: "storage", kind: "uses", reason: "记录事件" },
      ],
    },
    directories: {
      directories: [
        {
          path: "components/task_manager",
          name: "任务管理",
          role: "业务入口",
          purpose: "理解任务如何创建和调度。",
        },
        {
          path: "components/workflow",
          name: "工作流",
          role: "流程核心",
          purpose: "理解状态机和失败恢复。",
        },
        {
          path: "components/runtime",
          name: "运行时适配",
          role: "协议边界",
          purpose: "理解平台如何接入不同 Runtime。",
        },
      ],
    },
    concepts: {
      concepts: [
        {
          name: "TaskStateMachine",
          zh_name: "任务状态机",
          kind: "Service",
          file: "components/workflow/state.py",
          purpose: "控制任务状态迁移。",
          without_it: "失败任务无法可靠恢复。",
        },
      ],
    },
    flows: {
      flows: [
        {
          id: "training",
          name: "训练任务提交与执行",
          purpose: "把一次 HTTP 请求变成可恢复的后台工作流。",
          nodes: Array.from({ length: 10 }, (_, index) => ({
            id: `n${index + 1}`,
            kind:
              index === 0
                ? "input"
                : index === 7
                  ? "storage"
                  : index === 9
                    ? "output"
                    : "process",
            label: `步骤 ${index + 1}`,
            detail: `处理第 ${index + 1} 步`,
            decides: index === 3 || index === 5 ? `决策 ${index + 1}` : undefined,
          })),
          edges: Array.from({ length: 9 }, (_, index) => ({
            from: `n${index + 1}`,
            to: `n${index + 2}`,
            data: `数据 ${index + 1}`,
          })),
        },
      ],
    },
    error: null,
    started_at: "2026-08-18T00:00:00Z",
    ended_at: "2026-08-18T00:05:00Z",
  };
}

test("defines a native 3:4 share canvas and fixed nine-page order", () => {
  assert.equal(SHARE_CARD_WIDTH, 1242);
  assert.equal(SHARE_CARD_HEIGHT, 1660);
  assert.deepEqual(SHARE_CARD_KEYS, [
    "cover",
    "problem",
    "system",
    "key-idea",
    "boundaries",
    "flow",
    "reading",
    "findings",
    "summary",
  ]);
});

test("builds the complete story deck from existing analysis evidence", () => {
  const model = buildShareDeckModel({
    repoName: "evolution",
    locale: "zh",
    analysis: analysisFixture(),
  });

  assert.equal(model.repoName, "evolution");
  assert.deepEqual(
    model.cards.map((card) => card.key),
    SHARE_CARD_KEYS,
  );

  const system = model.cards.find((card) => card.key === "system");
  assert.ok(system && system.key === "system");
  assert.deepEqual(
    system.layers.map((layer) => layer.name),
    ["接入层", "业务层", "基础设施"],
  );
  assert.ok(system.layers.every((layer) => layer.domains.length >= 1));

  const idea = model.cards.find((card) => card.key === "key-idea");
  assert.ok(idea && idea.key === "key-idea");
  assert.equal(idea.domain.name, "任务管理");
  assert.equal(idea.domain.connections, 4);
  assert.equal(idea.domain.impact, "训练、评测和证明流程都无法启动。");
});

test("condenses a long golden flow and makes omissions explicit", () => {
  const model = buildShareDeckModel({
    repoName: "evolution",
    locale: "zh",
    analysis: analysisFixture(),
  });
  const flow = model.cards.find((card) => card.key === "flow");
  assert.ok(flow && flow.key === "flow");
  assert.equal(flow.steps.length, 7);
  assert.equal(flow.omittedCount, 3);
  assert.equal(flow.steps[0].label, "步骤 1");
  assert.equal(flow.steps.at(-1)?.label, "步骤 10");
  assert.ok(flow.steps.some((step) => step.decision === "决策 4"));
  assert.ok(flow.steps.some((step) => step.kind === "storage"));
});

test("limits reading stops and findings to phone-readable evidence", () => {
  const fixture = analysisFixture();
  fixture.overview!.one_gotcha = ["坑一", "坑二", "坑三", "坑四"];
  const model = buildShareDeckModel({
    repoName: "evolution",
    locale: "zh",
    analysis: fixture,
  });

  const reading = model.cards.find((card) => card.key === "reading");
  assert.ok(reading && reading.key === "reading");
  assert.equal(reading.stops.length, 3);
  assert.ok(reading.stops.every((stop) => !stop.path.startsWith("/")));

  const findings = model.cards.find((card) => card.key === "findings");
  assert.ok(findings && findings.key === "findings");
  assert.equal(findings.items.length, 3);
  assert.deepEqual(findings.items, ["坑一", "坑二", "坑三"]);
});

test("uses sparse supplied fields instead of fabricated popularity claims", () => {
  const fixture = analysisFixture();
  fixture.overview = {};
  fixture.domains!.domains.forEach((domain) => {
    delete domain.if_removed;
    delete domain.entry_point;
  });
  fixture.concepts!.concepts = [];

  const model = buildShareDeckModel({
    repoName: "private-repo",
    locale: "en",
    analysis: fixture,
  });
  const serialized = JSON.stringify(model);
  assert.doesNotMatch(serialized, /\bstars?\b|popular|trending|benchmark/i);

  const findings = model.cards.find((card) => card.key === "findings");
  assert.ok(findings && findings.key === "findings");
  const suppliedPurposes = new Set(
    fixture.domains!.domains.map((domain) => domain.purpose),
  );
  assert.ok(findings.items.every((item) => suppliedPurposes.has(item)));
});

test("keeps all share-card typography at least 28 pixels", () => {
  const source = readFileSync(
    new URL(
      "../../web/components/share-cards/share-card-deck.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  const pixelSizes = Array.from(source.matchAll(/text-\[(\d+)px\]/g), (match) =>
    Number(match[1]),
  );
  assert.ok(pixelSizes.length > 0);
  assert.ok(pixelSizes.every((size) => size >= 28));
});
