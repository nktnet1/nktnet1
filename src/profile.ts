import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import * as v from "valibot";
import { type Contribution, languageFor } from "./contributions.ts";
import { expandEmojiShortcodes } from "./emoji.ts";
import {
  type Activity,
  type Config,
  HomepageSchema,
  ProfileSchema,
  type Repository,
} from "./schemas.ts";

export const PROFILE_FILENAME = "contributions-data.json";

const licenseLabel = (license: Repository["license"]) => {
  if (!license) {
    return undefined;
  }
  return license.spdx_id && license.spdx_id !== "NOASSERTION"
    ? license.spdx_id
    : license.name;
};

const homepageLink = (homepage: Repository["homepage"]) => {
  const parsed = v.safeParse(HomepageSchema, homepage);
  return parsed.success ? parsed.output : undefined;
};

export const createProfile = (
  config: Config,
  items: Contribution[],
  activity?: Activity,
) =>
  v.parse(ProfileSchema, {
    username: config.username,
    activity,
    repositories: items.map(({ repository, numbers }) => ({
      name: repository.full_name,
      stars: repository.stargazers_count,
      mergedPRs: numbers.length,
      language: languageFor(config, repository),
      description:
        repository.description === null
          ? null
          : expandEmojiShortcodes(repository.description),
      topics: [...new Set(repository.topics)].sort(),
      license: licenseLabel(repository.license),
      homepage: homepageLink(repository.homepage),
      forks: repository.forks_count,
      archived: repository.archived,
      pushedAt: repository.pushed_at ?? undefined,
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
