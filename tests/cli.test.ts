import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/cli.ts";
import { END, START } from "../src/readme.ts";

let directory: string;
let configPath: string;
let readmePath: string;
const original = `# Profile\n${START}\nold\n${END}\n`;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "contributions-cli-"));
  configPath = join(directory, "contributions.json");
  readmePath = join(directory, "README.md");
  await writeFile(configPath, JSON.stringify({ username: "nktnet1" }));
  await writeFile(readmePath, original);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const output = () => ({
  out: vi.fn<(message: string) => void>(),
  err: vi.fn<(message: string) => void>(),
});
const logs = (io: ReturnType<typeof output>) =>
  stripVTControlCharacters(io.err.mock.calls.flat().join(""));
const args = (command: string, ...flags: string[]) => [
  command,
  "--config",
  configPath,
  "--readme",
  readmePath,
  ...flags,
];
const response = () =>
  Response.json({
    total_count: 1,
    incomplete_results: false,
    items: [
      {
        repository_url: "https://api.github.com/repos/other/example",
        number: 7,
      },
    ],
  });
const metadata = () =>
  Response.json({
    full_name: "other/example",
    private: false,
    visibility: "public",
    description: "Example",
    topics: ["typescript", "framework"],
    stargazers_count: 10,
    language: "TypeScript",
  });
const fetchFixture = () =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(metadata());

describe("CLI", () => {
  it("prints help and rejects invalid arguments", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    expect(await run(["--help"], {}, fetcher, io)).toBe(0);
    expect(io.out.mock.calls.flat().join("")).toContain("generate");
    expect(await run(["--unknown"], {}, fetcher, io)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("validates offline", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    expect(await run(args("validate"), {}, fetcher, io)).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect(io.err.mock.calls.flat().join("")).toContain("valid");
  });
  it("previews without editing and uses the configured token", async () => {
    const fetcher = fetchFixture();
    const io = output();
    expect(
      await run(
        args("generate"),
        { GH_TOKEN: "primary", GITHUB_TOKEN: "secondary" },
        fetcher,
        io,
      ),
    ).toBe(0);
    expect(io.out.mock.calls.flat().join("")).toContain("other/example");
    expect(await readFile(readmePath, "utf8")).toBe(original);
    await expect(
      readFile(join(directory, "contributions-data.json"), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization"),
    ).toBe("Bearer primary");
  });
  it("writes only with explicit permission and is idempotent", async () => {
    const pagesUrl = "https://nktnet1.github.io/nktnet1/";
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", pagesUrl }),
    );
    const io = output();
    const fetcher = fetchFixture();
    expect(
      await run(
        args("generate", "--write"),
        { GITHUB_TOKEN: "fallback" },
        fetcher,
        io,
      ),
    ).toBe(0);
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization"),
    ).toBe("Bearer fallback");
    const after = await readFile(readmePath, "utf8");
    expect(after).toContain("# Profile\n");
    expect(after).toContain("other/example");
    expect(after).toContain("### Pull Requests\n\n");
    expect(after).toContain(
      `Interactive view: <${pagesUrl}>\n\n### Pull Requests\n\n`,
    );
    expect(after).toContain("# Profile\n\n");
    expect(logs(io)).toContain(" with Biome\n");
    expect(logs(io)).toContain("Writing ");
    expect(after).not.toContain("\nold\n");
    const dataPath = join(directory, "contributions-data.json");
    const snapshot = await readFile(dataPath, "utf8");
    expect(JSON.parse(snapshot)).toEqual({
      username: "nktnet1",
      repositories: [
        {
          name: "other/example",
          stars: 10,
          mergedPRs: 1,
          language: "TypeScript",
          description: "Example",
          topics: ["framework", "typescript"],
        },
      ],
    });
    expect(await run(args("generate", "--write"), {}, fetchFixture(), io)).toBe(
      0,
    );
    expect(await readFile(readmePath, "utf8")).toBe(after);
    expect(await readFile(dataPath, "utf8")).toBe(snapshot);
    expect(logs(io)).toContain("already up to date");
    expect(logs(io)).toMatch(/Total time: \d+\.\d{2}s\n/);
  });
  it("formats collapsed contributions and retains every repository in the site data", async () => {
    const pagesUrl = "https://nktnet1.github.io/nktnet1/";
    await writeFile(
      configPath,
      JSON.stringify({
        username: "nktnet1",
        pagesUrl,
        secondaryRepositories: ["other/types"],
        documentationRepositories: ["other/docs"],
        deprioritizedRepositories: ["other/list"],
      }),
    );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          total_count: 4,
          incomplete_results: false,
          items: ["example", "types", "docs", "list"].map((name, index) => ({
            repository_url: `https://api.github.com/repos/other/${name}`,
            number: index + 1,
          })),
        }),
      )
      .mockResolvedValueOnce(metadata());
    for (const name of ["types", "docs", "list"]) {
      fetcher.mockResolvedValueOnce(
        Response.json({
          full_name: `other/${name}`,
          private: false,
          visibility: "public",
          description: null,
          stargazers_count: 20,
          language: null,
        }),
      );
    }
    const env = { GH_TOKEN: "token" };
    expect(await run(args("generate", "--write"), env, fetcher, output())).toBe(
      0,
    );
    const after = await readFile(readmePath, "utf8");
    expect(after).toContain(`Interactive view: <${pagesUrl}>`);
    expect(after).toContain(
      "**4 external repositories** &middot; **4 merged PRs**",
    );
    const [visible, collapsed] = after.split("<details>");
    expect(visible).toContain("[other/example]");
    expect(visible).not.toContain("[other/types]");
    expect(visible).not.toContain("[other/docs]");
    expect(visible).not.toContain("[other/list]");
    expect(collapsed).toMatch(
      /<summary>More contributions<\/summary>\n\n<br>\n\n\| Repository/,
    );
    expect(collapsed.match(/^\| Repository/gm)).toHaveLength(1);
    expect(collapsed.match(/^\| \[other\/[^\]]+\]/gm)).toEqual([
      "| [other/types]",
      "| [other/docs]",
      "| [other/list]",
    ]);
    expect(collapsed).not.toMatch(/^\*\*.+\*\*$/m);
    expect(collapsed).not.toContain("[other/example]");
    expect(collapsed).toMatch(/\n\n<\/details>/);
    const dataPath = join(directory, "contributions-data.json");
    const snapshot = await readFile(dataPath, "utf8");
    expect(JSON.parse(snapshot)).toMatchObject({
      repositories: [
        { name: "other/example" },
        { name: "other/types" },
        { name: "other/docs" },
        { name: "other/list" },
      ],
    });
    const offline = vi.fn<typeof fetch>();
    expect(
      await run(
        args("generate", "--write", "--offline"),
        env,
        offline,
        output(),
      ),
    ).toBe(0);
    expect(offline).not.toHaveBeenCalled();
    expect(await readFile(readmePath, "utf8")).toBe(after);
    expect(await readFile(dataPath, "utf8")).toBe(snapshot);
  });
  it("writes the primary-language badge when enabled, preserving it through formatting", async () => {
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", showLanguage: true }),
    );
    const io = output();
    const fetcher = fetchFixture();
    expect(await run(args("generate", "--write"), {}, fetcher, io)).toBe(0);
    const result = await readFile(readmePath, "utf8");
    expect(result).toContain("Language");
    expect(result).toContain(
      "https://img.shields.io/static/v1?label=&message=TypeScript&color=3178c6&style=flat-square",
    );
    expect(result).not.toContain("/stargazers");
    expect(result).not.toContain("/languages/top/");
    expect(logs(io)).toContain("lang: TypeScript");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("reuses the local cache, refreshes on demand and applies language overrides without network access", async () => {
    const io = output();
    const env = { GH_TOKEN: "token" };
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", showLanguage: true }),
    );
    expect(await run(args("generate"), env, fetchFixture(), io)).toBe(0);
    await writeFile(
      configPath,
      JSON.stringify({
        username: "nktnet1",
        showLanguage: true,
        languageOverrides: { "OTHER/EXAMPLE": "Markdown" },
      }),
    );
    const offline = vi.fn<typeof fetch>();
    const cachedIo = output();
    expect(await run(args("generate"), env, offline, cachedIo)).toBe(0);
    expect(offline).not.toHaveBeenCalled();
    expect(logs(cachedIo)).toContain("  [cache] merged PR search\n");
    expect(logs(cachedIo)).toContain(
      "  [1/1] other/example [cache] | Included\n    stars: 10 | PRs: 1 | score: 1.64 | lang: Markdown\n",
    );
    expect(logs(cachedIo)).not.toMatch(/\(\d+\.\d{2}s(?: old)?\)/);
    expect(logs(cachedIo)).toMatch(/Total time: \d+\.\d{2}s\n/);
    expect(logs(cachedIo)).toContain("lang: Markdown");
    expect(cachedIo.out.mock.calls.flat().join("")).toContain(
      "message=Markdown",
    );
    expect(await readFile(readmePath, "utf8")).toBe(original);
    const refreshed = fetchFixture();
    expect(
      await run(args("generate", "--refresh"), env, refreshed, output()),
    ).toBe(0);
    expect(refreshed).toHaveBeenCalledTimes(2);
    const uncached = fetchFixture();
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", cacheTtlSeconds: 0 }),
    );
    expect(await run(args("generate"), env, uncached, output())).toBe(0);
    expect(uncached).toHaveBeenCalledTimes(2);
  });
  it("regenerates from expired cached metadata offline without contacting GitHub", async () => {
    const env = { GH_TOKEN: "token" };
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now - 7200_000);
    try {
      expect(await run(args("generate"), env, fetchFixture(), output())).toBe(
        0,
      );
      clock.mockReturnValue(now);
      const fetcher = vi.fn<typeof fetch>();
      const io = output();
      expect(
        await run(args("generate", "--write", "--offline"), env, fetcher, io),
      ).toBe(0);
      expect(fetcher).not.toHaveBeenCalled();
      expect(logs(io)).toContain("Using cached data only (may be stale)");
      expect(await readFile(readmePath, "utf8")).toContain("other/example");
      expect(
        await readFile(join(directory, "contributions-data.json"), "utf8"),
      ).toContain("other/example");
    } finally {
      clock.mockRestore();
    }
  });
  it("fails offline on missing cache entries without replacing existing outputs", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    const snapshotPath = join(directory, "contributions-data.json");
    await writeFile(snapshotPath, "previous snapshot");
    expect(
      await run(args("generate", "--offline", "--write"), {}, fetcher, io),
    ).toBe(1);
    expect(logs(io)).toContain("Offline cache miss for search: nktnet1");
    expect(fetcher).not.toHaveBeenCalled();
    expect(await readFile(readmePath, "utf8")).toBe(original);
    expect(await readFile(snapshotPath, "utf8")).toBe("previous snapshot");
  });
  it("rejects conflicting offline and refresh options and disabled caching", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const conflicting = output();
    expect(
      await run(
        args("generate", "--offline", "--refresh"),
        {},
        fetcher,
        conflicting,
      ),
    ).toBe(1);
    expect(logs(conflicting)).toContain(
      "--offline and --refresh cannot be combined",
    );
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", cacheTtlSeconds: 0 }),
    );
    const disabled = output();
    expect(
      await run(args("generate", "--offline"), {}, fetcher, disabled),
    ).toBe(1);
    expect(logs(disabled)).toContain(
      "Offline generation requires an enabled cache",
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("distinguishes cached and live repository timings within the same generation", async () => {
    await writeFile(
      configPath,
      JSON.stringify({
        username: "nktnet1",
        excludeRepositories: ["other/second"],
      }),
    );
    const seed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          total_count: 2,
          incomplete_results: false,
          items: ["other/example", "other/second"].map((name) => ({
            repository_url: `https://api.github.com/repos/${name}`,
            number: 1,
          })),
        }),
      )
      .mockResolvedValueOnce(metadata());
    expect(await run(args("generate"), {}, seed, output())).toBe(0);
    await writeFile(configPath, JSON.stringify({ username: "nktnet1" }));
    const second = { ...(await metadata().json()), full_name: "other/second" };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(second));
    const io = output();
    expect(await run(args("generate"), {}, fetcher, io)).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(logs(io)).toContain("  [cache] merged PR search\n");
    expect(logs(io)).toContain("  [1/2] other/example [cache] | Included\n");
    expect(logs(io)).toMatch(
      / {2}\[2\/2\] other\/second \(\d+\.\d{2}s\) \| Included\n {4}stars: 10/,
    );
  });
  it("warns without failing generation when the local cache cannot be written", async () => {
    await writeFile(join(directory, ".cache"), "not a directory");
    const io = output();
    expect(await run(args("generate"), {}, fetchFixture(), io)).toBe(0);
    expect(logs(io)).toContain("Warning: could not write local cache");
  });
  it("logs search and repository progress before the next request and keeps stdout clean", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => {
        expect(logs(io)).toContain(
          "Searching merged pull requests for nktnet1",
        );
        return Response.json({
          total_count: 101,
          incomplete_results: false,
          items: Array.from({ length: 100 }, (_, index) => ({
            repository_url: "https://api.github.com/repos/other/example",
            number: index + 1,
          })),
        });
      })
      .mockImplementationOnce(async () => {
        expect(logs(io)).toMatch(
          / {2}\[1\/2\] 100\/101 merged PRs fetched \(\d+\.\d{2}s\)\n/,
        );
        return Response.json({
          total_count: 101,
          incomplete_results: false,
          items: [
            {
              repository_url: "https://api.github.com/repos/other/second",
              number: 1,
            },
          ],
        });
      })
      .mockImplementationOnce(async () => {
        expect(logs(io)).toMatch(
          / {2}\[2\/2\] 101\/101 merged PRs fetched \(\d+\.\d{2}s\)\n/,
        );
        expect(logs(io)).toContain("Fetching metadata for 2 repositories");
        expect(logs(io)).toContain("  [1/2] other/example");
        expect(logs(io)).not.toContain("  [2/2] other/second");
        return metadata();
      })
      .mockImplementationOnce(async () => {
        expect(logs(io)).toMatch(
          / {2}\[1\/2\] other\/example \(\d+\.\d{2}s\) \| Included\n {4}stars: 10 \| PRs: 100 \| score: 5\.05 \| lang: TypeScript\n/,
        );
        expect(logs(io)).toContain("  [2/2] other/second");
        return Response.json({
          ...(await metadata().json()),
          full_name: "other/second",
        });
      });
    expect(await run(args("generate"), {}, fetcher, io)).toBe(0);
    expect(logs(io)).toMatch(
      / {2}\[2\/2\] other\/second \(\d+\.\d{2}s\) \| Included\n {4}stars: 10 \| PRs: 1 \| score: 1\.64 \| lang: TypeScript\n/,
    );
    expect(logs(io)).toContain(
      "Collected 2 repositories with merged PRs (101 merged PRs)",
    );
    expect(logs(io)).toMatch(/Total time: \d+\.\d{2}s\n/);
    expect(logs(io)).toContain("Preview ready");
    expect(logs(io)).not.toContain("meets thresholds");
    expect(io.out).toHaveBeenCalledTimes(1);
    expect(io.out.mock.calls[0][0]).toMatch(
      /^### Pull Requests\n\n\*\*2 external repositories\*\*/,
    );
    expect(logs(io)).not.toContain("Formatting");
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it("aligns progress counters and selectively colours metadata on stderr", async () => {
    const io = output();
    const names = Array.from(
      { length: 10 },
      (_, index) => `other/repo-${index + 1}`,
    );
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        total_count: names.length,
        incomplete_results: false,
        items: names.map((name) => ({
          repository_url: `https://api.github.com/repos/${name}`,
          number: 1,
        })),
      }),
    );
    const languages = ["TypeScript", "JavaScript", "Kotlin", "Unknown", null];
    for (const [index, name] of names.entries()) {
      fetcher.mockResolvedValueOnce(
        Response.json({
          ...(await metadata().json()),
          full_name: name,
          language: languages[index % languages.length],
        }),
      );
    }
    vi.stubEnv("FORCE_COLOR", "1");
    try {
      expect(await run(args("generate"), {}, fetcher, io)).toBe(0);
      const raw = io.err.mock.calls.flat().join("");
      expect(raw).toContain(
        "\x1b[90m[ 1/10]\x1b[39m \x1b[1mother/repo-1\x1b[22m",
      );
      expect(raw).toContain(
        "\x1b[90m[10/10]\x1b[39m \x1b[1mother/repo-10\x1b[22m",
      );
      expect(raw).toContain("\x1b[90mstars:\x1b[39m \x1b[36m10\x1b[39m");
      expect(raw).toContain("\x1b[90mPRs:\x1b[39m \x1b[36m1\x1b[39m");
      expect(raw).toContain("\x1b[90mscore:\x1b[39m \x1b[35m1.64\x1b[39m");
      expect(raw).toContain("\x1b[32mIncluded\x1b[39m\n");
      expect(raw).toContain("\x1b[90mlang:\x1b[39m \x1b[94mTypeScript\x1b[39m");
      expect(raw).toContain("\x1b[90mlang:\x1b[39m \x1b[93mJavaScript\x1b[39m");
      expect(raw).toContain("\x1b[90mlang:\x1b[39m \x1b[95mKotlin\x1b[39m");
      expect(raw).toContain("\x1b[90mlang:\x1b[39m \x1b[90mUnknown\x1b[39m");
      expect(raw).toContain("\x1b[90mlang:\x1b[39m \x1b[90mnone\x1b[39m");
      expect(raw).not.toContain("meets thresholds");
      expect(io.out.mock.calls.flat().join("")).not.toContain("\x1b[");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("reports filtering reasons, skipped metadata, renamed repositories and ranking priority", async () => {
    const io = output();
    await writeFile(
      configPath,
      JSON.stringify({
        username: "nktnet1",
        minimumStars: 100,
        minimumMergedPRs: 2,
        includeRepositories: ["other/curated"],
        deprioritizedRepositories: ["other/curated", "other/small"],
        excludeRepositories: ["other/skip"],
        excludeOwners: ["skiporg"],
      }),
    );
    const names = [
      "other/skip",
      "skiporg/repo",
      "nktnet1/owned",
      "other/few",
      "other/small",
      "other/alias",
      "other/curated",
      "other/private",
    ];
    const items = names.flatMap((name) =>
      Array.from({ length: name === "other/few" ? 1 : 2 }, (_, index) => ({
        repository_url: `https://api.github.com/repos/${name}`,
        number: index + 1,
      })),
    );
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        total_count: items.length,
        incomplete_results: false,
        items,
      }),
    );
    const repo = (
      full_name: string,
      stargazers_count: number,
      isPrivate = false,
    ) =>
      Response.json({
        full_name,
        stargazers_count,
        language: null,
        description: null,
        private: isPrivate,
        visibility: isPrivate ? "private" : "public",
      });
    fetcher
      .mockResolvedValueOnce(repo("other/few", 500))
      .mockResolvedValueOnce(repo("other/small", 5))
      .mockResolvedValueOnce(repo("other/curated", 10))
      .mockResolvedValueOnce(repo("other/private", 5, true));
    expect(await run(args("generate"), {}, fetcher, io)).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(5);
    const log = logs(io);
    expect(log).toContain(
      "[skip] other/skip | Excluded (excluded repository, metadata skipped)\n    PRs: 2\n",
    );
    expect(log).toContain(
      "[skip] skiporg/repo | Excluded (excluded owner, metadata skipped)\n    PRs: 2\n",
    );
    expect(log).toContain(
      "[skip] nktnet1/owned | Excluded (own repository, metadata skipped)\n    PRs: 2\n",
    );
    expect(log).toMatch(
      /other\/few \(\d+\.\d{2}s\) \| Excluded \(below 2 merged PR minimum\)\n {4}stars: 500 \| PRs: 1 \| score: 3\.30 \| lang: none\n/,
    );
    expect(log).toMatch(
      /other\/small \(\d+\.\d{2}s\) \| Excluded \(below 100 star minimum\)\n {4}stars: 5 \| PRs: 2 \| score: 1\.73 \| lang: none\n/,
    );
    expect(log).toMatch(
      /other\/alias -> other\/curated \(\d+\.\d{2}s\) \| Included \(star exception\) \| Low priority\n {4}stars: 10 \| PRs: 2 \| score: 2\.00 \| lang: none\n/,
    );
    expect(log).toContain("other/curated [cache] | Included (star exception)");
    expect(log).toMatch(/other\/private .* \| Excluded \(not public\)/);
    expect(log).toContain(
      "Collected 1 repository with merged PRs (2 merged PRs)",
    );
    expect(io.out.mock.calls.flat().join("")).toContain(
      "**1 external repository**",
    );
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it.each([
    ["secondaryRepositories", "Secondary priority"],
    ["documentationRepositories", "Documentation priority"],
  ])(
    "reports %s priority for included repositories",
    async (priorityList, label) => {
      const io = output();
      await writeFile(
        configPath,
        JSON.stringify({
          username: "nktnet1",
          [priorityList]: ["OTHER/EXAMPLE"],
        }),
      );
      expect(await run(args("generate"), {}, fetchFixture(), io)).toBe(0);
      expect(logs(io)).toMatch(
        new RegExp(`other/example .* \\| Included \\| ${label}`),
      );
    },
  );
  it("does not write if the formatter fails", async () => {
    const io = output();
    const path = join(directory, "README.json");
    await writeFile(path, original);
    expect(
      await run(
        ["generate", "--config", configPath, "--readme", path, "--write"],
        {},
        fetchFixture(),
        io,
      ),
    ).toBe(1);
    expect(logs(io)).toContain("Formatting");
    expect(logs(io)).not.toContain("Writing");
    expect(await readFile(path, "utf8")).toBe(original);
  });
  it("does not write after a GitHub failure", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("forbidden", { status: 403 }));
    expect(await run(args("generate", "--write"), {}, fetcher, io)).toBe(1);
    expect(io.err.mock.calls.flat().join("")).toContain("HTTP 403");
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it("reports elapsed time on failed repository requests without writing", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "3600" },
        }),
      );
    expect(await run(args("generate", "--write"), {}, fetcher, io)).toBe(1);
    expect(logs(io)).toMatch(
      / {2}\[1\/1\] other\/example \(\d+\.\d{2}s\) \| Failed\n/,
    );
    expect(logs(io)).toMatch(/Total time: \d+\.\d{2}s\n/);
    expect(logs(io)).toContain("HTTP 429");
    expect(logs(io)).not.toContain("Collected");
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it("previews empty results but requires explicit permission to replace the README", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ total_count: 0, incomplete_results: false, items: [] }),
      );
    expect(await run(args("generate"), {}, fetcher, io)).toBe(0);
    expect(io.out.mock.calls.flat().join("")).toContain(
      "No matching public merged pull requests",
    );
    const cached = vi.fn<typeof fetch>();
    expect(await run(args("generate", "--write"), {}, cached, io)).toBe(1);
    expect(logs(io)).toContain("README was not updated");
    expect(await readFile(readmePath, "utf8")).toBe(original);
    expect(
      await run(args("generate", "--write", "--allow-empty"), {}, cached, io),
    ).toBe(0);
    expect(await readFile(readmePath, "utf8")).toContain(
      "No matching public merged pull requests",
    );
    expect(cached).not.toHaveBeenCalled();
  });
  it("protects the README when filters remove every repository", async () => {
    await writeFile(
      configPath,
      JSON.stringify({ username: "nktnet1", minimumStars: 100 }),
    );
    expect(
      await run(args("generate", "--write"), {}, fetchFixture(), output()),
    ).toBe(1);
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it("reports retry progress and continues after a transient rate limit", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "0" },
        }),
      )
      .mockResolvedValueOnce(metadata());
    expect(await run(args("generate", "--write"), {}, fetcher, io)).toBe(0);
    expect(logs(io)).toContain("Retry 2/3 in 0.00s (HTTP 429)");
    expect(logs(io)).toContain("Included");
    expect(await readFile(readmePath, "utf8")).toContain("other/example");
  });
  it("rejects invalid configuration and markers before requesting GitHub", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    await writeFile(configPath, "{}");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    await writeFile(configPath, JSON.stringify({ username: "nktnet1" }));
    await writeFile(readmePath, "invalid");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("handles non-Error fetch rejections", async () => {
    const io = output();
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce("offline");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    expect(io.err.mock.calls.flat().join("")).toContain("offline");
  });
});

it("writes a collapsed activity table and separate snapshot, and reuses them offline", async () => {
  await writeFile(
    configPath,
    JSON.stringify({
      username: "nktnet1",
      trackActivity: true,
      showLanguage: true,
    }),
  );
  const io = output();
  const env = { GH_TOKEN: "token" };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(
      Response.json({
        total_count: 2,
        incomplete_results: false,
        items: [
          {
            repository_url: "https://api.github.com/repos/other/example",
            number: 11,
          },
          {
            repository_url: "https://api.github.com/repos/other/issue-only",
            number: 8,
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          search: {
            discussionCount: 2,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              {
                number: 15,
                repository: {
                  nameWithOwner: "other/example",
                  visibility: "PUBLIC",
                },
              },
              {
                number: 19,
                repository: {
                  nameWithOwner: "other/discussion-only",
                  visibility: "PUBLIC",
                },
              },
            ],
          },
        },
      }),
    )
    .mockImplementationOnce(async () => {
      expect(logs(io)).toMatch(
        /Searching merged pull requests[\s\S]*Searching authored issues[\s\S]*Searching authored discussions[\s\S]*Fetching metadata for 3 repositories/,
      );
      expect(logs(io)).toContain("  [1/3] other/example");
      expect(logs(io)).not.toContain("  [2/3] other/issue-only");
      return metadata();
    })
    .mockImplementationOnce(async () => {
      expect(logs(io)).toContain("Fetching metadata for 3 repositories");
      expect(logs(io)).toMatch(
        / {2}\[1\/3\] other\/example \(\d+\.\d{2}s\) \| Included\n {4}stars: 10 \| PRs: 1 \| issues: 1 \| discussions: 1 \| score: 1\.64 \| lang: TypeScript\n/,
      );
      expect(logs(io)).toContain("  [2/3] other/issue-only");
      expect(logs(io)).not.toContain("  [3/3] other/discussion-only");
      return Response.json({
        full_name: "other/issue-only",
        private: false,
        visibility: "public",
        stargazers_count: 0,
        language: "Rust",
        description: "Issue project",
        topics: ["cli"],
        license: { name: "MIT License", spdx_id: "MIT" },
        homepage: "https://example.org/",
        forks_count: 5,
        archived: false,
        pushed_at: "2026-01-02T03:04:05Z",
      });
    })
    .mockImplementationOnce(async () => {
      expect(logs(io)).toMatch(
        / {2}\[2\/3\] other\/issue-only \(\d+\.\d{2}s\) \| Included\n {4}stars: 0 \| PRs: 0 \| issues: 1 \| discussions: 0 \| lang: Rust\n/,
      );
      expect(logs(io)).toContain("  [3/3] other/discussion-only");
      return Response.json({
        full_name: "other/discussion-only",
        private: false,
        visibility: "public",
        stargazers_count: 42,
        language: "Go",
        description: null,
        topics: [],
      });
    });
  expect(await run(args("generate"), env, fetcher, io)).toBe(0);
  expect(logs(io)).toMatch(
    / {2}\[3\/3\] other\/discussion-only \(\d+\.\d{2}s\) \| Included\n {4}stars: 42 \| PRs: 0 \| issues: 0 \| discussions: 1 \| lang: Go\n/,
  );
  expect(io.out.mock.calls.flat().join("")).toContain(
    "### Issues\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**2 external repositories** &middot; **2 issues**",
  );
  expect(await readFile(readmePath, "utf8")).toBe(original);
  await expect(
    readFile(join(directory, "contributions-data.json"), "utf8"),
  ).rejects.toMatchObject({ code: "ENOENT" });
  expect(
    await run(
      args("generate", "--write", "--offline"),
      env,
      vi.fn<typeof fetch>(),
      io,
    ),
  ).toBe(0);
  const readme = await readFile(readmePath, "utf8");
  expect(readme).toContain("other/example");
  expect(readme).toContain(
    "**1 external repository** &middot; **1 merged PR**",
  );
  const [prSection, activitySection] = readme.split(
    "### Issues\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**2 external repositories** &middot; **2 issues**",
  );
  expect(prSection).not.toContain("Discussions");
  expect(prSection).not.toContain("Issues");
  expect(activitySection).toMatch(
    /\| Repository\s*\|\s*Issues\s*\|\s*Stars\s*\|\s*Language\s*\|/,
  );
  expect(activitySection).toContain(
    "[1](https://github.com/other/example/issues?q=is%3Aissue+author%3Anktnet1)",
  );
  expect(activitySection).toContain(
    "### Discussions\n\n<details>\n<summary>View repositories</summary>\n\n<br>\n\n**2 external repositories** &middot; **2 discussions**",
  );
  expect(activitySection).toMatch(
    /\| Repository\s*\|\s*Discussions\s*\|\s*Stars\s*\|\s*Language\s*\|/,
  );
  expect(activitySection).toContain(
    "[1](https://github.com/other/example/discussions?discussions_q=author%3Anktnet1)",
  );
  expect(activitySection).toContain(
    "https://img.shields.io/github/stars/other/issue-only?",
  );
  expect(activitySection).toContain(
    "https://img.shields.io/github/stars/other/discussion-only?",
  );
  expect(activitySection).toContain("message=Rust&color=dea584");
  expect(activitySection).toContain("message=Go&color=00add8");
  expect(activitySection).toContain("</details>");
  const path = join(directory, "contributions-data.json");
  const data = JSON.parse(await readFile(path, "utf8"));
  expect(data.activity).toEqual([
    { name: "other/example", issues: [11], discussions: [15] },
    {
      name: "other/discussion-only",
      issues: [],
      discussions: [19],
      metadata: {
        stars: 42,
        language: "Go",
        description: null,
        topics: [],
      },
    },
    {
      name: "other/issue-only",
      issues: [8],
      discussions: [],
      metadata: {
        stars: 0,
        language: "Rust",
        description: "Issue project",
        topics: ["cli"],
        license: "MIT",
        homepage: "https://example.org/",
        forks: 5,
        archived: false,
        pushedAt: "2026-01-02T03:04:05Z",
      },
    },
  ]);
  expect(data.repositories).toHaveLength(1);
  expect(data.repositories[0].mergedPRs).toBe(1);
  expect(fetcher).toHaveBeenCalledTimes(6);
  expect(
    fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname),
  ).toEqual([
    "/search/issues",
    "/search/issues",
    "/graphql",
    "/repos/other/example",
    "/repos/other/issue-only",
    "/repos/other/discussion-only",
  ]);
  expect(logs(io)).toContain("Collected 2 repositories with issues");
  expect(logs(io)).toContain("Collected 2 repositories with discussions");
  expect(logs(io)).toMatch(
    /Searching authored issues for nktnet1\n {2}\[1\/1\] 2\/2 issues fetched \(\d+\.\d{2}s\)\n\nSearching authored discussions for nktnet1\n {2}\[1\/1\] 2\/2 discussions fetched \(\d+\.\d{2}s\)/,
  );
  const offline = vi.fn<typeof fetch>();
  expect(
    await run(args("generate", "--write", "--offline"), env, offline, io),
  ).toBe(0);
  expect(offline).not.toHaveBeenCalled();
  expect(logs(io)).toContain(
    "Searching authored issues for nktnet1\n  [cache] issues search\n",
  );
  expect(logs(io)).toContain(
    "Searching authored discussions for nktnet1\n  [cache] discussions search\n",
  );
  expect(logs(io)).toContain("  [2/3] other/issue-only [cache] | Included\n");
  expect(logs(io)).toContain(
    "  [3/3] other/discussion-only [cache] | Included\n",
  );
  expect(await readFile(readmePath, "utf8")).toBe(readme);
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual(data);
});

it.each([
  { ttl: 21600, flags: ["--refresh"] },
  { ttl: 0, flags: [] },
])(
  "reuses repository requests across contribution types with TTL $ttl and flags $flags",
  async ({ ttl, flags }) => {
    await writeFile(
      configPath,
      JSON.stringify({
        username: "nktnet1",
        trackActivity: true,
        cacheTtlSeconds: ttl,
        minimumStars: 100,
      }),
    );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          total_count: 2,
          incomplete_results: false,
          items: [
            {
              repository_url: "https://api.github.com/repos/old/alias",
              number: 1,
            },
            {
              repository_url: "https://api.github.com/repos/other/small",
              number: 2,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          total_count: 2,
          incomplete_results: false,
          items: [
            {
              repository_url: "https://api.github.com/repos/OTHER/CANONICAL",
              number: 3,
            },
            {
              repository_url: "https://api.github.com/repos/other/small",
              number: 4,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: {
            search: {
              discussionCount: 1,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 5,
                  repository: {
                    nameWithOwner: "other/small",
                    visibility: "PUBLIC",
                  },
                },
              ],
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          full_name: "other/canonical",
          private: false,
          visibility: "public",
          description: null,
          stargazers_count: 100,
          language: "Go",
          topics: [],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          full_name: "other/small",
          private: false,
          visibility: "public",
          description: null,
          stargazers_count: 0,
          language: "Rust",
          topics: [],
        }),
      );
    const io = output();
    expect(
      await run(
        args("generate", "--write", ...flags),
        { GH_TOKEN: "token" },
        fetcher,
        io,
      ),
    ).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(logs(io)).toMatch(
      /other\/small \(\d+\.\d{2}s\) \| Included \(PRs: below 100 star minimum\)/,
    );
    expect(logs(io)).toContain("other/canonical [cache] | Included");
    expect(
      fetcher.mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.includes("/repos/")),
    ).toEqual([
      "https://api.github.com/repos/old/alias",
      "https://api.github.com/repos/other/small",
    ]);
    const snapshot = JSON.parse(
      await readFile(join(directory, "contributions-data.json"), "utf8"),
    );
    expect(snapshot.repositories).toEqual([
      {
        name: "other/canonical",
        mergedPRs: 1,
        stars: 100,
        language: "Go",
        description: null,
        topics: [],
      },
    ]);
    expect(snapshot.activity).toEqual([
      {
        name: "other/small",
        issues: [4],
        discussions: [5],
        metadata: { stars: 0, language: "Rust", description: null, topics: [] },
      },
      { name: "other/canonical", issues: [3], discussions: [] },
    ]);
  },
);

it("logs skipped, renamed and failed activity repository metadata requests", async () => {
  await writeFile(
    configPath,
    JSON.stringify({
      username: "nktnet1",
      trackActivity: true,
      excludeOwners: ["skiporg"],
    }),
  );
  const io = output();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(
      Response.json({
        total_count: 3,
        incomplete_results: false,
        items: ["skiporg/repo", "old/alias", "other/failure"].map((name) => ({
          repository_url: `https://api.github.com/repos/${name}`,
          number: 1,
        })),
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          search: {
            discussionCount: 0,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [],
          },
        },
      }),
    )
    .mockResolvedValueOnce(metadata())
    .mockResolvedValueOnce(
      Response.json({
        ...(await metadata().json()),
        full_name: "skiporg/canonical",
      }),
    )
    .mockResolvedValueOnce(new Response("not found", { status: 404 }));
  expect(await run(args("generate"), { GH_TOKEN: "token" }, fetcher, io)).toBe(
    1,
  );
  expect(logs(io)).toContain(
    "  [skip] skiporg/repo | Excluded (excluded owner, metadata skipped)\n    PRs: 0 | issues: 1 | discussions: 0\n",
  );
  expect(logs(io)).toMatch(
    / {2}\[2\/3\] old\/alias -> skiporg\/canonical \(\d+\.\d{2}s\) \| Excluded \(excluded owner\)\n/,
  );
  expect(logs(io)).toMatch(
    / {2}\[3\/3\] other\/failure \(\d+\.\d{2}s\) \| Failed\n/,
  );
  expect(fetcher).toHaveBeenCalledTimes(6);
  expect(io.out).not.toHaveBeenCalled();
});

it("does not overwrite either artifact when activity collection fails", async () => {
  await writeFile(
    configPath,
    JSON.stringify({ username: "nktnet1", trackActivity: true }),
  );
  const path = join(directory, "contributions-data.json");
  await writeFile(path, "old snapshot");
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(
      Response.json({ total_count: 0, incomplete_results: false, items: [] }),
    )
    .mockResolvedValueOnce(Response.json({ errors: [{ message: "denied" }] }));
  const io = output();
  expect(
    await run(args("generate", "--write"), { GH_TOKEN: "token" }, fetcher, io),
  ).toBe(1);
  expect(await readFile(readmePath, "utf8")).toBe(original);
  expect(await readFile(path, "utf8")).toBe("old snapshot");
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(logs(io)).not.toContain("Fetching metadata");
});

it.skipIf(process.platform === "win32")(
  "generates and stages the README in a real commit regardless of staged paths",
  async () => {
    // Use the actual installed hook and CLI, with a cached API fixture and an
    // offline pnpm shim so the test cannot make network requests.
    expect(await run(args("generate"), {}, fetchFixture(), output())).toBe(0);
    const bin = join(directory, "bin");
    await mkdir(bin);
    await writeFile(
      join(bin, "pnpm"),
      `#!/bin/sh
case "$*" in
  'check'|'typecheck') exit 0 ;;
  'contributions generate --write') exec "$TEST_NODE" "$TEST_MAIN" generate --write --offline ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter),
      TEST_NODE: process.execPath,
      TEST_MAIN: fileURLToPath(new URL("../src/main.ts", import.meta.url)),
      LEFTHOOK: "1",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: join(directory, "gitconfig"),
      ...(process.features.typescript === false
        ? { NODE_OPTIONS: "--experimental-strip-types" }
        : {}),
    };
    // Use the same anonymous cache identity as the preview above.
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    const options = { cwd: directory, env, encoding: "utf8" } as const;
    const git = (...argv: string[]) => execFileSync("git", argv, options);
    const lefthook = await readFile(
      new URL("../lefthook.yaml", import.meta.url),
      "utf8",
    );
    await writeFile(join(directory, "lefthook.yaml"), lefthook);
    await writeFile(
      join(directory, ".gitignore"),
      "/bin/\n/.cache/\n/contributions-data.json\n",
    );
    git("init", "--quiet");
    git("config", "user.name", "Hook Test");
    git("config", "user.email", "hook@example.com");
    git(
      "add",
      "--",
      ".gitignore",
      "lefthook.yaml",
      "README.md",
      "contributions.json",
    );
    git("commit", "--quiet", "-m", "initial fixture");
    execFileSync(
      process.execPath,
      [fileURLToPath(import.meta.resolve("lefthook")), "install"],
      options,
    );
    await writeFile(join(directory, "notes.md"), "# Notes\n");
    await writeFile(join(directory, "unrelated.txt"), "not staged\n");
    git("add", "--", "notes.md");
    git("commit", "--quiet", "-m", "docs: add notes");
    const generated = await readFile(readmePath, "utf8");
    expect(generated).toContain("### Pull Requests");
    expect(generated).toContain("other/example");
    expect(git("show", "HEAD:README.md")).toBe(generated);
    expect(
      git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")
        .trim()
        .split("\n"),
    ).toEqual(["README.md", "notes.md"]);
    expect(git("status", "--short").trim()).toBe("?? unrelated.txt");

    // A failed generation must not create a commit or stage a stale README.
    const head = git("rev-parse", "HEAD");
    await rm(join(directory, ".cache"), { recursive: true });
    await writeFile(join(directory, "notes.md"), "# Updated notes\n");
    git("add", "--", "notes.md");
    const failedCommit = spawnSync(
      "git",
      ["commit", "--quiet", "-m", "docs: update notes"],
      options,
    );
    expect(failedCommit.error).toBeUndefined();
    expect(failedCommit.status).toBe(1);
    expect(
      stripVTControlCharacters(failedCommit.stdout + failedCommit.stderr),
    ).toContain("Offline cache miss for search: nktnet1");
    expect(git("rev-parse", "HEAD")).toBe(head);
    expect(git("diff", "--cached", "--name-only").trim()).toBe("notes.md");
    expect(await readFile(readmePath, "utf8")).toBe(generated);
  },
  20_000,
);
