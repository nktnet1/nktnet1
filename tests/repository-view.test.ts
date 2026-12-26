import { describe, expect, it } from "vitest";
import {
  activityRows,
  activityUrl,
  filterContributionType,
  repositoryRows,
} from "../src/repository-view.ts";
import type { Profile } from "../src/schemas.ts";
import { createRepositorySearch } from "../src/search.ts";

const profile: Profile = {
  username: "example",
  repositories: [
    {
      name: "owner/Beta",
      stars: 100,
      mergedPRs: 5,
      language: "TypeScript",
      description: "Database scheduling",
      topics: ["database"],
    },
    {
      name: "owner/pr-only",
      stars: 10,
      mergedPRs: 2,
      language: "Go",
      description: null,
      topics: [],
    },
  ],
  activity: [
    { name: "OWNER/beta", issues: [3, 2], discussions: [4] },
    { name: "other/issue-only", issues: [7], discussions: [] },
    { name: "other/discussion-only", issues: [], discussions: [8] },
  ],
};
const names = (rows: ReturnType<typeof repositoryRows>) =>
  rows.map((repo) => repo.name);

describe("Separate contribution rows", () => {
  it("joins repositories case-insensitively without changing PR order or inventing missing metadata", () => {
    expect(repositoryRows(profile)).toEqual([
      { ...profile.repositories[0], issues: [3, 2], discussions: [4] },
      { ...profile.repositories[1], issues: [], discussions: [] },
      {
        name: "other/issue-only",
        mergedPRs: 0,
        issues: [7],
        discussions: [],
        language: null,
        description: null,
        topics: [],
      },
      {
        name: "other/discussion-only",
        mergedPRs: 0,
        issues: [],
        discussions: [8],
        language: null,
        description: null,
        topics: [],
      },
    ]);
    expect(repositoryRows({ ...profile, activity: undefined })).toEqual(
      profile.repositories.map((repo) => ({
        ...repo,
        issues: [],
        discussions: [],
      })),
    );
    expect(
      repositoryRows({ ...profile, repositories: [], activity: [] }),
    ).toEqual([]);
  });
  it("keeps each table separate and preserves PR ranking", () => {
    const rows = repositoryRows(profile);
    expect(names(filterContributionType(rows, "prs"))).toEqual([
      "owner/Beta",
      "owner/pr-only",
    ]);
    expect(names(filterContributionType(rows, "issues"))).toEqual([
      "owner/Beta",
      "other/issue-only",
    ]);
    expect(names(filterContributionType(rows, "discussions"))).toEqual([
      "other/discussion-only",
      "owner/Beta",
    ]);
    expect(filterContributionType([], "prs")).toEqual([]);
    expect(filterContributionType([], "issues")).toEqual([]);
  });
  it("orders each activity by its own count, then name, without mutating the input", () => {
    const activity = [
      { name: "owner/zeta", issues: [1, 2], discussions: [1, 2, 3] },
      { name: "owner/alpha", issues: [1, 2], discussions: [1] },
      { name: "owner/beta", issues: [1], discussions: [1, 2] },
    ];
    expect(activityRows(activity, "issues").map((repo) => repo.name)).toEqual([
      "owner/alpha",
      "owner/zeta",
      "owner/beta",
    ]);
    expect(
      activityRows(activity, "discussions").map((repo) => repo.name),
    ).toEqual(["owner/zeta", "owner/beta", "owner/alpha"]);
    expect(activity.map((repo) => repo.name)).toEqual([
      "owner/zeta",
      "owner/alpha",
      "owner/beta",
    ]);
  });
  it("links to author-filtered GitHub lists, not individual items", () => {
    expect(activityUrl("owner/repo", "example", "issues")).toBe(
      "https://github.com/owner/repo/issues?q=is%3Aissue+author%3Aexample",
    );
    expect(activityUrl("owner/repo", "example", "discussions")).toBe(
      "https://github.com/owner/repo/discussions?discussions_q=author%3Aexample",
    );
  });
  it("searches only the active table using existing language and relevance filters", () => {
    const find = createRepositorySearch(
      filterContributionType(repositoryRows(profile), "issues"),
    );
    expect(names(find("issue-only", []))).toEqual(["other/issue-only"]);
    expect(names(find("database", ["TypeScript"]))).toEqual(["owner/Beta"]);
    expect(find("issue-only", ["TypeScript"])).toEqual([]);
    expect(find("pr-only", [])).toEqual([]);
    expect(find("discussion-only", [])).toEqual([]);
  });
});
