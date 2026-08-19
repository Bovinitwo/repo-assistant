import assert from "node:assert/strict";
import test from "node:test";

import { updateRepository } from "../../web/lib/repo-update.ts";

const checkResult = {
  base_sha: "old-sha",
  remote_ref: "origin/main",
  remote_sha: "new-sha",
  commits: [],
};

test("does not sync when the repository is already up to date", async () => {
  let syncCalls = 0;

  const result = await updateRepository("repo-1", {
    checkUpdates: async () => ({ ...checkResult, new_commits: 0 }),
    sync: async () => {
      syncCalls += 1;
      throw new Error("sync should not run");
    },
  });

  assert.deepEqual(result, { status: "up-to-date" });
  assert.equal(syncCalls, 0);
});

test("syncs once and returns the applied change counts when updates exist", async () => {
  const calls: string[] = [];

  const result = await updateRepository("repo-1", {
    checkUpdates: async (repoId) => {
      calls.push(`check:${repoId}`);
      return { ...checkResult, new_commits: 3 };
    },
    sync: async (repoId) => {
      calls.push(`sync:${repoId}`);
      return {
        from_sha: "old-sha",
        to_sha: "new-sha",
        changed_files: ["a.ts", "b.ts"],
        commit_count: 3,
        synced_at: "2026-08-18T08:00:00Z",
      };
    },
  });

  assert.deepEqual(calls, ["check:repo-1", "sync:repo-1"]);
  assert.deepEqual(result, {
    status: "updated",
    commitCount: 3,
    changedFileCount: 2,
  });
});
