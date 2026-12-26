import { describe, expect, it } from "vitest";
import {
  filterContributionTypes,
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

describe("Unified contribution rows", () => {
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
  it("ORs independent type selections, includes each repository once, and handles no selection", () => {
    const rows = repositoryRows(profile);
    expect(names(filterContributionTypes(rows, ["prs"]))).toEqual([
      "owner/Beta",
      "owner/pr-only",
    ]);
    expect(names(filterContributionTypes(rows, ["issues"]))).toEqual([
      "owner/Beta",
      "other/issue-only",
    ]);
    expect(names(filterContributionTypes(rows, ["discussions"]))).toEqual([
      "owner/Beta",
      "other/discussion-only",
    ]);
    expect(names(filterContributionTypes(rows, ["prs", "issues"]))).toEqual([
      "owner/Beta",
      "owner/pr-only",
      "other/issue-only",
    ]);
    expect(
      names(filterContributionTypes(rows, ["issues", "discussions"])),
    ).toEqual(["owner/Beta", "other/issue-only", "other/discussion-only"]);
    expect(
      filterContributionTypes(rows, ["prs", "issues", "discussions"]),
    ).toEqual(rows);
    expect(filterContributionTypes(rows, [])).toEqual([]);
  });
  it("searches the selected rows with the existing language and relevance filters", () => {
    const find = createRepositorySearch(
      filterContributionTypes(repositoryRows(profile), [
        "issues",
        "discussions",
      ]),
    );
    expect(names(find("issue-only", []))).toEqual(["other/issue-only"]);
    expect(names(find("database", ["TypeScript"]))).toEqual(["owner/Beta"]);
    expect(find("issue-only", ["TypeScript"])).toEqual([]);
    expect(find("pr-only", [])).toEqual([]);
  });
});
