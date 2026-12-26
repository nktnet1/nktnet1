import type { Profile } from "./schemas.ts";

type ProfileRepository = Profile["repositories"][number];
export type RepositoryRow = Omit<ProfileRepository, "stars"> & {
  stars?: number;
  issues: number[];
  discussions: number[];
};

export const contributionTypes = ["prs", "issues", "discussions"] as const;
export type ContributionType = (typeof contributionTypes)[number];

// The ranked PR list remains the authoritative source of PR counts and order.
export const repositoryRows = (profile: Profile): RepositoryRow[] => {
  const rows = new Map<string, RepositoryRow>(
    profile.repositories.map((repo) => [
      repo.name.toLowerCase(),
      { ...repo, issues: [], discussions: [] },
    ]),
  );
  for (const activity of profile.activity ?? []) {
    const key = activity.name.toLowerCase();
    const repo = rows.get(key) ?? {
      name: activity.name,
      mergedPRs: 0,
      language: null,
      description: null,
      topics: [],
      ...activity.metadata,
    };
    rows.set(key, {
      ...repo,
      issues: activity.issues,
      discussions: activity.discussions,
    });
  }
  return [...rows.values()];
};

// Count repositories, not contributions, before applying any search or filters.
export const repositoryLanguageCounts = (
  rows: readonly Pick<RepositoryRow, "language">[],
): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();
  for (const { language } of rows) {
    if (language !== null) {
      counts.set(language, (counts.get(language) ?? 0) + 1);
    }
  }
  return new Map([...counts].sort(([a], [b]) => a.localeCompare(b)));
};

export type ActivityKind = Exclude<ContributionType, "prs">;

// Each activity view has its own ordering, independent of the PR ranking.
export const activityRows = <
  Row extends { name: string } & Record<ActivityKind, number[]>,
>(
  rows: readonly Row[],
  kind: ActivityKind,
): Row[] =>
  rows
    .filter((repo) => repo[kind].length > 0)
    .sort(
      (a, b) => b[kind].length - a[kind].length || a.name.localeCompare(b.name),
    );

export const filterContributionType = (
  rows: RepositoryRow[],
  type: ContributionType,
) =>
  type === "prs"
    ? rows.filter((repo) => repo.mergedPRs > 0)
    : activityRows(rows, type);

export const activityUrl = (
  name: string,
  username: string,
  kind: ActivityKind,
) => {
  const author = `author:${username}`;
  const query =
    kind === "issues"
      ? new URLSearchParams({ q: `is:issue ${author}` })
      : new URLSearchParams({ discussions_q: author });
  return `https://github.com/${name}/${kind}?${query}`;
};
