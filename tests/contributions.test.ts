import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";
import { collect, render } from "../src/contributions.ts";
import type { GitHubClient } from "../src/github.ts";
import { ConfigSchema, type Repository } from "../src/schemas.ts";

const config = (overrides: Record<string, unknown> = {}) =>
  v.parse(ConfigSchema, { username: "nktnet1", ...overrides });
const repository = (
  name: string,
  stars = 0,
  overrides: Partial<Repository> = {},
): Repository => ({
  full_name: name,
  private: false,
  visibility: "public",
  description: null,
  stargazers_count: stars,
  ...overrides,
});
const pr = (name: string, number: number) => ({ repository_url: name, number });

const fixture = () => {
  const client: GitHubClient = {
    search: vi
      .fn()
      .mockResolvedValue([
        pr("other/Alpha", 1),
        pr("OTHER/alpha", 2),
        pr("other/Beta", 3),
        pr("nktnet1/owned", 4),
        pr("skiporg/repo", 5),
        pr("other/skip", 6),
        pr("other/private", 7),
        pr("other/internal", 8),
        pr("other/renamed", 9),
        pr("legacy/alias", 10),
        pr("other/Gamma", 11),
        pr("old/repo", 2),
        pr("other/delta", 12),
      ]),
    repository: vi.fn(async (name: string) => {
      switch (name) {
        case "other/private":
          return repository(name, 0, { private: true });
        case "other/internal":
          return repository(name, 0, { visibility: "internal" });
        case "other/renamed":
          return repository("nktnet1/renamed");
        case "legacy/alias":
          return repository("Other/Skip");
        case "old/repo":
          return repository("other/Alpha", 20);
        case "other/Alpha":
          return repository("other/Alpha", 20);
        case "other/Beta":
          return repository(name, 50);
        case "other/Gamma":
          return repository(name, 50);
        default:
          return repository(name);
      }
    }),
  };
  return client;
};
const exclusions = {
  excludeOwners: ["SKIPORG"],
  excludeRepositories: ["OTHER/SKIP"],
};

describe("collect", () => {
  it("excludes owned, private, internal and explicitly excluded repositories; merges aliases and sorts by stars", async () => {
    const client = fixture();
    const items = await collect(config(exclusions), client);
    expect(items.map(({ repository }) => repository.full_name)).toEqual([
      "other/Beta",
      "other/Gamma",
      "other/Alpha",
      "other/delta",
    ]);
    expect(items[2].numbers).toEqual([2, 1]);
    expect(client.repository).not.toHaveBeenCalledWith("other/skip");
    expect(client.repository).not.toHaveBeenCalledWith("skiporg/repo");
    expect(client.repository).not.toHaveBeenCalledWith("nktnet1/owned");
  });

  it("sorts by contribution count or name, breaking ties alphabetically", async () => {
    const byCount = await collect(
      config({ ...exclusions, sortBy: "contributions" }),
      fixture(),
    );
    expect(byCount.map((item) => item.repository.full_name)).toEqual([
      "other/Alpha",
      "other/Beta",
      "other/delta",
      "other/Gamma",
    ]);
    const byName = await collect(
      config({ ...exclusions, sortBy: "name" }),
      fixture(),
    );
    expect(byName.map((item) => item.repository.full_name)).toEqual([
      "other/Alpha",
      "other/Beta",
      "other/delta",
      "other/Gamma",
    ]);
  });

  it("applies the minimum star count inclusively and supports case-insensitive exceptions", async () => {
    const items = await collect(
      config({
        ...exclusions,
        minimumStars: 50,
        includeRepositories: ["OTHER/ALPHA"],
      }),
      fixture(),
    );
    expect(items.map((item) => item.repository.full_name)).toEqual([
      "other/Beta",
      "other/Gamma",
      "other/Alpha",
    ]);
    expect(items[2].numbers).toEqual([2, 1]);
  });

  it("does not let star exceptions override exclusions, ownership, visibility or the PR threshold", async () => {
    const items = await collect(
      config({
        ...exclusions,
        minimumStars: 100,
        minimumMergedPRs: 2,
        includeRepositories: [
          "OTHER/ALPHA",
          "other/delta",
          "other/skip",
          "skiporg/repo",
          "nktnet1/owned",
          "nktnet1/renamed",
          "other/private",
          "other/internal",
          "other/Beta",
        ],
      }),
      fixture(),
    );
    expect(items.map((item) => item.repository.full_name)).toEqual([
      "other/Alpha",
    ]);
  });

  it("applies the threshold to unique merged pull requests after grouping", async () => {
    const items = await collect(
      config({ ...exclusions, minimumMergedPRs: 2 }),
      fixture(),
    );
    expect(items.map((item) => item.repository.full_name)).toEqual([
      "other/Alpha",
    ]);
  });
});

describe("star filter configuration", () => {
  it("preserves existing configurations by default", () => {
    expect(config()).toMatchObject({
      minimumStars: 0,
      includeRepositories: [],
    });
  });

  it.each([-1, 1.5, "100", Number.MAX_SAFE_INTEGER + 1])(
    "rejects an invalid minimum star count: %s",
    (minimumStars) => {
      expect(() => config({ minimumStars })).toThrow();
    },
  );

  it("rejects invalid exception names", () => {
    expect(() =>
      config({ includeRepositories: ["not-a-full-name"] }),
    ).toThrow();
  });
});

describe("render", () => {
  it("renders linked repository, PR search, limited individual links, escaped descriptions and stars", () => {
    const result = render(config({ maxPRLinks: 1 }), [
      {
        repository: repository("other/a_b", 1234, {
          description:
            "Useful [link](https://evil.example)\n<!-- contributions:end -->",
        }),
        numbers: [3, 2],
      },
    ]);
    expect(result).toContain(
      "**[other/a&#95;b](https://github.com/other/a_b)**",
    );
    expect(result).toContain(
      "[2 merged PRs](https://github.com/other/a_b/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1)",
    );
    expect(result).toContain("1,234 stars");
    expect(result).toContain("[#3](https://github.com/other/a_b/pull/3)");
    expect(result).not.toContain("/pull/2");
    expect(result).not.toContain("<!-- contributions:end -->");
    expect(result).not.toContain("[link]");
    expect(result.split("\n")).toHaveLength(1);
  });

  it("supports hiding descriptions, stars and individual PR links", () => {
    const result = render(
      config({ showDescriptions: false, showStars: false, maxPRLinks: 0 }),
      [
        {
          repository: repository("other/repo", 50, {
            description: "Hidden description",
          }),
          numbers: [1],
        },
      ],
    );
    expect(result).toContain("1 merged PR]");
    expect(result).not.toContain("Hidden description");
    expect(result).not.toContain("stars");
    expect(result).not.toContain("/pull/1");
  });

  it("omits empty descriptions and reports an empty result", () => {
    const result = render(config(), [
      {
        repository: repository("other/repo", 0, { description: "  " }),
        numbers: [1],
      },
      { repository: repository("other/no-desc"), numbers: [2] },
    ]);
    expect(result).not.toContain(" — ");
    expect(render(config(), [])).toBe(
      "*No matching public merged pull requests.*",
    );
  });
});
