import { setTimeout as sleep } from "node:timers/promises";
import * as v from "valibot";
import {
  DiscussionSearchSchema,
  LoginSchema,
  type PullRequest,
  RepositoryNameSchema,
  RepositorySchema,
  SearchSchema,
} from "./schemas.ts";

const api = "https://api.github.com";
const pageSize = 100;
const searchLimit = 1000;
const maxAttempts = 3;
const maxRetryDelay = 120_000;

const secondsHeader = (value: string | null) => {
  const parsed = v.safeParse(
    v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number), v.safeInteger()),
    value,
  );
  return parsed.success ? parsed.output : undefined;
};

const retryAfter = (value: string | null) => {
  const seconds = secondsHeader(value);
  if (seconds !== undefined) {
    return seconds * 1000;
  }
  if (value === null) {
    return undefined;
  }
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
};

const responseDelay = async (response: Response, attempt: number) => {
  // Consume the failed response before issuing another request.
  const body = await response.text().catch(() => "");
  const after = retryAfter(response.headers.get("retry-after"));
  if (response.status === 403 || response.status === 429) {
    const exhausted = response.headers.get("x-ratelimit-remaining") === "0";
    const reset = secondsHeader(response.headers.get("x-ratelimit-reset"));
    if (exhausted) {
      // Do not guess when the primary quota resets.
      return reset === undefined
        ? undefined
        : Math.max(after ?? 0, reset * 1000 - Date.now() + 1000);
    }
    if (
      response.status === 429 ||
      after !== undefined ||
      /secondary rate limit/i.test(body)
    ) {
      return after ?? 60_000 * 2 ** (attempt - 1);
    }
  }
  if ([500, 502, 503, 504].includes(response.status)) {
    return Math.max(after ?? 0, 1000 * 2 ** (attempt - 1));
  }
  return undefined;
};

const isTransient = (error: unknown) =>
  error instanceof TypeError ||
  (error instanceof DOMException && error.name === "TimeoutError");

type SearchKind = "pr" | "issue" | "discussion";

export const createClient = (
  fetcher: typeof fetch,
  token?: string,
  onPage?: (
    kind: SearchKind,
    page: number,
    pages: number,
    fetched: number,
    total: number,
    elapsedMs: number,
  ) => void,
  onRetry?: (attempt: number, delayMs: number, reason: string) => void,
  wait: (delayMs: number) => Promise<unknown> = sleep,
) => {
  const request = async (path: string, body?: object) => {
    const headers = new Headers({
      Accept: "application/vnd.github+json",
      "User-Agent": "github-contributions",
    });
    if (body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    for (let attempt = 1; ; attempt += 1) {
      let failure: unknown;
      let delay: number | undefined;
      let reason: string;
      try {
        const response = await fetcher(`${api}${path}`, {
          headers,
          ...(body === undefined
            ? {}
            : { method: "POST", body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(30_000),
        });
        if (response.ok) {
          const data: unknown = await response.json();
          return data;
        }
        reason = `HTTP ${response.status}`;
        failure = new Error(
          `GitHub API returned ${reason} for ${path.split("?")[0]}. Check token access and rate limits.`,
        );
        delay = await responseDelay(response, attempt);
      } catch (error) {
        failure = error;
        reason = "network or timeout failure";
        delay = isTransient(error) ? 1000 * 2 ** (attempt - 1) : undefined;
      }
      if (
        attempt >= maxAttempts ||
        delay === undefined ||
        delay > maxRetryDelay
      ) {
        throw failure;
      }
      onRetry?.(attempt + 1, delay, reason);
      await wait(delay);
    }
  };

  const searchItems = async (
    username: string,
    kind: "pr" | "issue",
  ): Promise<PullRequest[]> => {
    const login = v.parse(LoginSchema, username);
    const query = `${kind === "pr" ? "is:pr is:merged" : "is:issue"} is:public author:${login} -user:${login}`;
    const getPage = async (page: number) => {
      const params = new URLSearchParams({
        q: query,
        per_page: String(pageSize),
        page: String(page),
        sort: "created",
        order: "asc",
      });
      const result = v.parse(
        SearchSchema,
        await request(`/search/issues?${params}`),
      );
      if (result.incomplete_results) {
        throw new Error(
          "GitHub returned incomplete search results; README was not updated. Retry later.",
        );
      }
      if (result.total_count > searchLimit) {
        throw new Error(
          "GitHub search exceeds its 1,000-result limit. Partition the search before generating a complete list.",
        );
      }
      return result;
    };
    const firstStarted = performance.now();
    const first = await getPage(1);
    const total = first.total_count;
    const items = [...first.items];
    const pages = Math.max(1, Math.ceil(total / pageSize));
    onPage?.(
      kind,
      1,
      pages,
      items.length,
      total,
      performance.now() - firstStarted,
    );
    for (let page = 2; page <= pages; page += 1) {
      const started = performance.now();
      const next = await getPage(page);
      if (next.total_count !== total) {
        throw new Error(
          "Search results changed during pagination; retry generation.",
        );
      }
      items.push(...next.items);
      onPage?.(
        kind,
        page,
        pages,
        items.length,
        total,
        performance.now() - started,
      );
    }
    const keys = new Set(
      items.map(
        (item) => `${item.repository_url.toLowerCase()}#${item.number}`,
      ),
    );
    if (items.length !== total || keys.size !== total) {
      throw new Error(
        "Search pagination returned missing or duplicate results; retry generation.",
      );
    }
    return items;
  };

  const searchDiscussions = async (
    username: string,
  ): Promise<PullRequest[]> => {
    const login = v.parse(LoginSchema, username);
    if (!token) {
      throw new Error(
        "Tracking discussions requires GH_TOKEN or GITHUB_TOKEN with public Discussions read access.",
      );
    }
    const query = `is:public author:${login} -user:${login}`;
    const items: PullRequest[] = [];
    const keys = new Set<string>();
    const cursors = new Set<string>();
    let after: string | null = null;
    let total: number | undefined;
    for (let page = 1; ; page += 1) {
      const started = performance.now();
      const result: v.InferOutput<typeof DiscussionSearchSchema> = v.parse(
        DiscussionSearchSchema,
        await request("/graphql", {
          query: `query AuthoredDiscussions($query: String!, $after: String) {
          search(query: $query, type: DISCUSSION, first: ${pageSize}, after: $after) {
            discussionCount
            pageInfo { hasNextPage endCursor }
            nodes { ... on Discussion { number repository { nameWithOwner visibility } } }
          }
        }`,
          variables: { query, after },
        }),
      );
      if (result.errors.length > 0 || !result.data) {
        throw new Error(
          "GitHub Discussions search failed; check token access and rate limits.",
        );
      }
      const { discussionCount, nodes, pageInfo } = result.data.search;
      if (discussionCount > searchLimit) {
        throw new Error(
          "GitHub Discussions search exceeds its 1,000-result limit. Partition the search before generating a complete list.",
        );
      }
      total ??= discussionCount;
      if (total !== discussionCount) {
        throw new Error(
          "Discussion search results changed during pagination; retry generation.",
        );
      }
      for (const node of nodes) {
        const name = node.repository.nameWithOwner;
        const key = `${name.toLowerCase()}#${node.number}`;
        if (keys.has(key)) {
          throw new Error(
            "Discussion pagination returned duplicate results; retry generation.",
          );
        }
        keys.add(key);
        if (node.repository.visibility === "PUBLIC") {
          items.push({ repository_url: name, number: node.number });
        }
      }
      onPage?.(
        "discussion",
        page,
        Math.max(
          page + Number(pageInfo.hasNextPage),
          Math.ceil(total / pageSize),
        ),
        keys.size,
        total,
        performance.now() - started,
      );
      if (!pageInfo.hasNextPage) {
        break;
      }
      if (
        !pageInfo.endCursor ||
        cursors.has(pageInfo.endCursor) ||
        keys.size >= discussionCount ||
        nodes.length === 0
      ) {
        throw new Error(
          "Discussion pagination returned an invalid cursor or result count; retry generation.",
        );
      }
      after = pageInfo.endCursor;
      cursors.add(after);
    }
    if (keys.size !== total) {
      throw new Error(
        "Discussion pagination returned missing results; retry generation.",
      );
    }
    return items;
  };

  return {
    search: (username: string) => searchItems(username, "pr"),
    searchIssues: (username: string) => searchItems(username, "issue"),
    searchDiscussions,
    repository: async (name: string) => {
      const safeName = v.parse(RepositoryNameSchema, name);
      return v.parse(RepositorySchema, await request(`/repos/${safeName}`));
    },
  };
};
export type GitHubClient = ReturnType<typeof createClient>;
