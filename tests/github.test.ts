import { describe, expect, it, vi } from "vitest";
import { createClient } from "../src/github.ts";

const item = (number: number, repo = "other/example") => ({
  repository_url: `https://api.github.com/repos/${repo}`,
  number,
});
const page = (items: unknown[], total = items.length, incomplete = false) =>
  Response.json({ total_count: total, incomplete_results: incomplete, items });

const mockFetch = () => vi.fn<typeof fetch>();

describe("GitHub REST client", () => {
  it("requests only external public merged PRs and authenticates when configured", async () => {
    const fetcher = mockFetch().mockResolvedValueOnce(page([item(1)]));
    const client = createClient(fetcher, "token");
    expect(await client.search("example")).toEqual([
      { repository_url: "other/example", number: 1 },
    ]);
    const [input, options] = fetcher.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin).toBe("https://api.github.com");
    expect(url.pathname).toBe("/search/issues");
    expect(url.searchParams.get("q")).toBe(
      "is:pr is:merged is:public author:example -user:example",
    );
    expect(url.searchParams.get("per_page")).toBe("100");
    expect(url.searchParams.get("page")).toBe("1");
    expect(new Headers(options?.headers).get("authorization")).toBe(
      "Bearer token",
    );
  });

  it("paginates to the complete result count without a token", async () => {
    const fetcher = mockFetch()
      .mockResolvedValueOnce(
        page(
          Array.from({ length: 100 }, (_, i) => item(i + 1)),
          101,
        ),
      )
      .mockResolvedValueOnce(page([item(101)], 101));
    expect(await createClient(fetcher).search("example")).toHaveLength(101);
    expect(
      new URL(String(fetcher.mock.calls[1][0])).searchParams.get("page"),
    ).toBe("2");
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).has("authorization"),
    ).toBe(false);
  });

  it("returns an empty result for a successful empty search", async () => {
    const fetcher = mockFetch().mockResolvedValueOnce(page([]));
    expect(await createClient(fetcher).search("example")).toEqual([]);
  });

  it.each([
    [() => page([], 1, true), /incomplete search/],
    [() => page([], 1001), /1,000-result limit/],
    [() => page([item(1), item(1)], 2), /missing or duplicate/],
    [() => page([], 1), /missing or duplicate/],
    [
      () =>
        page([{ repository_url: "https://evil.example/repos/x/y", number: 1 }]),
      /Invalid/,
    ],
    [
      () =>
        new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "3600" },
        }),
      /HTTP 429/,
    ],
  ])(
    "rejects unsafe or incomplete search responses",
    async (response, error) => {
      const fetcher = mockFetch().mockResolvedValueOnce(response());
      await expect(createClient(fetcher).search("example")).rejects.toThrow(
        error,
      );
    },
  );

  it("rejects a changed result count across pages", async () => {
    const fetcher = mockFetch()
      .mockResolvedValueOnce(
        page(
          Array.from({ length: 100 }, (_, i) => item(i + 1)),
          101,
        ),
      )
      .mockResolvedValueOnce(page([item(101)], 102));
    await expect(createClient(fetcher).search("example")).rejects.toThrow(
      /changed during pagination/,
    );
  });

  it("validates the username before making a network request", async () => {
    const fetcher = mockFetch();
    await expect(createClient(fetcher).search("a b")).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("defaults missing topics and rejects malformed topics", async () => {
    const metadata = {
      full_name: "Other/Example",
      private: false,
      visibility: "public",
      description: null,
      stargazers_count: 123,
      language: "TypeScript",
    };
    const fetcher = mockFetch()
      .mockResolvedValueOnce(Response.json(metadata))
      .mockResolvedValueOnce(Response.json({ ...metadata, topics: [123] }));
    const client = createClient(fetcher);
    expect(await client.repository("other/example")).toEqual({
      ...metadata,
      topics: [],
    });
    await expect(client.repository("other/example")).rejects.toThrow();
  });
  it.each([
    { license: { name: "MIT" } },
    { homepage: 123 },
    { forks_count: -1 },
    { archived: "false" },
    { pushed_at: "yesterday" },
  ])("rejects malformed extended metadata (%j)", async (extra) => {
    const fetcher = mockFetch().mockResolvedValueOnce(
      Response.json({
        full_name: "Other/Example",
        private: false,
        visibility: "public",
        description: null,
        stargazers_count: 123,
        language: "TypeScript",
        ...extra,
      }),
    );
    await expect(
      createClient(fetcher).repository("other/example"),
    ).rejects.toThrow();
  });
  it("retrieves and validates repository metadata", async () => {
    const metadata = {
      full_name: "Other/Example",
      private: false,
      visibility: "public",
      description: null,
      stargazers_count: 123,
      language: "TypeScript",
      topics: ["typescript", "web-framework"],
      license: { name: "MIT License", spdx_id: "MIT" },
      homepage: "https://example.org/",
      forks_count: 12,
      archived: true,
      pushed_at: "2026-01-02T03:04:05Z",
    };
    const fetcher = mockFetch().mockResolvedValueOnce(
      Response.json({ ...metadata, extra: true }),
    );
    expect(await createClient(fetcher).repository("other/example")).toEqual(
      metadata,
    );
    expect(fetcher.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/other/example",
    );
    await expect(
      createClient(fetcher).repository("owner/.."),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("GitHub retries", () => {
  const setup = (fetcher: ReturnType<typeof mockFetch>) => {
    const wait = vi
      .fn<(delayMs: number) => Promise<void>>()
      .mockResolvedValue(undefined);
    const retry = vi.fn();
    return {
      wait,
      retry,
      client: createClient(fetcher, undefined, undefined, retry, wait),
    };
  };
  it("retries transient server and network errors with increasing delays", async () => {
    const fetcher = mockFetch()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(page([item(1)]));
    const { client, wait, retry } = setup(fetcher);
    expect(await client.search("example")).toHaveLength(1);
    expect(wait.mock.calls).toEqual([[1000], [2000]]);
    expect(retry.mock.calls).toEqual([
      [2, 1000, "network or timeout failure"],
      [3, 2000, "HTTP 503"],
    ]);
  });
  it("retries a request timeout", async () => {
    const fetcher = mockFetch()
      .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
      .mockResolvedValueOnce(page([]));
    const { client, wait } = setup(fetcher);
    expect(await client.search("example")).toEqual([]);
    expect(wait.mock.calls).toEqual([[1000]]);
  });
  it("does not retry unrelated exceptions or malformed JSON", async () => {
    for (const error of [
      new Error("bug"),
      new DOMException("abort", "AbortError"),
    ]) {
      const { client, wait } = setup(mockFetch().mockRejectedValueOnce(error));
      await expect(client.search("example")).rejects.toThrow(error.message);
      expect(wait).not.toHaveBeenCalled();
    }
    const { client, wait } = setup(
      mockFetch().mockResolvedValueOnce(new Response("invalid json")),
    );
    await expect(client.search("example")).rejects.toThrow();
    expect(wait).not.toHaveBeenCalled();
  });
  it.each([500, 502, 503, 504])(
    "honours Retry-After on HTTP %s",
    async (status) => {
      const fetcher = mockFetch()
        .mockResolvedValueOnce(
          new Response("error", { status, headers: { "Retry-After": "7" } }),
        )
        .mockResolvedValueOnce(page([]));
      const { client, wait } = setup(fetcher);
      await client.search("example");
      expect(wait.mock.calls).toEqual([[7000]]);
    },
  );
  it.each([403, 429])(
    "honours Retry-After on rate limited HTTP %s",
    async (status) => {
      const { client, wait } = setup(
        mockFetch()
          .mockResolvedValueOnce(
            new Response("rate limited", {
              status,
              headers: { "Retry-After": "9" },
            }),
          )
          .mockResolvedValueOnce(page([])),
      );
      await client.search("example");
      expect(wait.mock.calls).toEqual([[9000]]);
    },
  );
  it("honours an HTTP-date Retry-After", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    try {
      const { client, wait } = setup(
        mockFetch()
          .mockResolvedValueOnce(
            new Response("rate limited", {
              status: 429,
              headers: {
                "Retry-After": new Date(Date.now() + 5000).toUTCString(),
              },
            }),
          )
          .mockResolvedValueOnce(page([])),
      );
      await client.search("example");
      expect(wait.mock.calls).toEqual([[5000]]);
    } finally {
      now.mockRestore();
    }
  });
  it("backs off for a secondary rate limit without valid Retry-After", async () => {
    const fetcher = mockFetch().mockImplementation(
      async () =>
        new Response("secondary rate limit", {
          status: 403,
          headers: { "Retry-After": "invalid" },
        }),
    );
    const { client, wait, retry } = setup(fetcher);
    await expect(client.search("example")).rejects.toThrow(/HTTP 403/);
    expect(wait.mock.calls).toEqual([[60_000], [120_000]]);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("waits for primary quota reset, taking the later Retry-After into account", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    try {
      for (const [after, delay] of [
        [undefined, 6000],
        ["9", 9000],
      ] as const) {
        const headers = new Headers({
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Date.now() / 1000 + 5),
        });
        if (after !== undefined) {
          headers.set("Retry-After", after);
        }
        const { client, wait } = setup(
          mockFetch()
            .mockResolvedValueOnce(
              new Response("rate limited", { status: 403, headers }),
            )
            .mockResolvedValueOnce(page([])),
        );
        await client.search("example");
        expect(wait.mock.calls).toEqual([[delay]]);
      }
    } finally {
      now.mockRestore();
    }
  });
  it("does not guess when the primary quota resets or retry before a long server delay", async () => {
    for (const headers of [
      { "X-RateLimit-Remaining": "0" },
      { "Retry-After": "121" },
    ]) {
      const { client, wait } = setup(
        mockFetch().mockResolvedValueOnce(
          new Response("rate limited", {
            status: 429,
            headers: new Headers(
              Object.entries(headers).filter(
                (entry): entry is [string, string] => entry[1] !== undefined,
              ),
            ),
          }),
        ),
      );
      await expect(client.search("example")).rejects.toThrow(/HTTP 429/);
      expect(wait).not.toHaveBeenCalled();
    }
  });
  it("handles a failed error-body read without losing the HTTP status", async () => {
    const response = new Response("forbidden", { status: 403 });
    vi.spyOn(response, "text").mockRejectedValueOnce(
      new Error("body unavailable"),
    );
    const { client, wait } = setup(mockFetch().mockResolvedValueOnce(response));
    await expect(client.search("example")).rejects.toThrow(/HTTP 403/);
    expect(wait).not.toHaveBeenCalled();
  });
});

const discussion = (
  number: number,
  nameWithOwner = "other/example",
  visibility = "PUBLIC",
) => ({ number, repository: { nameWithOwner, visibility } });
const discussionPage = (
  nodes: unknown[],
  total = nodes.length,
  hasNextPage = false,
  endCursor: string | null = null,
) =>
  Response.json({
    data: {
      search: {
        discussionCount: total,
        nodes,
        pageInfo: { hasNextPage, endCursor },
      },
    },
  });

describe("GitHub issue and discussion searches", () => {
  it("requests issues of either state and reports each issue search page", async () => {
    const fetcher = mockFetch()
      .mockResolvedValueOnce(
        page(
          Array.from({ length: 100 }, (_, i) => item(i + 1)),
          101,
        ),
      )
      .mockResolvedValueOnce(page([item(101)], 101));
    const progress = vi.fn();
    expect(
      await createClient(fetcher, "token", progress).searchIssues("example"),
    ).toHaveLength(101);
    expect(
      new URL(String(fetcher.mock.calls[0][0])).searchParams.get("q"),
    ).toBe("is:issue is:public author:example -user:example");
    expect(progress.mock.calls).toEqual([
      ["issue", 1, 2, 100, 101, expect.any(Number)],
      ["issue", 2, 2, 101, 101, expect.any(Number)],
    ]);
  });
  it("uses authenticated cursor pagination and discards non-public discussions", async () => {
    const fetcher = mockFetch()
      .mockResolvedValueOnce(
        discussionPage(
          [discussion(1), discussion(2, "other/private", "PRIVATE")],
          3,
          true,
          "next",
        ),
      )
      .mockResolvedValueOnce(discussionPage([discussion(3)], 3));
    const progress = vi.fn();
    expect(
      await createClient(fetcher, "token", progress).searchDiscussions(
        "example",
      ),
    ).toEqual([
      { repository_url: "other/example", number: 1 },
      { repository_url: "other/example", number: 3 },
    ]);
    expect(progress.mock.calls).toEqual([
      ["discussion", 1, 2, 2, 3, expect.any(Number)],
      ["discussion", 2, 2, 3, 3, expect.any(Number)],
    ]);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.github.com/graphql");
    expect(options?.method).toBe("POST");
    expect(new Headers(options?.headers).get("authorization")).toBe(
      "Bearer token",
    );
    expect(new Headers(options?.headers).get("content-type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(options?.body))).toMatchObject({
      query: expect.stringContaining("type: DISCUSSION"),
      variables: {
        query: "is:public author:example -user:example",
        after: null,
      },
    });
    expect(
      JSON.parse(String(fetcher.mock.calls[1][1]?.body)).variables.after,
    ).toBe("next");
  });
  it("requires an authenticated token", async () => {
    const fetcher = mockFetch();
    await expect(
      createClient(fetcher).searchDiscussions("example"),
    ).rejects.toThrow(/requires GH_TOKEN/);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("supports an empty complete discussion search", async () => {
    const progress = vi.fn();
    expect(
      await createClient(
        mockFetch().mockResolvedValueOnce(discussionPage([])),
        "token",
        progress,
      ).searchDiscussions("example"),
    ).toEqual([]);
    expect(progress).toHaveBeenCalledExactlyOnceWith(
      "discussion",
      1,
      1,
      0,
      0,
      expect.any(Number),
    );
  });
  it.each([
    [
      () => [Response.json({ errors: [{ message: "denied" }], data: null })],
      /search failed/,
    ],
    [() => [Response.json({ data: null })], /search failed/],
    [() => [discussionPage([], 1001)], /1,000-result limit/],
    [() => [discussionPage([], 1)], /missing results/],
    [
      () => [discussionPage([discussion(1), discussion(1)], 2)],
      /duplicate results/,
    ],
    [() => [discussionPage([discussion(1)], 2, true, null)], /invalid cursor/],
    [
      () => [discussionPage([discussion(1)], 1, true, "next")],
      /invalid cursor/,
    ],
    [() => [discussionPage([], 2, true, "next")], /invalid cursor/],
    [
      () => [
        discussionPage([discussion(1)], 3, true, "next"),
        discussionPage([discussion(2)], 3, true, "next"),
      ],
      /invalid cursor/,
    ],
    [
      () => [
        discussionPage([discussion(1)], 2, true, "next"),
        discussionPage([discussion(2)], 3),
      ],
      /changed during pagination/,
    ],
  ])(
    "rejects incomplete or invalid GraphQL searches",
    async (responses, error) => {
      const fetcher = mockFetch();
      for (const response of responses()) {
        fetcher.mockResolvedValueOnce(response);
      }
      await expect(
        createClient(fetcher, "token").searchDiscussions("example"),
      ).rejects.toThrow(error);
    },
  );
});
