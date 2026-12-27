import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";
import { collect } from "../src/contributions.ts";
import { ConfigSchema, type Repository } from "../src/schemas.ts";

const item = (repository_url: string, number: number) => ({
  repository_url,
  number,
});
const repository = (
  name: string,
  overrides: Partial<Repository> = {},
): Repository => ({
  full_name: name,
  private: false,
  visibility: "public",
  description: null,
  stargazers_count: 0,
  language: null,
  topics: [],
  ...overrides,
});

describe("Other activity collection", () => {
  it("groups independently of PR filters, deduplicates renamed repositories, and checks public visibility and exclusions", async () => {
    const config = v.parse(ConfigSchema, {
      username: "example",
      trackActivity: true,
      minimumStars: 100,
      minimumMergedPRs: 5,
      excludeOwners: ["skiporg"],
      excludeRepositories: ["other/skip"],
    });
    const client = {
      search: vi.fn().mockResolvedValue([]),
      searchIssues: vi
        .fn()
        .mockResolvedValue([
          item("other/Beta", 1),
          item("OTHER/beta", 2),
          item("legacy/alias", 2),
          item("other/issue-only", 5),
          item("example/owned", 9),
          item("SkipOrg/repo", 9),
          item("other/Skip", 9),
          item("other/private", 9),
          item("other/internal", 9),
          item("old/owned", 9),
        ]),
      searchDiscussions: vi
        .fn()
        .mockResolvedValue([
          item("other/Beta", 1),
          item("legacy/alias", 3),
          item("other/discussion-only", 4),
        ]),
      repository: vi.fn(async (name: string) => {
        switch (name) {
          case "legacy/alias":
            return repository("other/Beta", { stargazers_count: 99 });
          case "other/private":
            return repository(name, { private: true });
          case "other/internal":
            return repository(name, { visibility: "internal" });
          case "old/owned":
            return repository("example/owned");
          case "other/issue-only":
            return repository(name, { stargazers_count: 7, language: "Rust" });
          case "other/discussion-only":
            return repository(name, {
              stargazers_count: 0,
              description: "Community project",
            });
          default:
            return repository(name);
        }
      }),
    };
    expect((await collect(config, client)).activity).toEqual([
      {
        name: "other/Beta",
        repository: repository("other/Beta"),
        issues: [2, 1],
        discussions: [3, 1],
      },
      {
        name: "other/discussion-only",
        repository: repository("other/discussion-only", {
          stargazers_count: 0,
          description: "Community project",
        }),
        issues: [],
        discussions: [4],
      },
      {
        name: "other/issue-only",
        repository: repository("other/issue-only", {
          stargazers_count: 7,
          language: "Rust",
        }),
        issues: [5],
        discussions: [],
      },
    ]);
    expect(client.searchIssues).toHaveBeenCalledWith("example");
    expect(client.searchDiscussions).toHaveBeenCalledWith("example");
    expect(client.repository).not.toHaveBeenCalledWith("example/owned");
    expect(client.repository).not.toHaveBeenCalledWith("SkipOrg/repo");
    expect(client.repository).not.toHaveBeenCalledWith("other/Skip");
    expect(client.repository).not.toHaveBeenCalledWith("OTHER/beta");
  });
  it("emits failed repository progress and propagates the original error", async () => {
    const error = new Error("metadata failed");
    const client = {
      search: vi.fn().mockResolvedValue([]),
      searchIssues: vi.fn().mockResolvedValue([item("other/repo", 1)]),
      searchDiscussions: vi.fn().mockResolvedValue([]),
      repository: vi.fn().mockRejectedValue(error),
    };
    const config = v.parse(ConfigSchema, {
      username: "example",
      trackActivity: true,
    });
    const onRepository = vi.fn();
    await expect(collect(config, client, onRepository)).rejects.toBe(error);
    expect(onRepository.mock.calls).toEqual([
      [{ kind: "started", name: "other/repo", current: 1, total: 1 }],
      [
        {
          kind: "failed",
          name: "other/repo",
          current: 1,
          total: 1,
          elapsedMs: expect.any(Number),
        },
      ],
    ]);
    await expect(collect(config, client)).rejects.toBe(error);
  });
  it("returns an empty list only after successful empty searches", async () => {
    const client = {
      search: vi.fn().mockResolvedValue([]),
      searchIssues: vi.fn().mockResolvedValue([]),
      searchDiscussions: vi.fn().mockResolvedValue([]),
      repository: vi.fn(),
    };
    expect(
      await collect(
        v.parse(ConfigSchema, { username: "example", trackActivity: true }),
        client,
      ),
    ).toEqual({ items: [], activity: [] });
    expect(client.repository).not.toHaveBeenCalled();
  });
});
