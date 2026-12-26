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
  it("renders a compact table by default, with linked repository and merged PR count", () => {
    const result = render(config(), [
      {
        repository: repository("other/a_b", 1234, {
          description: "Hidden description",
        }),
        numbers: [3, 2],
      },
      { repository: repository("other/repo"), numbers: [1] },
    ]);
    expect(result).toBe(
      [
        "| Repository | Merged PRs | Stars |",
        "| :--- | ---: | ---: |",
        "| [other/a&#95;b](https://github.com/other/a_b) | [2](https://github.com/other/a_b/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) | 1,234 |",
        "| [other/repo](https://github.com/other/repo) | [1](https://github.com/other/repo/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) | 0 |",
      ].join("\n"),
    );
  });

  it("supports optional descriptions and individual PR links while escaping table and marker syntax", () => {
    const result = render(config({ showDescriptions: true, maxPRLinks: 1 }), [
      {
        repository: repository("other/repo", 1234, {
          description:
            "Useful | [link](https://evil.example)\n<!-- contributions:end -->",
        }),
        numbers: [3, 2],
      },
      { repository: repository("other/no-desc"), numbers: [1] },
    ]);
    expect(result.split("\n")[0]).toBe(
      "| Repository | Merged PRs | Stars | Description | Pull requests |",
    );
    expect(result).toContain("Useful &#124; &#91;link&#93;");
    expect(result).toContain("[#3](https://github.com/other/repo/pull/3)");
    expect(result).not.toContain("/pull/2");
    expect(result).not.toContain("<!-- contributions:end -->");
    expect(result).not.toContain("[link]");
    expect(result.split("\n")).toHaveLength(4);
    expect(result).toContain("| 0 |  | [#1]");
  });

  it("supports hiding stars and renders an empty result", () => {
    const result = render(config({ showStars: false }), [
      { repository: repository("other/repo"), numbers: [1] },
    ]);
    expect(result).toBe(
      [
        "| Repository | Merged PRs |",
        "| :--- | ---: |",
        "| [other/repo](https://github.com/other/repo) | [1](https://github.com/other/repo/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) |",
      ].join("\n"),
    );
    expect(render(config(), [])).toBe(
      "*No matching public merged pull requests.*",
    );
  });
});
