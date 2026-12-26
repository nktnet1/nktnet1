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
    [() => new Response("rate limited", { status: 429 }), /HTTP 429/],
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

  it("retrieves and validates repository metadata", async () => {
    const metadata = {
      full_name: "Other/Example",
      private: false,
      visibility: "public",
      description: null,
      stargazers_count: 123,
      language: "TypeScript",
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
