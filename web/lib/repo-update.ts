export interface RepositoryUpdateDependencies {
  checkUpdates: (repoId: string) => Promise<{ new_commits: number }>;
  sync: (repoId: string) => Promise<{
    commit_count: number;
    changed_files: string[];
  }>;
}

export type RepositoryUpdateResult =
  | { status: "up-to-date" }
  | {
      status: "updated";
      commitCount: number;
      changedFileCount: number;
    };

export async function updateRepository(
  repoId: string,
  dependencies: RepositoryUpdateDependencies,
): Promise<RepositoryUpdateResult> {
  const available = await dependencies.checkUpdates(repoId);
  if (available.new_commits === 0) {
    return { status: "up-to-date" };
  }

  const synced = await dependencies.sync(repoId);
  return {
    status: "updated",
    commitCount: synced.commit_count,
    changedFileCount: synced.changed_files.length,
  };
}
