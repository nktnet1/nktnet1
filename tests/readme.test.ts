import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  END,
  formatReadme,
  readConfig,
  readReadme,
  replaceSection,
  START,
  writeReadme,
} from "../src/readme.ts";

const before = `# Profile\n\n${START}\nold\n${END}\n\nFooter\n`;
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "contributions-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("README", () => {
  it("replaces only the marked content and preserves the rest", () => {
    expect(replaceSection(before, "one\ntwo")).toBe(
      before.replace("old", "one\ntwo"),
    );
    expect(replaceSection(before.replaceAll("\n", "\r\n"), "one\ntwo")).toBe(
      before.replace("old", "one\ntwo").replaceAll("\n", "\r\n"),
    );
  });
  it.each([
    "missing",
    END,
    `${END}\n${START}`,
    `${START}\n${START}\n${END}`,
    `${START}\n${END}\n${END}`,
    `prefix ${START}\n${END}`,
  ])("rejects malformed markers", (value) => {
    expect(() => replaceSection(value, "new")).toThrow(
      /exactly one ordered pair/,
    );
  });
  it.each(["\n", "\r\n"])(
    "formats the complete generated README with Biome, preserving its line ending",
    (newline) => {
      const path = join(directory, "README.md");
      const content =
        `# Profile\n${START}\n| A | B |\n| --- | ---: |\n| long | 1 |\n${END}\n`.replaceAll(
          "\n",
          newline,
        );
      const formatted = formatReadme(path, content);
      expect(formatted).toContain(`# Profile${newline}${newline}`);
      expect(formatted).toContain(`| A    |   B |${newline}`);
      expect(formatted).toContain(`| long |   1 |${newline}`);
      expect(formatReadme(path, formatted)).toBe(formatted);
      expect(formatted.replaceAll(newline, "")).not.toMatch(/[\r\n]/);
    },
  );
  it("reads and updates the README atomically and avoids redundant writes", async () => {
    const path = join(directory, "README.md");
    await writeFile(path, before);
    expect(await readReadme(path)).toBe(before);
    expect(await writeReadme(path, before, before)).toBe(false);
    const after = replaceSection(before, "new");
    expect(await writeReadme(path, before, after)).toBe(true);
    expect(await readFile(path, "utf8")).toBe(after);
    expect(await readdir(directory)).toEqual(["README.md"]);
  });
  it("refuses to overwrite concurrent changes and removes temporary files", async () => {
    const path = join(directory, "README.md");
    await writeFile(path, "changed");
    await expect(
      writeReadme(path, before, replaceSection(before, "new")),
    ).rejects.toThrow(/changed during generation/);
    expect(await readFile(path, "utf8")).toBe("changed");
    expect(await readdir(directory)).toEqual(["README.md"]);
  });
});

describe("configuration", () => {
  it("validates JSON and applies defaults", async () => {
    const path = join(directory, "config.json");
    await writeFile(path, JSON.stringify({ username: "nktnet1" }));
    expect(await readConfig(path)).toEqual({
      username: "nktnet1",
      excludeRepositories: [],
      excludeOwners: [],
      minimumStars: 0,
      includeRepositories: [],
      secondaryRepositories: [],
      documentationRepositories: [],
      deprioritizedRepositories: [],
      minimumMergedPRs: 1,
      trackActivity: false,
      sortBy: "weighted",
      showDescriptions: false,
      showStars: true,
      showLanguage: false,
      cacheTtlSeconds: 21600,
      languageOverrides: {},
      maxPRLinks: 0,
    });
  });
  it("accepts a configured interactive view URL", async () => {
    const path = join(directory, "config.json");
    const pagesUrl = "https://example.org/contributions/";
    await writeFile(path, JSON.stringify({ username: "nktnet1", pagesUrl }));
    expect((await readConfig(path)).pagesUrl).toBe(pagesUrl);
  });
  it.each([0, 60, 86400])(
    "accepts a custom cache TTL of %i seconds",
    async (cacheTtlSeconds) => {
      const path = join(directory, "config.json");
      await writeFile(
        path,
        JSON.stringify({ username: "example", cacheTtlSeconds }),
      );
      expect((await readConfig(path)).cacheTtlSeconds).toBe(cacheTtlSeconds);
    },
  );
  it.each([
    { username: "ok", cacheTtlSeconds: -1 },
    { username: "ok", cacheTtlSeconds: 1.5 },
    { username: "ok", cacheTtlSeconds: "21600" },
    { username: "a b" },
    { username: "ok", pagesUrl: "javascript:alert(1)" },
    { username: "ok", pagesUrl: "/contributions/" },
    { username: "ok", pagesUrl: "https://example.org/with space" },
    {
      username: "ok",
      pagesUrl: "https://example.org/>[link](https://evil.example)",
    },
    {
      username: "ok",
      pagesUrl: "https://example.org/\n<!-- contributions:end -->",
    },
    { username: "ok", unknown: true },
    { username: "ok", excludeRepositories: ["bad"] },
    { username: "ok", secondaryRepositories: ["bad"] },
    { username: "ok", documentationRepositories: ["bad"] },
    { username: "ok", deprioritizedRepositories: ["bad"] },
    { username: "ok", excludeOwners: ["x/y"] },
    { username: "ok", minimumMergedPRs: 0 },
    { username: "ok", maxPRLinks: -1 },
    { username: "ok", previewLimit: 10 },
    { username: "ok", sortBy: "recent" },
    { username: "ok", showLanguage: "true" },
  ])("rejects invalid configuration", async (value) => {
    const path = join(directory, "config.json");
    await writeFile(path, JSON.stringify(value));
    await expect(readConfig(path)).rejects.toThrow();
  });
});
