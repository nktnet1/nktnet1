import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheClient, reuseRepositoryRequests } from "../src/cache.ts";
import type { GitHubClient } from "../src/github.ts";
import { ConfigSchema, type Repository } from "../src/schemas.ts";

let directory: string;
beforeEach(async () => {
  directory = await realpath(
    await mkdtemp(join(tmpdir(), "contributions-cache-")),
  );
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});
const repo: Repository = {
  full_name: "other/example",
  private: false,
  visibility: "public",
  description: null,
  stargazers_count: 100,
  language: null,
  topics: ["self-hosted"],
  license: { name: "MIT License", spdx_id: "MIT" },
  homepage: "https://example.org/",
  forks_count: 0,
  archived: false,
  pushed_at: "2026-01-02T03:04:05Z",
};
const prs = [{ repository_url: "other/example", number: 1 }];
const fixture = () => ({
  search: vi.fn<GitHubClient["search"]>().mockResolvedValue(prs),
  searchIssues: vi.fn<GitHubClient["searchIssues"]>().mockResolvedValue(prs),
  searchDiscussions: vi
    .fn<GitHubClient["searchDiscussions"]>()
    .mockResolvedValue(prs),
  repository: vi.fn<GitHubClient["repository"]>().mockResolvedValue(repo),
});
const options = (
  overrides: Partial<Parameters<typeof cacheClient>[1]> = {},
) => ({
  directory: join(directory, "cache"),
  ttlSeconds: 3600,
  refresh: false,
  token: "secret-token",
  onHit: vi.fn(),
  onWarning: vi.fn(),
  ...overrides,
});
const onlyFile = async (path: string) => join(path, (await readdir(path))[0]);

describe("local GitHub cache", () => {
  it("persists validated searches and metadata between clients, without storing the token", async () => {
    const opts = options();
    const client = fixture();
    const first = cacheClient(client, opts);
    expect(await first.search("nktnet1")).toEqual(prs);
    expect(await first.repository("other/example")).toEqual(repo);
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(client.repository).toHaveBeenCalledTimes(1);
    expect(opts.onHit).not.toHaveBeenCalled();
    const next = fixture();
    const second = cacheClient(next, opts);
    expect(await second.search("NKTNET1")).toEqual(prs);
    expect(await second.repository("OTHER/EXAMPLE")).toEqual(repo);
    expect(next.search).not.toHaveBeenCalled();
    expect(next.repository).not.toHaveBeenCalled();
    expect(opts.onHit).toHaveBeenCalledWith("search", expect.any(Number));
    expect(opts.onHit).toHaveBeenCalledWith("repository", expect.any(Number));
    const files = await readdir(opts.directory);
    expect(files).toHaveLength(2);
    for (const file of files) {
      expect(file).toMatch(/^[a-f0-9]{64}\.json$/);
      expect(await readFile(join(opts.directory, file), "utf8")).not.toContain(
        "secret-token",
      );
    }
  });
  it("refreshes pre-details repository entries without invalidating cached searches", async () => {
    const opts = options();
    const client = fixture();
    const first = cacheClient(client, opts);
    await first.search("nktnet1");
    const scope = createHash("sha256")
      .update(JSON.stringify([1, opts.token]))
      .digest("hex");
    const oldName = createHash("sha256")
      .update(JSON.stringify([scope, "repository", "other/example", 2]))
      .digest("hex");
    const {
      license: _license,
      homepage: _homepage,
      forks_count: _forks,
      archived: _archived,
      pushed_at: _pushed,
      ...oldData
    } = repo;
    await writeFile(
      join(opts.directory, `${oldName}.json`),
      JSON.stringify({ storedAt: Date.now(), data: oldData }),
    );
    const next = fixture();
    const second = cacheClient(next, opts);
    expect(await second.search("nktnet1")).toEqual(prs);
    expect(next.search).not.toHaveBeenCalled();
    expect(await second.repository("other/example")).toEqual(repo);
    expect(next.repository).toHaveBeenCalledTimes(1);
    expect(await second.repository("other/example")).toEqual(repo);
    expect(next.repository).toHaveBeenCalledTimes(1);
  });
  it("uses expired entries offline but rejects missing and invalid entries without fetching", async () => {
    const client = fixture();
    const opts = options();
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now - 7200_000);
    await cacheClient(client, opts).repository("other/example");
    clock.mockReturnValue(now);
    const offline = fixture();
    const cached = cacheClient(offline, { ...opts, offline: true });
    expect(await cached.repository("other/example")).toEqual(repo);
    await expect(cached.search("nktnet1")).rejects.toThrow(
      "Offline cache miss for search: nktnet1",
    );
    await writeFile(await onlyFile(opts.directory), "invalid JSON");
    await expect(cached.repository("other/example")).rejects.toThrow(
      "Offline cache miss for repository: other/example",
    );
    expect(offline.search).not.toHaveBeenCalled();
    expect(offline.repository).not.toHaveBeenCalled();
  });
  it.each([undefined, 60, 86400])(
    "applies the configured TTL (%s) to all searches and repository details",
    async (ttl) => {
      const config = v.parse(ConfigSchema, {
        username: "example",
        cacheTtlSeconds: ttl,
      });
      const opts = options({ ttlSeconds: config.cacheTtlSeconds });
      const now = 1_800_000_000_000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      const client = fixture();
      const load = async () => {
        const cached = cacheClient(client, opts);
        await cached.search("example");
        await cached.searchIssues("example");
        await cached.searchDiscussions("example");
        return cached.repository("other/example");
      };
      expect(await load()).toEqual(repo);
      client.repository.mockResolvedValue({ ...repo, stargazers_count: 101 });
      clock.mockReturnValue(now + (ttl ?? 21600) * 1000 - 1);
      expect(await load()).toEqual(repo);
      for (const mock of Object.values(client)) {
        expect(mock).toHaveBeenCalledTimes(1);
      }
      clock.mockReturnValue(now + (ttl ?? 21600) * 1000);
      expect(await load()).toEqual({ ...repo, stargazers_count: 101 });
      for (const mock of Object.values(client)) {
        expect(mock).toHaveBeenCalledTimes(2);
      }
    },
  );
  it("does not share cache across credentials or search users", async () => {
    const client = fixture();
    const opts = options();
    await cacheClient(client, opts).search("nktnet1");
    await cacheClient(client, opts).search("another-user");
    await cacheClient(client, { ...opts, token: "different" }).search(
      "nktnet1",
    );
    await cacheClient(client, { ...opts, token: undefined }).search("nktnet1");
    expect(client.search).toHaveBeenCalledTimes(4);
  });
  it("bypasses and replaces entries on refresh, and disables all caching with a zero TTL", async () => {
    const client = fixture();
    const opts = options();
    await cacheClient(client, opts).repository("other/example");
    client.repository.mockResolvedValue({ ...repo, stargazers_count: 200 });
    expect(
      await cacheClient(client, { ...opts, refresh: true }).repository(
        "other/example",
      ),
    ).toMatchObject({ stargazers_count: 200 });
    expect(
      await cacheClient(client, opts).repository("other/example"),
    ).toMatchObject({ stargazers_count: 200 });
    const disabled = cacheClient(client, { ...opts, ttlSeconds: 0 });
    expect(disabled).toBe(client);
    await disabled.repository("other/example");
    expect(client.repository).toHaveBeenCalledTimes(3);
  });
  it.each([-1, 3600_000, 3600_001])(
    "refetches expired or future-dated cache entries (age %d)",
    async (age) => {
      const client = fixture();
      const opts = options();
      const now = 1_800_000_000_000;
      vi.spyOn(Date, "now").mockReturnValue(now - age);
      await cacheClient(client, opts).search("nktnet1");
      vi.mocked(Date.now).mockReturnValue(now);
      await cacheClient(client, opts).search("nktnet1");
      expect(client.search).toHaveBeenCalledTimes(2);
    },
  );
  it.each([
    "not JSON",
    JSON.stringify({
      storedAt: 0,
      data: [{ repository_url: "invalid", number: 1 }],
    }),
    JSON.stringify({ storedAt: 0, data: [...prs, ...prs] }),
    JSON.stringify({
      storedAt: 0,
      data: Array.from({ length: 1001 }, (_, i) => ({
        repository_url: "other/example",
        number: i + 1,
      })),
    }),
  ])("refetches corrupt or invalid cached search entries", async (contents) => {
    const client = fixture();
    const opts = options();
    await cacheClient(client, opts).search("nktnet1");
    await writeFile(await onlyFile(opts.directory), contents);
    expect(await cacheClient(client, opts).search("nktnet1")).toEqual(prs);
    expect(client.search).toHaveBeenCalledTimes(2);
  });
  it.each([
    { private: true, visibility: "private" as const },
    { private: false, visibility: "internal" as const },
  ])(
    "never persists non-public metadata and invalidates the previous cached value",
    async (fields) => {
      const client = fixture();
      const opts = options();
      await cacheClient(client, opts).repository("other/example");
      client.repository.mockResolvedValue({ ...repo, ...fields });
      expect(
        await cacheClient(client, { ...opts, refresh: true }).repository(
          "other/example",
        ),
      ).toMatchObject(fields);
      expect(await readdir(opts.directory)).toEqual([]);
      expect(
        await cacheClient(client, opts).repository("other/example"),
      ).toMatchObject(fields);
      expect(client.repository).toHaveBeenCalledTimes(3);
    },
  );
  it("does not cache failed requests and retries them on the next invocation", async () => {
    const client = fixture();
    const opts = options();
    client.search.mockRejectedValueOnce(new Error("Incomplete search"));
    await expect(cacheClient(client, opts).search("nktnet1")).rejects.toThrow(
      "Incomplete search",
    );
    expect(await cacheClient(client, opts).search("nktnet1")).toEqual(prs);
    expect(client.search).toHaveBeenCalledTimes(2);
  });
  it("continues without a cache if the cache directory cannot be created", async () => {
    const client = fixture();
    const opts = options();
    await mkdir(opts.directory);
    await rm(opts.directory, { recursive: true });
    await writeFile(opts.directory, "not a directory");
    expect(await cacheClient(client, opts).search("nktnet1")).toEqual(prs);
    expect(opts.onWarning).toHaveBeenCalledOnce();
  });
});

it("caches issues and discussions separately from PRs and supports offline reads", async () => {
  const opts = options();
  const first = fixture();
  const cached = cacheClient(first, opts);
  const issues = [{ repository_url: "other/example", number: 2 }];
  const discussions = [{ repository_url: "other/example", number: 3 }];
  first.searchIssues.mockResolvedValue(issues);
  first.searchDiscussions.mockResolvedValue(discussions);
  expect(await cached.search("example")).toEqual(prs);
  expect(await cached.searchIssues("example")).toEqual(issues);
  expect(await cached.searchDiscussions("example")).toEqual(discussions);
  const next = fixture();
  const offline = cacheClient(next, { ...opts, offline: true });
  expect(await offline.searchIssues("example")).toEqual(issues);
  expect(await offline.searchDiscussions("example")).toEqual(discussions);
  expect(next.searchIssues).not.toHaveBeenCalled();
  expect(next.searchDiscussions).not.toHaveBeenCalled();
  expect(opts.onHit).toHaveBeenCalledWith("issues", expect.any(Number));
  expect(opts.onHit).toHaveBeenCalledWith("discussions", expect.any(Number));
});

describe("generation-wide repository lookups", () => {
  it("shares in-flight requests, case variants and resolved canonical names", async () => {
    const client = fixture();
    const onReuse = vi.fn();
    const shared = reuseRepositoryRequests(client, onReuse);
    const first = shared.repository("old/alias");
    const second = shared.repository("OLD/ALIAS");
    expect(second).toBe(first);
    expect(await first).toEqual(repo);
    expect(await shared.repository("OTHER/EXAMPLE")).toEqual(repo);
    expect(await shared.repository("old/alias")).toEqual(repo);
    expect(client.repository).toHaveBeenCalledExactlyOnceWith("old/alias");
    expect(onReuse).toHaveBeenCalledTimes(3);
    expect(await shared.search("example")).toEqual(prs);
    expect(client.search).toHaveBeenCalledExactlyOnceWith("example");
  });
  it("keeps an existing canonical request and retries failed lookups", async () => {
    const client = fixture();
    const shared = reuseRepositoryRequests(client, vi.fn());
    client.repository.mockRejectedValueOnce(new Error("failed"));
    await expect(shared.repository("other/example")).rejects.toThrow("failed");
    const canonical = shared.repository("other/example");
    expect(await canonical).toEqual(repo);
    expect(await shared.repository("old/alias")).toEqual(repo);
    expect(shared.repository("other/example")).toBe(canonical);
    expect(client.repository).toHaveBeenCalledTimes(3);
  });
});
