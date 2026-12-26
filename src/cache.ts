import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as v from "valibot";
import type { GitHubClient } from "./github.ts";
import { CachedPullRequestSchema, RepositorySchema } from "./schemas.ts";

const SearchCacheSchema = v.pipe(
  v.array(CachedPullRequestSchema),
  v.maxLength(1000),
  v.check(
    (items) =>
      new Set(
        items.map(
          (item) => `${item.repository_url.toLowerCase()}#${item.number}`,
        ),
      ).size === items.length,
  ),
);
const PublicRepositorySchema = v.pipe(
  RepositorySchema,
  v.check(
    (repository) => !repository.private && repository.visibility === "public",
  ),
);

type CacheKind = "search" | "issues" | "discussions" | "repository";

interface CacheOptions {
  directory: string;
  ttlSeconds: number;
  refresh: boolean;
  offline?: boolean;
  token: string | undefined;
  onHit: (kind: CacheKind, ageMs: number) => void;
  onWarning: () => void;
}

// Share repository lookups for a single generation, including refreshes and
// runs without a persistent cache. Known aliases share the canonical entry.
export const reuseRepositoryRequests = (
  client: GitHubClient,
  onReuse: () => void,
): GitHubClient => {
  const requests = new Map<string, ReturnType<GitHubClient["repository"]>>();
  return {
    ...client,
    repository: (name) => {
      const key = name.toLowerCase();
      const existing = requests.get(key);
      if (existing !== undefined) {
        onReuse();
        return existing;
      }
      const pending = client.repository(name).then(
        (repository) => {
          const canonical = repository.full_name.toLowerCase();
          if (!requests.has(canonical)) {
            requests.set(canonical, pending);
          }
          return repository;
        },
        (error: unknown) => {
          requests.delete(key);
          throw error;
        },
      );
      requests.set(key, pending);
      return pending;
    },
  };
};

export const cacheClient = (
  client: GitHubClient,
  options: CacheOptions,
): GitHubClient => {
  if (options.ttlSeconds === 0) {
    if (options.offline) {
      throw new Error(
        "Offline generation requires an enabled cache (cacheTtlSeconds > 0).",
      );
    }
    return client;
  }
  // Scope entries to the credential without persisting the credential itself.
  const scope = createHash("sha256")
    .update(JSON.stringify([1, options.token ?? null]))
    .digest("hex");
  const load = async <T>(
    kind: CacheKind,
    key: string,
    schema: v.GenericSchema<unknown, T>,
    fetchValue: () => Promise<T>,
  ): Promise<T> => {
    const name = createHash("sha256")
      .update(
        JSON.stringify([
          scope,
          kind,
          key.toLowerCase(),
          ...(kind === "repository" ? [3] : []),
        ]),
      )
      .digest("hex");
    const path = join(options.directory, `${name}.json`);
    const entrySchema = v.strictObject({
      storedAt: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
      data: schema,
    });
    if (!options.refresh) {
      const text = await readFile(path, "utf8").catch(() => undefined);
      if (text !== undefined) {
        const entry = v.safeParse(entrySchema, parseJson(text));
        if (entry.success) {
          const age = Date.now() - entry.output.storedAt;
          if (
            age >= 0 &&
            (options.offline || age < options.ttlSeconds * 1000)
          ) {
            options.onHit(kind, age);
            return entry.output.data;
          }
        }
      }
    }
    if (options.offline) {
      throw new Error(
        `Offline cache miss for ${kind}: ${key}. Run generation online to populate the cache.`,
      );
    }
    const data = await fetchValue();
    const checked = v.safeParse(entrySchema, { storedAt: Date.now(), data });
    // Never cache incomplete searches or non-public repository metadata.
    if (!checked.success) {
      await rm(path, { force: true }).catch(options.onWarning);
    } else {
      const temporary = `${path}.${randomUUID()}.tmp`;
      try {
        await mkdir(options.directory, { recursive: true, mode: 0o700 });
        await writeFile(temporary, JSON.stringify(checked.output), {
          flag: "wx",
          mode: 0o600,
        });
        await rename(temporary, path);
      } catch {
        options.onWarning();
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined);
      }
    }
    return data;
  };
  return {
    search: (username) =>
      load("search", username, SearchCacheSchema, () =>
        client.search(username),
      ),
    searchIssues: (username) =>
      load("issues", username, SearchCacheSchema, () =>
        client.searchIssues(username),
      ),
    searchDiscussions: (username) =>
      load("discussions", username, SearchCacheSchema, () =>
        client.searchDiscussions(username),
      ),
    repository: (name) =>
      load("repository", name, PublicRepositorySchema, () =>
        client.repository(name),
      ),
  };
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
