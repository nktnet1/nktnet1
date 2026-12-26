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
      },
      numbers: [4, 2],
    },
  ],
);

describe("Public Pages snapshot", () => {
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
