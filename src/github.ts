import * as v from "valibot";
import {
  LoginSchema,
  type PullRequest,
  RepositoryNameSchema,
  RepositorySchema,
  SearchSchema,
} from "./schemas.ts";

const api = "https://api.github.com";
const pageSize = 100;
const searchLimit = 1000;

export const createClient = (
  fetcher: typeof fetch,
  token?: string,
  onPage?: (
    page: number,
    pages: number,
    fetched: number,
    total: number,
    elapsedMs: number,
  ) => void,
) => {
  const get = async (path: string) => {
    const headers = new Headers({
      Accept: "application/vnd.github+json",
      "User-Agent": "github-contributions",
    });
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const response = await fetcher(`${api}${path}`, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(
        `GitHub API returned HTTP ${response.status} for ${path.split("?")[0]}. Check token access and rate limits.`,
      );
    }
    const data: unknown = await response.json();
    return data;
  };

  return {
    search: async (username: string): Promise<PullRequest[]> => {
      const login = v.parse(LoginSchema, username);
      const query = `is:pr is:merged is:public author:${login} -user:${login}`;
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
          await get(`/search/issues?${params}`),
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
      onPage?.(1, pages, items.length, total, performance.now() - firstStarted);
      for (let page = 2; page <= pages; page += 1) {
        const started = performance.now();
        const next = await getPage(page);
        if (next.total_count !== total) {
          throw new Error(
            "Search results changed during pagination; retry generation.",
          );
        }
        items.push(...next.items);
        onPage?.(page, pages, items.length, total, performance.now() - started);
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
    },
    repository: async (name: string) => {
      const safeName = v.parse(RepositoryNameSchema, name);
      return v.parse(RepositorySchema, await get(`/repos/${safeName}`));
    },
  };
};
export type GitHubClient = ReturnType<typeof createClient>;
