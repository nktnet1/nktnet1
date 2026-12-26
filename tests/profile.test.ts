import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProfile, writeProfile } from "../src/profile.ts";
import { ConfigSchema, ProfileSchema } from "../src/schemas.ts";

let directory: string;
beforeEach(async () => {
  directory = await realpath(
    await mkdtemp(join(tmpdir(), "contribution-profile-")),
  );
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const profile = createProfile(
  v.parse(ConfigSchema, {
    username: "example",
    languageOverrides: { "other/list": "Markdown" },
  }),
  [
    {
      repository: {
        full_name: "other/list",
        private: false,
        visibility: "public",
        description: "A curated list of projects",
        stargazers_count: 10,
        language: null,
        topics: ["self-hosted", "awesome-list", "self-hosted"],
      },
      numbers: [4, 2],
    },
  ],
);

describe("Public Pages snapshot", () => {
  it("validates the synthetic offline build fixture", async () => {
    const fixture = JSON.parse(
      await readFile(
        new URL("./fixtures/contributions-data.json", import.meta.url),
        "utf8",
      ),
    );
    const parsed = v.parse(ProfileSchema, fixture);
    expect(parsed.repositories).toHaveLength(1);
    expect(parsed.activity).toHaveLength(2);
  });
  it("exports only the validated public display data with language overrides", () => {
    expect(profile).toEqual({
      username: "example",
      repositories: [
        {
          name: "other/list",
          stars: 10,
          mergedPRs: 2,
          language: "Markdown",
          description: "A curated list of projects",
          topics: ["awesome-list", "self-hosted"],
        },
      ],
    });
    expect(
      v.safeParse(ProfileSchema, { ...profile, secret: "no" }).success,
    ).toBe(false);
    expect(
      v.safeParse(ProfileSchema, {
        ...profile,
        repositories: [{ ...profile.repositories[0], name: "bad/path/extra" }],
      }).success,
    ).toBe(false);
  });
  it.each([
    [":rainbow: A curated list of projects", "🌈 A curated list of projects"],
    [":+1::thumbsup: :-1: :woman_technologist:", "👍👍 👎 👩‍💻"],
    [
      ":unknown_emoji: :constructor: :__proto__:",
      ":unknown_emoji: :constructor: :__proto__:",
    ],
    [
      "Unicode 🌈, :RAINBOW:, :rocket and 12:30",
      "Unicode 🌈, :RAINBOW:, :rocket and 12:30",
    ],
    ["", ""],
    [null, null],
  ])("normalises description %j to %j", (description, expected) => {
    const config = v.parse(ConfigSchema, { username: "example" });
    const repository = {
      full_name: "other/list",
      private: false,
      visibility: "public" as const,
      description,
      stargazers_count: 10,
      language: null,
      topics: [],
    };
    expect(
      createProfile(config, [{ repository, numbers: [1] }]).repositories[0]
        .description,
    ).toBe(expected);
  });
  it("includes public repository details and applies a YAML override", () => {
    const config = v.parse(ConfigSchema, {
      username: "example",
      languageOverrides: {
        "awesome-selfhosted/awesome-selfhosted-data": "YAML",
      },
    });
    const repository = {
      full_name: "awesome-selfhosted/awesome-selfhosted-data",
      private: false,
      visibility: "public" as const,
      description: null,
      language: "Makefile",
      stargazers_count: 42,
      topics: [],
      license: { name: "MIT License", spdx_id: "MIT" },
      homepage: "https://example.org/",
      forks_count: 0,
      archived: true,
      pushed_at: "2026-01-02T03:04:05Z",
    };
    const result = createProfile(config, [{ repository, numbers: [1] }])
      .repositories[0];
    expect(result).toEqual({
      name: repository.full_name,
      stars: 42,
      mergedPRs: 1,
      language: "YAML",
      description: null,
      topics: [],
      license: "MIT",
      homepage: "https://example.org/",
      forks: 0,
      archived: true,
      pushedAt: "2026-01-02T03:04:05Z",
    });
    for (const spdx_id of [null, "NOASSERTION"]) {
      const other = createProfile(config, [
        {
          repository: {
            ...repository,
            license: { name: "Custom license", spdx_id },
            homepage: "javascript:alert(1)",
            pushed_at: null,
          },
          numbers: [1],
        },
      ]).repositories[0];
      expect(other.license).toBe("Custom license");
      expect(other.homepage).toBeUndefined();
      expect(other.pushedAt).toBeUndefined();
    }
    const missing = createProfile(config, [
      {
        repository: { ...repository, license: null, homepage: "" },
        numbers: [1],
      },
    ]).repositories[0];
    expect(missing.license).toBeUndefined();
    expect(missing.homepage).toBeUndefined();
    expect(
      v.safeParse(ProfileSchema, {
        username: "example",
        repositories: [{ ...result, homepage: "javascript:alert(1)" }],
      }).success,
    ).toBe(false);
  });
  it("accepts older snapshots without descriptions and rejects invalid descriptions", () => {
    const legacy = {
      username: "example",
      repositories: [
        { name: "other/list", stars: 10, mergedPRs: 2, language: null },
      ],
    };
    expect(
      v.parse(ProfileSchema, legacy).repositories[0].description,
    ).toBeNull();
    expect(v.parse(ProfileSchema, legacy).repositories[0].topics).toEqual([]);
    expect(
      v.parse(ProfileSchema, {
        ...legacy,
        repositories: [{ ...legacy.repositories[0], description: null }],
      }).repositories[0].description,
    ).toBeNull();
    expect(
      v.safeParse(ProfileSchema, {
        ...legacy,
        repositories: [{ ...legacy.repositories[0], description: 123 }],
      }).success,
    ).toBe(false);
  });
  it("rejects malformed topics in the snapshot", () => {
    expect(
      v.safeParse(ProfileSchema, {
        ...profile,
        repositories: [{ ...profile.repositories[0], topics: [123] }],
      }).success,
    ).toBe(false);
  });
  it("writes atomically and skips unchanged data", async () => {
    const path = join(directory, "data.json");
    expect(await writeProfile(path, profile)).toBe(true);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(profile);
    expect(await writeProfile(path, profile)).toBe(false);
    expect(await writeProfile(path, { ...profile, repositories: [] })).toBe(
      true,
    );
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual({
      ...profile,
      repositories: [],
    });
  });
  it("rejects invalid data and non-missing read failures", async () => {
    const path = join(directory, "data.json");
    await expect(writeProfile(path, {})).rejects.toThrow();
    await mkdir(path);
    await expect(writeProfile(path, profile)).rejects.toThrow();
  });
  it("reports a write failure for an absent parent directory", async () => {
    await expect(
      writeProfile(join(directory, "absent", "data.json"), profile),
    ).rejects.toThrow();
  });
});
