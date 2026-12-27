import type { GitHubClient } from "./github.ts";
import type { Activity, Config, PullRequest, Repository } from "./schemas.ts";

type ActivityKind = "issues" | "discussions";
type ActivityEntry = Omit<Activity[number], "metadata">;
export type CollectedActivity = (ActivityEntry & { repository: Repository })[];

type ActivityCounts = { issues: number; discussions: number };
type RequestProgress = { current: number; total: number; name: string };
export type ActivityRepositoryProgress =
  | (ActivityCounts & { kind: "skipped"; name: string; reason: string })
  | (RequestProgress & { kind: "started" })
  | (RequestProgress & { kind: "failed"; elapsedMs: number })
  | (RequestProgress &
      ActivityCounts & {
        kind: "completed";
        elapsedMs: number;
        repository: Repository;
        reason: string | undefined;
      });

const activityCounts = (group: ActivityEntry): ActivityCounts => ({
  issues: group.issues.length,
  discussions: group.discussions.length,
});

// Other activity is independent of PR thresholds, rankings and repository tiers.
export const collectActivity = async (
  config: Config,
  client: Pick<
    GitHubClient,
    "searchIssues" | "searchDiscussions" | "repository"
  >,
  onSearch?: (kind: ActivityKind) => void,
  onRepository?: (progress: ActivityRepositoryProgress) => void,
): Promise<CollectedActivity> => {
  const owners = new Set(
    config.excludeOwners.map((name) => name.toLowerCase()),
  );
  const excluded = new Set(
    config.excludeRepositories.map((name) => name.toLowerCase()),
  );
  const exclusionReason = (name: string) => {
    const key = name.toLowerCase();
    const owner = key.split("/")[0];
    if (owner === config.username.toLowerCase()) {
      return "own repository";
    }
    if (owners.has(owner)) {
      return "excluded owner";
    }
    if (excluded.has(key)) {
      return "excluded repository";
    }
    return undefined;
  };
  const groups = new Map<string, ActivityEntry>();
  const add = (items: PullRequest[], kind: ActivityKind) => {
    for (const { repository_url: name, number } of items) {
      const key = name.toLowerCase();
      const group = groups.get(key) ?? { name, issues: [], discussions: [] };
      group[kind].push(number);
      groups.set(key, group);
    }
  };
  onSearch?.("issues");
  add(await client.searchIssues(config.username), "issues");
  onSearch?.("discussions");
  add(await client.searchDiscussions(config.username), "discussions");

  // Recheck visibility and exclusions after resolving renamed repositories.
  const canonical = new Map<string, CollectedActivity[number]>();
  const candidates = [...groups.values()].filter((group) => {
    const reason = exclusionReason(group.name);
    if (reason === undefined) {
      return true;
    }
    onRepository?.({
      kind: "skipped",
      name: group.name,
      reason,
      ...activityCounts(group),
    });
    return false;
  });
  for (const [index, group] of candidates.entries()) {
    const progress = {
      current: index + 1,
      total: candidates.length,
      name: group.name,
    };
    onRepository?.({ kind: "started", ...progress });
    const started = performance.now();
    const repo = await client.repository(group.name).catch((error: unknown) => {
      onRepository?.({
        kind: "failed",
        ...progress,
        elapsedMs: performance.now() - started,
      });
      throw error;
    });
    const elapsedMs = performance.now() - started;
    const reason =
      repo.private || repo.visibility !== "public"
        ? "not public"
        : exclusionReason(repo.full_name);
    if (reason !== undefined) {
      onRepository?.({
        kind: "completed",
        ...progress,
        elapsedMs,
        repository: repo,
        reason,
        ...activityCounts(group),
      });
      continue;
    }
    const key = repo.full_name.toLowerCase();
    const existing = canonical.get(key) ?? {
      name: repo.full_name,
      repository: repo,
      issues: [],
      discussions: [],
    };
    existing.issues = [...new Set([...existing.issues, ...group.issues])].sort(
      (a, b) => b - a,
    );
    existing.discussions = [
      ...new Set([...existing.discussions, ...group.discussions]),
    ].sort((a, b) => b - a);
    canonical.set(key, existing);
    onRepository?.({
      kind: "completed",
      ...progress,
      elapsedMs,
      repository: repo,
      reason,
      ...activityCounts(existing),
    });
  }
  return [...canonical.values()].sort(
    (a, b) =>
      b.issues.length +
        b.discussions.length -
        a.issues.length -
        a.discussions.length || a.name.localeCompare(b.name),
  );
};
