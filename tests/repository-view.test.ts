import { describe, expect, it } from "vitest";
import {
  activityRows,
  activityUrl,
  filterContributionType,
  repositoryLanguageCounts,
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
  it("uses activity metadata for repositories outside the ranked PR snapshot, including zero stars", () => {
    const details = {
      stars: 0,
      language: "Rust",
      description: "Distributed database",
      topics: ["storage"],
      license: "MIT",
      homepage: "https://example.org/",
      forks: 3,
      archived: false,
      pushedAt: "2026-01-02T03:04:05Z",
    };
    const rows = repositoryRows({
      ...profile,
      activity: [
        {
          name: "OWNER/beta",
          issues: [3, 2],
          discussions: [4],
          metadata: details,
        },
        {
          name: "other/issue-only",
          issues: [7],
          discussions: [],
          metadata: details,
        },
        {
          name: "other/discussion-only",
          issues: [],
          discussions: [8],
          metadata: { ...details, stars: 25 },
        },
      ],
    });
    expect(rows[0]).toEqual({
      ...profile.repositories[0],
      issues: [3, 2],
      discussions: [4],
    });
    expect(rows[2]).toEqual({
      name: "other/issue-only",
      mergedPRs: 0,
      issues: [7],
      discussions: [],
      ...details,
    });
    expect(rows[3]).toMatchObject({
      name: "other/discussion-only",
      stars: 25,
      language: "Rust",
    });
    expect(names(filterContributionType(rows, "prs"))).toEqual([
      "owner/Beta",
      "owner/pr-only",
    ]);
    const find = createRepositorySearch(filterContributionType(rows, "issues"));
    expect(names(find("storage", ["Rust"]))).toEqual(["other/issue-only"]);
    expect(names(find("MIT", ["Rust"]))).toEqual(["other/issue-only"]);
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
  it("counts repositories per language in alphabetical order for each contribution type", () => {
    const rows = repositoryRows({
      ...profile,
      repositories: [
        ...profile.repositories,
        { ...profile.repositories[0], name: "owner/another", mergedPRs: 1 },
      ],
    });
    expect([
      ...repositoryLanguageCounts(filterContributionType(rows, "prs")),
    ]).toEqual([
      ["Go", 1],
      ["TypeScript", 2],
    ]);
    expect([
      ...repositoryLanguageCounts(filterContributionType(rows, "issues")),
    ]).toEqual([["TypeScript", 1]]);
    expect([
      ...repositoryLanguageCounts(filterContributionType(rows, "discussions")),
    ]).toEqual([["TypeScript", 1]]);
    expect([...repositoryLanguageCounts([])]).toEqual([]);
    expect([...repositoryLanguageCounts([{ language: null }])]).toEqual([]);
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
