import type { GitHubClient } from "./github.ts";
import type { Activity, Config, PullRequest, Repository } from "./schemas.ts";

type ActivityKind = "issues" | "discussions";
type ActivityEntry = Omit<Activity[number], "metadata">;
export type CollectedActivity = (ActivityEntry & { repository: Repository })[];

// Other activity is independent of PR thresholds, rankings and repository tiers.
export const collectActivity = async (
  config: Config,
  client: Pick<
    GitHubClient,
    "searchIssues" | "searchDiscussions" | "repository"
  >,
  onSearch?: (kind: ActivityKind) => void,
): Promise<CollectedActivity> => {
  const owners = new Set(
    [config.username, ...config.excludeOwners].map((name) =>
      name.toLowerCase(),
    ),
  );
  const excluded = new Set(
    config.excludeRepositories.map((name) => name.toLowerCase()),
  );
  const allowed = (name: string) => {
    const key = name.toLowerCase();
    return !owners.has(key.split("/")[0]) && !excluded.has(key);
  };
  const groups = new Map<string, ActivityEntry>();
  const add = (items: PullRequest[], kind: ActivityKind) => {
    for (const { repository_url: name, number } of items) {
      if (!allowed(name)) {
        continue;
      }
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
  for (const group of groups.values()) {
    const repo = await client.repository(group.name);
    if (
      repo.private ||
      repo.visibility !== "public" ||
      !allowed(repo.full_name)
    ) {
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
  }
  return [...canonical.values()].sort(
    (a, b) =>
      b.issues.length +
        b.discussions.length -
        a.issues.length -
        a.discussions.length || a.name.localeCompare(b.name),
  );
};
