import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";
import { collect as collectAll, render } from "../src/contributions.ts";
import type { GitHubClient } from "../src/github.ts";
import { type Config, ConfigSchema, type Repository } from "../src/schemas.ts";

const config = (overrides: Record<string, unknown> = {}) =>
  v.parse(ConfigSchema, { username: "nktnet1", ...overrides });
const collect = async (
  config: Config,
  client: Pick<GitHubClient, "search" | "repository">,
) => {
  const searchIssues = vi.fn();
  const searchDiscussions = vi.fn();
  const result = await collectAll(config, {
    ...client,
    searchIssues,
    searchDiscussions,
  });
  expect(searchIssues).not.toHaveBeenCalled();
  expect(searchDiscussions).not.toHaveBeenCalled();
  expect(result.activity).toBeUndefined();
  return result.items;
};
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
  language: null,
  topics: [],
  ...overrides,
});
const pr = (name: string, number: number) => ({ repository_url: name, number });

const fixture = () => {
  const client: Pick<GitHubClient, "search" | "repository"> = {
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
    const items = await collect(
      config({ ...exclusions, sortBy: "stars" }),
      client,
    );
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

  it("defaults to weighted sorting, balancing stars and merged PRs with alphabetical tie-breaks", async () => {
    const items = await collect(config(exclusions), fixture());
    expect(items.map((item) => item.repository.full_name)).toEqual([
      "other/Beta",
      "other/Gamma",
      "other/Alpha",
      "other/delta",
    ]);
    // The smaller repository wins when repeated contributions outweigh popularity.
    const client: Pick<GitHubClient, "search" | "repository"> = {
      search: vi
        .fn()
        .mockResolvedValue([
          pr("other/popular", 1),
          ...Array.from({ length: 20 }, (_, i) => pr("other/active", i + 1)),
          pr("other/zero", 1),
        ]),
      repository: vi.fn(async (name: string) =>
        repository(
          name,
          {
            "other/popular": 10000,
            "other/active": 100,
            "other/zero": 0,
          }[name],
        ),
      ),
    };
    const weighted = await collect(config({ sortBy: "weighted" }), client);
    expect(weighted.map((item) => item.repository.full_name)).toEqual([
      "other/active",
      "other/popular",
      "other/zero",
    ]);
  });

  it.each(["weighted", "stars", "contributions", "name"])(
    "ranks deprioritized repositories last when sorting by %s",
    async (sortBy) => {
      const items = await collect(
        config({
          ...exclusions,
          sortBy,
          deprioritizedRepositories: ["OTHER/ALPHA", "other/BETA"],
        }),
        fixture(),
      );
      const names = items.map((item) => item.repository.full_name);
      expect(names.slice(0, 2)).toEqual(
        sortBy === "contributions" || sortBy === "name"
          ? ["other/delta", "other/Gamma"]
          : ["other/Gamma", "other/delta"],
      );
      expect(names.slice(2)).toEqual(
        sortBy === "weighted" || sortBy === "stars"
          ? ["other/Beta", "other/Alpha"]
          : ["other/Alpha", "other/Beta"],
      );
    },
  );

  it.each(["weighted", "stars", "contributions", "name"])(
    "ranks secondary repositories between normal and low priority when sorting by %s",
    async (sortBy) => {
      const items = await collect(
        config({
          ...exclusions,
          sortBy,
          secondaryRepositories: ["OTHER/ALPHA", "other/BETA", "other/Gamma"],
          deprioritizedRepositories: ["other/GAMMA"],
        }),
        fixture(),
      );
      expect(items.map(({ repository }) => repository.full_name)).toEqual([
        "other/delta",
        ...(sortBy === "weighted" || sortBy === "stars"
          ? ["other/Beta", "other/Alpha"]
          : ["other/Alpha", "other/Beta"]),
        "other/Gamma",
      ]);
    },
  );

  it.each(["weighted", "stars", "contributions", "name"])(
    "ranks documentation below secondary and above deprioritized repositories when sorting by %s",
    async (sortBy) => {
      const items = await collect(
        config({
          ...exclusions,
          sortBy,
          secondaryRepositories: ["OTHER/ALPHA", "other/BETA", "other/Gamma"],
          documentationRepositories: ["OTHER/BETA", "other/gamma"],
          deprioritizedRepositories: ["other/GAMMA"],
        }),
        fixture(),
      );
      expect(items.map(({ repository }) => repository.full_name)).toEqual([
        "other/delta",
        "other/Alpha",
        "other/Beta",
        "other/Gamma",
      ]);
    },
  );

  it.each(["weighted", "stars", "contributions", "name"])(
    "preserves sorting within the documentation tier when sorting by %s",
    async (sortBy) => {
      const items = await collect(
        config({
          ...exclusions,
          sortBy,
          secondaryRepositories: ["other/Gamma"],
          documentationRepositories: ["other/Alpha", "other/Beta"],
        }),
        fixture(),
      );
      expect(items.map(({ repository }) => repository.full_name)).toEqual([
        "other/delta",
        "other/Gamma",
        ...(sortBy === "weighted" || sortBy === "stars"
          ? ["other/Beta", "other/Alpha"]
          : ["other/Alpha", "other/Beta"]),
      ]);
    },
  );

  it.each([
    "secondaryRepositories",
    "documentationRepositories",
    "deprioritizedRepositories",
  ])(
    "keeps star exceptions and exclusions independent of %s",
    async (priorityList) => {
      const items = await collect(
        config({
          ...exclusions,
          minimumStars: 50,
          includeRepositories: ["other/Alpha", "other/skip"],
          [priorityList]: ["other/Alpha", "other/delta", "other/skip"],
        }),
        fixture(),
      );
      expect(items.map((item) => item.repository.full_name)).toEqual([
        "other/Beta",
        "other/Gamma",
        "other/Alpha",
      ]);
    },
  );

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
        sortBy: "stars",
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
        "### Pull Requests",
        "",
        "**2 external repositories** &middot; **3 merged PRs**",
        "",
        "| Repository | Pull Requests | Stars |",
        "| :--- | ---: | ---: |",
        "| [other/a&#95;b](https://github.com/other/a_b) | [2](https://github.com/other/a_b/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) | [![Stars for other/a&#95;b](https://img.shields.io/github/stars/other/a_b?style=flat-square&label=%E2%98%85&color=57606a)](https://github.com/other/a_b) |",
        "| [other/repo](https://github.com/other/repo) | [1](https://github.com/other/repo/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) | [![Stars for other/repo](https://img.shields.io/github/stars/other/repo?style=flat-square&label=%E2%98%85&color=57606a)](https://github.com/other/repo) |",
      ].join("\n"),
    );
  });

  it("renders the configured interactive view URL above all contribution headings", () => {
    const items = [{ repository: repository("other/repo"), numbers: [1] }];
    const pagesUrl = "https://nktnet1.github.io/nktnet1/";
    const original = render(config(), items);
    expect(render(config({ pagesUrl }), items)).toBe(
      `Interactive view: <${pagesUrl}>\n\n${original}`,
    );
    expect(render(config({ pagesUrl }), [])).toBe(
      `Interactive view: <${pagesUrl}>\n\n### Pull Requests\n\n*No matching public merged pull requests.*`,
    );
  });

  it("supports optional descriptions and individual PR links while escaping table and marker syntax", () => {
    const result = render(config({ showDescriptions: true, maxPRLinks: 1 }), [
      {
        repository: repository("other/repo", 1234, {
          description:
            ":rainbow: Useful | [link](https://evil.example)\n<!-- contributions:end -->",
        }),
        numbers: [3, 2],
      },
      { repository: repository("other/no-desc"), numbers: [1] },
    ]);
    expect(result.split("\n")[4]).toBe(
      "| Repository | Pull Requests | Stars | Description | PR links |",
    );
    expect(result).toContain("🌈 Useful &#124; &#91;link&#93;");
    expect(result).toContain("[#3](https://github.com/other/repo/pull/3)");
    expect(result).not.toContain("/pull/2");
    expect(result).not.toContain("<!-- contributions:end -->");
    expect(result).not.toContain("[link]");
    expect(result.split("\n")).toHaveLength(8);
    expect(result).toContain("(https://github.com/other/no-desc) |  | [#1]");
  });

  it("renders primary-language names, encodes special characters and omits missing languages", () => {
    const items = [
      {
        repository: repository("other/a_b", 100, { language: "C++" }),
        numbers: [1],
      },
      { repository: repository("other/no-code"), numbers: [2] },
    ];
    const result = render(
      config({ showLanguage: true, showStars: false }),
      items,
    );
    expect(result).toContain("| Repository | Pull Requests | Language |");
    expect(result).toContain(
      "![C++](https://img.shields.io/static/v1?label=&message=C%2B%2B&color=f34b7d&style=flat-square)",
    );
    expect(
      result.match(/https:\/\/img\.shields\.io\/static\/v1/g),
    ).toHaveLength(1);
    expect(result).not.toContain("/languages/top/");
    expect(result).toContain("author%3Anktnet1) |  |");
    expect(render(config({ showLanguage: false }), items)).not.toContain(
      "/static/v1",
    );
    expect(
      render(config({ showLanguage: true, showStars: false }), [
        {
          ...items[0],
          repository: { ...items[0].repository, language: "Rust" },
        },
        items[1],
      ]),
    ).toBe(
      result
        .replace("![C++]", "![Rust]")
        .replace("message=C%2B%2B", "message=Rust")
        .replace("color=f34b7d", "color=dea584"),
    );
  });

  it("supports explicit Markdown labels for repositories without a detected language", () => {
    const items = [
      { repository: repository("other/docs"), numbers: [1] },
      { repository: repository("other/no-code"), numbers: [2] },
    ];
    const result = render(
      config({
        showLanguage: true,
        showStars: false,
        languageOverrides: { "OTHER/DOCS": "Markdown" },
      }),
      items,
    );
    expect(result).toContain(
      "![Markdown](https://img.shields.io/static/v1?label=&message=Markdown&color=083fa1&style=flat-square)",
    );
    expect(
      result.match(/https:\/\/img\.shields\.io\/static\/v1/g),
    ).toHaveLength(1);
    expect(() =>
      config({ languageOverrides: { "bad-name": "Markdown" } }),
    ).toThrow();
    expect(() =>
      config({ languageOverrides: { "other/docs": " " } }),
    ).toThrow();
    expect(() => config({ cacheTtlSeconds: -1 })).toThrow();
  });

  it.each([
    ["C#", "C%23", "7355dd"],
    ["Objective-C", "Objective-C", "438eff"],
    ["Jupyter Notebook", "Jupyter+Notebook", "da5b0b"],
    ["F# (test) | [x]", "F%23+%28test%29+%7C+%5Bx%5D", "57606a"],
    ["JavaScript", "JavaScript", "f1e05a"],
    ["Kotlin", "Kotlin", "a97bff"],
    ["Go", "Go", "00add8"],
    ["constructor", "constructor", "57606a"],
  ])("encodes a primary language safely: %s", (language, encoded, color) => {
    const result = render(config({ showLanguage: true, showStars: false }), [
      { repository: repository("other/repo", 100, { language }), numbers: [1] },
    ]);
    expect(result).toContain(
      `https://img.shields.io/static/v1?label=&message=${encoded}&color=${color}&style=flat-square`,
    );
    expect(result.split("\n")).toHaveLength(7);
    expect(result.split("\n")[6].split("|")).toHaveLength(5);
  });

  it("does not change Markdown when only a repository's star count changes", () => {
    const item = { repository: repository("other/repo", 100), numbers: [1] };
    const updated = { ...item, repository: repository("other/repo", 200) };
    expect(render(config(), [item])).toBe(render(config(), [updated]));
  });

  it("renders all repositories in one table without a collapsed section", () => {
    const items = Array.from({ length: 33 }, (_, i) => ({
      repository: repository(`other/repo-${i + 1}`, i),
      numbers: [1],
    }));
    const result = render(config({ showStars: false }), items);
    expect(result.split("\n")).toHaveLength(39);
    expect(result).toContain(
      "**33 external repositories** &middot; **33 merged PRs**",
    );
    expect(result.match(/\| Repository \| Pull Requests \|/g)).toHaveLength(1);
    for (const { repository } of items) {
      expect(result).toContain(
        `[${repository.full_name}](https://github.com/${repository.full_name})`,
      );
    }
    expect(result).not.toContain("<details>");
  });

  it("collapses the lower-priority tiers into one table without changing counts, columns or tier order", () => {
    const items = [
      { repository: repository("other/first"), numbers: [2, 1] },
      { repository: repository("other/second"), numbers: [3] },
      { repository: repository("other/list"), numbers: [7] },
      {
        repository: repository("other/Docs", 0, { language: "Markdown" }),
        numbers: [4],
      },
      { repository: repository("other/types"), numbers: [6, 5] },
      { repository: repository("other/guide"), numbers: [8] },
    ];
    const settings = {
      showLanguage: true,
      showDescriptions: true,
      maxPRLinks: 1,
    };
    const result = render(
      config({
        ...settings,
        secondaryRepositories: ["OTHER/DOCS", "other/types"],
        documentationRepositories: ["other/Docs", "other/guide", "other/list"],
        deprioritizedRepositories: ["OTHER/LIST"],
      }),
      items,
    );
    const table = (rows: typeof items) =>
      render(config(settings), rows).split("\n\n")[2];
    expect(result).toBe(
      [
        "### Pull Requests",
        "**6 external repositories** &middot; **8 merged PRs**",
        table(items.slice(0, 2)),
        "<details>\n<summary>More contributions</summary>",
        "<br>",
        table([items[4], items[3], items[5], items[2]]),
        "</details>",
      ].join("\n\n"),
    );
  });

  it.each([
    "secondaryRepositories",
    "documentationRepositories",
    "deprioritizedRepositories",
  ])("omits the main table when every repository is in %s", (priorityList) => {
    const items = [{ repository: repository("other/docs"), numbers: [1] }];
    const original = render(config(), items);
    const result = render(config({ [priorityList]: ["other/docs"] }), items);
    expect(result).toBe(
      `${original.replace(
        "\n\n| Repository",
        "\n\n<details>\n<summary>More contributions</summary>\n\n<br>\n\n| Repository",
      )}\n\n</details>`,
    );
  });

  it("does not add a collapsed section for unmatched priority entries", () => {
    const items = [{ repository: repository("other/repo"), numbers: [1] }];
    expect(
      render(
        config({
          documentationRepositories: ["other/docs"],
          deprioritizedRepositories: ["other/missing"],
        }),
        items,
      ),
    ).toBe(render(config(), items));
  });

  it("appends separate collapsed issue and discussion tables with linked counts without changing PR tiers", () => {
    const settings = config({
      trackActivity: true,
      showStars: false,
      secondaryRepositories: ["other/docs"],
    });
    const items = [
      { repository: repository("other/repo"), numbers: [2, 1] },
      { repository: repository("other/docs"), numbers: [3] },
    ];
    const activity = [
      {
        name: "other/repo",
        issues: [4, 5],
        discussions: [],
        repository: items[0].repository,
      },
      {
        name: "other/activity_only",
        issues: [],
        discussions: [6],
        repository: repository("other/activity_only"),
      },
    ];
    const issues = [
      "### Issues",
      "",
      "<details>",
      "<summary>View repositories</summary>",
      "",
      "<br>",
      "",
      "**1 external repository** &middot; **2 issues**",
      "",
      "| Repository | Issues |",
      "| :--- | ---: |",
      "| [other/repo](https://github.com/other/repo) | [2](https://github.com/other/repo/issues?q=is%3Aissue+author%3Anktnet1) |",
      "",
      "</details>",
    ].join("\n");
    const discussions = [
      "### Discussions",
      "",
      "<details>",
      "<summary>View repositories</summary>",
      "",
      "<br>",
      "",
      "**1 external repository** &middot; **1 discussion**",
      "",
      "| Repository | Discussions |",
      "| :--- | ---: |",
      "| [other/activity&#95;only](https://github.com/other/activity_only) | [1](https://github.com/other/activity_only/discussions?discussions_q=author%3Anktnet1) |",
      "",
      "</details>",
    ].join("\n");
    const prOnly = render(settings, items);
    expect(render(settings, items, activity)).toBe(
      `${prOnly}\n\n${issues}\n\n${discussions}`,
    );
    const pagesUrl = "https://nktnet1.github.io/nktnet1/";
    expect(render({ ...settings, pagesUrl }, [], activity)).toBe(
      `Interactive view: <${pagesUrl}>\n\n### Pull Requests\n\n*No matching public merged pull requests.*\n\n${issues}\n\n${discussions}`,
    );
    expect(render(settings, items, [])).toBe(prOnly);
    expect(render(settings, [], activity)).toBe(
      `### Pull Requests\n\n*No matching public merged pull requests.*\n\n${issues}\n\n${discussions}`,
    );
    expect(render(settings, items, [activity[0]])).toBe(
      `${prOnly}\n\n${issues}`,
    );
    expect(render(settings, items, [activity[1]])).toBe(
      `${prOnly}\n\n${discussions}`,
    );
    expect(
      render(settings, items, [
        {
          name: "other/repo",
          issues: [],
          discussions: [],
          repository: items[0].repository,
        },
      ]),
    ).toBe(prOnly);
    const both = render(settings, items, [
      {
        name: "other/repo",
        issues: [1],
        discussions: [2, 3],
        repository: items[0].repository,
      },
    ]);
    expect(both).toContain(
      "### Issues\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**1 external repository** &middot; **1 issue**\n\n| Repository | Issues |",
    );
    expect(both).toContain(
      "### Discussions\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**1 external repository** &middot; **2 discussions**\n\n| Repository | Discussions |",
    );
    expect(both).not.toContain("/discussions/2");
  });

  it("formats activity totals and counts only repositories with the relevant activity", () => {
    const result = render(
      config({ showStars: false }),
      [],
      [
        {
          name: "other/issues",
          issues: Array.from({ length: 1000 }, (_, index) => index + 1),
          discussions: [1],
          repository: repository("other/issues"),
        },
        {
          name: "other/discussions",
          issues: [],
          discussions: [2, 3],
          repository: repository("other/discussions"),
        },
      ],
    );
    expect(result).toContain(
      "### Issues\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**1 external repository** &middot; **1,000 issues**",
    );
    expect(result).toContain(
      "### Discussions\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**2 external repositories** &middot; **3 discussions**",
    );
  });

  it("shares repository badge settings and language overrides with both activity tables", () => {
    const activity = [
      {
        name: "other/activity-only",
        issues: [1],
        discussions: [2],
        repository: repository("other/activity-only", 100, { language: "Go" }),
      },
      {
        name: "other/no-language",
        issues: [3],
        discussions: [4],
        repository: repository("other/no-language"),
      },
    ];
    const settings = config({
      showLanguage: true,
      languageOverrides: { "OTHER/activity-only": "Rust" },
    });
    const result = render(settings, [], activity);
    for (const label of ["Issues", "Discussions"]) {
      const section = result
        .split(
          `### ${label}\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**2 external repositories** &middot; **2 ${label.toLowerCase()}**`,
        )[1]
        .split("</details>")[0];
      expect(section).toContain(`| Repository | ${label} | Stars | Language |`);
      expect(section).toContain(
        "https://img.shields.io/github/stars/other/activity-only?",
      );
      expect(section).toContain("message=Rust&color=dea584");
      expect(section).not.toContain("message=Go");
      expect(section).toContain(
        "https://img.shields.io/github/stars/other/no-language?",
      );
      expect(section).toMatch(
        /\| \[!\[Stars for other\/no-language\].*\| {2}\|/,
      );
    }
    const starsOnly = render(config(), [], activity);
    expect(starsOnly).toContain("| Repository | Issues | Stars |");
    expect(starsOnly).toContain("| Repository | Discussions | Stars |");
    expect(starsOnly).not.toContain("| Language |");
    const languageOnly = render(
      config({ showStars: false, showLanguage: true }),
      [],
      activity,
    );
    expect(languageOnly).toContain("| Repository | Issues | Language |");
    expect(languageOnly).toContain("| Repository | Discussions | Language |");
    expect(languageOnly).not.toContain("shields.io/github/stars/");
    expect(languageOnly).toContain("message=Go&color=00add8");
  });

  it("supports hiding stars and renders an empty result", () => {
    const result = render(config({ showStars: false }), [
      { repository: repository("other/repo"), numbers: [1] },
    ]);
    expect(result).toBe(
      [
        "### Pull Requests",
        "",
        "**1 external repository** &middot; **1 merged PR**",
        "",
        "| Repository | Pull Requests |",
        "| :--- | ---: |",
        "| [other/repo](https://github.com/other/repo) | [1](https://github.com/other/repo/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) |",
      ].join("\n"),
    );
    expect(render(config(), [])).toBe(
      "### Pull Requests\n\n*No matching public merged pull requests.*",
    );
  });
});
