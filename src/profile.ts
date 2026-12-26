import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import * as v from "valibot";
import { type Contribution, languageFor } from "./contributions.ts";
import { type Config, ProfileSchema } from "./schemas.ts";

export const PROFILE_FILENAME = "contributions-data.json";

export const createProfile = (config: Config, items: Contribution[]) =>
  v.parse(ProfileSchema, {
    username: config.username,
    repositories: items.map(({ repository, numbers }) => ({
      name: repository.full_name,
      stars: repository.stargazers_count,
      mergedPRs: numbers.length,
      language: languageFor(config, repository),
      description: repository.description,
    })),
  });

export const writeProfile = async (path: string, data: unknown) => {
  const content = `${JSON.stringify(v.parse(ProfileSchema, data), null, 2)}\n`;
  const before = await readFile(path, "utf8").catch((error: unknown) => {
    if (v.is(v.object({ code: v.literal("ENOENT") }), error)) {
      return undefined;
    }
    throw error;
  });
  if (before === content) {
    return false;
  }
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, { flag: "wx", mode: 0o644 });
    await rename(temporary, path);
    return true;
  } finally {
    await rm(temporary, { force: true });
  }
};
