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
    };
    rows.set(key, {
      ...repo,
      issues: activity.issues,
      discussions: activity.discussions,
    });
  }
  return [...rows.values()];
};

export const filterContributionTypes = (
  rows: RepositoryRow[],
  selected: readonly ContributionType[],
) =>
  rows.filter((repo) =>
    selected.some((type) =>
      type === "prs" ? repo.mergedPRs > 0 : repo[type].length > 0,
    ),
  );
