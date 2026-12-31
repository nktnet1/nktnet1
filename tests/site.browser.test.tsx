import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../pages/style.css";
import { mount } from "../src/mount.tsx";
import type { Profile } from "../src/schemas.ts";
import { App } from "../src/site.tsx";
import { themeKey } from "../src/theme.ts";

const profile: Profile = {
  username: "example",
  repositories: [
    {
      name: "owner/beta",
      stars: 100,
      mergedPRs: 29,
      language: "TypeScript",
      description: "Database scheduling",
      topics: ["self-hosted", "orchestration"],
    },
    {
      name: "other/alpha",
      stars: 1000,
      mergedPRs: 2,
      language: "Go",
      description: "PDF converter",
      topics: ["document-conversion"],
    },
    {
      name: "owner/none",
      stars: 0,
      mergedPRs: 3,
      language: null,
      description: null,
      topics: [],
    },
    {
      name: "owner/zeta",
      stars: 10,
      mergedPRs: 2,
      language: "TypeScript",
      description: "Authentication framework",
      topics: [],
    },
  ],
};
beforeEach(() => {
  localStorage.removeItem(themeKey);
  document.documentElement.removeAttribute("data-theme");
});
afterEach(() => {
  localStorage.removeItem(themeKey);
  document.documentElement.removeAttribute("data-theme");
});
const names = () =>
  Array.from(
    document.querySelectorAll(
      "tbody tr > td:first-child:not([colspan]) > div > a",
    ),
    (element) => element.textContent,
  );

describe("Static contribution site", () => {
  it("renders the full table in the original order with accessible links and language labels", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(
        page.getByRole("heading", {
          name: "External Contributions",
        }),
      )
      .toBeVisible();
    await expect
      .element(
        page.getByText("36 pull requests across 4 public repositories.", {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect
      .element(page.getByText(/merged pull requests/i))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "@example" }))
      .toHaveAttribute("href", "https://github.com/example");
    await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
    expect(names()).toEqual([
      "owner/beta",
      "other/alpha",
      "owner/none",
      "owner/zeta",
    ]);
    await expect
      .element(page.getByRole("link", { name: "29", exact: true }))
      .toHaveAttribute(
        "href",
        "https://github.com/owner/beta/pulls?q=is%3Apr+is%3Amerged+author%3Aexample",
      );
    await expect
      .element(page.getByRole("img", { name: "1,000 stars at last refresh" }))
      .toHaveAttribute("loading", "lazy");
    await expect
      .element(page.getByRole("columnheader", { name: "Language" }))
      .toBeVisible();
    const links = Array.from(document.querySelectorAll("main a"));
    expect(links).toHaveLength(14);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });
  it("uses singular summary labels and shows the count even when a search matches every repository", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App
          profile={{
            ...profile,
            repositories: [{ ...profile.repositories[0], mergedPRs: 1 }],
          }}
        />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(page.getByText("1 pull request across 1 public repository."))
      .toBeVisible();
    const status = page.getByRole("status");
    await expect.element(status).toBeEmptyDOMElement();
    const search = page.getByRole("searchbox", { name: "Search", exact: true });
    await search.fill("beta");
    await expect.element(status).toHaveTextContent("1 of 1 repository");
    await search.fill("   ");
    await expect.element(status).toBeEmptyDOMElement();
    await expect.poll(names).toEqual(["owner/beta"]);
  });
  it.each([390, 1024])(
    "aligns filter control heights and spaces the unfiltered table at %ipx",
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 600);
      try {
        await render(
          <NuqsTestingAdapter hasMemory>
            <App profile={profile} />
          </NuqsTestingAdapter>,
        );
        const search = page.getByRole("searchbox", {
          name: "Search",
          exact: true,
        });
        const languages = page.getByRole("button", { name: "Languages" });
        const status = page.getByRole("status");
        const section = page.getByRole("region", {
          name: "External contributions table",
        });
        const bottomOfControls = () =>
          Math.max(
            search.element().getBoundingClientRect().bottom,
            languages.element().getBoundingClientRect().bottom,
          );
        const tableGap = () =>
          section.element().getBoundingClientRect().top - bottomOfControls();
        const rem = Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        );
        const mainStyle = getComputedStyle(page.getByRole("main").element());
        expect(Number.parseFloat(mainStyle.paddingTop)).toBeCloseTo(
          (width === 390 ? 1.5 : 2.5) * rem,
        );
        expect(Number.parseFloat(mainStyle.paddingBottom)).toBeCloseTo(
          (width === 390 ? 2 : 3) * rem,
        );
        expect(search.element().getBoundingClientRect().height).toBeCloseTo(
          2.25 * rem,
        );
        expect(languages.element().getBoundingClientRect().height).toBeCloseTo(
          search.element().getBoundingClientRect().height,
        );
        await expect.element(status).toBeEmptyDOMElement();
        expect(tableGap()).toBeCloseTo(1.5 * rem);
        await search.fill("beta");
        await expect.element(status).toHaveTextContent("1 of 4 repositories");
        const statusBounds = status.element().getBoundingClientRect();
        expect(statusBounds.top - bottomOfControls()).toBeCloseTo(0.75 * rem);
        expect(
          section.element().getBoundingClientRect().top - statusBounds.bottom,
        ).toBeCloseTo(0.75 * rem);
        await search.fill("");
        await expect.element(status).toBeEmptyDOMElement();
        expect(tableGap()).toBeCloseTo(1.5 * rem);
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );
  it("cycles each column through ascending, descending and default order", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    const original = names();
    const cases = [
      {
        name: "Stars",
        asc: ["owner/none", "owner/zeta", "owner/beta", "other/alpha"],
        desc: ["other/alpha", "owner/beta", "owner/zeta", "owner/none"],
      },
      {
        name: "Pull Requests",
        asc: ["other/alpha", "owner/zeta", "owner/none", "owner/beta"],
        desc: ["owner/beta", "owner/none", "other/alpha", "owner/zeta"],
      },
      {
        name: "Repository",
        asc: ["other/alpha", "owner/beta", "owner/none", "owner/zeta"],
        desc: ["owner/zeta", "owner/none", "owner/beta", "other/alpha"],
      },
      {
        name: "Language",
        asc: ["owner/none", "other/alpha", "owner/beta", "owner/zeta"],
        desc: ["owner/beta", "owner/zeta", "other/alpha", "owner/none"],
      },
    ];
    for (const column of cases) {
      const header = page.getByRole("columnheader", {
        name: column.name,
        exact: true,
      });
      const button = page.getByRole("button", {
        name: column.name,
        exact: true,
      });
      await button.click();
      await expect.poll(names).toEqual(column.asc);
      await expect.element(header).toHaveAttribute("aria-sort", "ascending");
      await button.click();
      await expect.poll(names).toEqual(column.desc);
      await expect.element(header).toHaveAttribute("aria-sort", "descending");
      await button.click();
      await expect.poll(names).toEqual(original);
      await expect.element(header).not.toHaveAttribute("aria-sort");
    }
    const stars = page.getByRole("button", { name: "Stars", exact: true });
    const repository = page.getByRole("button", {
      name: "Repository",
      exact: true,
    });
    await stars.click();
    await repository.click();
    await expect.poll(names).toEqual(cases[2].asc);
    await expect
      .element(page.getByRole("columnheader", { name: "Stars" }))
      .not.toHaveAttribute("aria-sort");
    await expect
      .element(page.getByRole("columnheader", { name: "Repository" }))
      .toHaveAttribute("aria-sort", "ascending");
    await expect
      .element(page.getByRole("button", { name: "Sort", exact: true }))
      .not.toBeInTheDocument();
  });
  it("expands multiple descriptions independently across sorting and filtering", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    const alpha = page.getByRole("button", {
      name: "Description for other/alpha",
    });
    const beta = page.getByRole("button", {
      name: "Description for owner/beta",
    });
    const alphaDescription = page.getByText("PDF converter", { exact: true });
    const betaDescription = page.getByText("Database scheduling", {
      exact: true,
    });
    const alphaLink = page.getByRole("link", { name: "other/alpha" });
    await expect.element(alphaLink).toHaveAttribute("title", "PDF converter");
    expect(alphaLink.element().nextElementSibling).toBe(alpha.element());
    expect(alpha.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(
      alphaLink.element().getBoundingClientRect().right,
    );
    await expect
      .element(page.getByRole("button", { name: "Description for owner/none" }))
      .not.toBeInTheDocument();
    await expect.element(alpha).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(alpha)
      .toHaveAttribute("aria-controls", "description-other/alpha");
    await expect.element(alphaDescription).not.toBeVisible();
    await alpha.click();
    await expect.element(alpha).toHaveAttribute("aria-expanded", "true");
    await expect.element(alphaDescription).toBeVisible();
    await expect
      .element(page.getByText("document-conversion", { exact: true }))
      .toBeVisible();
    await expect.element(betaDescription).not.toBeVisible();
    await beta.click();
    await expect.element(alphaDescription).toBeVisible();
    await expect.element(betaDescription).toBeVisible();
    await expect.element(alpha).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Enter}");
    await expect.element(betaDescription).not.toBeVisible();
    await expect.element(beta).toHaveAttribute("aria-expanded", "false");
    await expect.element(alphaDescription).toBeVisible();
    await userEvent.keyboard(" ");
    await expect.element(betaDescription).toBeVisible();
    const stars = page.getByRole("button", { name: "Stars", exact: true });
    await stars.click();
    await expect
      .poll(names)
      .toEqual(["owner/none", "owner/zeta", "owner/beta", "other/alpha"]);
    await expect.element(betaDescription).toBeVisible();
    await expect.element(alphaDescription).toBeVisible();
    await page
      .getByRole("searchbox", { name: "Search", exact: true })
      .fill("PDF converter");
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect.element(betaDescription).not.toBeInTheDocument();
    await expect.element(alphaDescription).toBeVisible();
    await page.getByRole("searchbox", { name: "Search", exact: true }).fill("");
    await expect.element(betaDescription).toBeVisible();
    await expect.element(alphaDescription).toBeVisible();
    await beta.click();
    await expect.element(betaDescription).not.toBeVisible();
    await expect.element(alphaDescription).toBeVisible();
    await alpha.click();
    await expect.element(alphaDescription).not.toBeVisible();
  });
  it.each([390, 1024])(
    "keeps column widths and positions stable when toggling details at %ipx",
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 600);
      try {
        const description =
          "Authentication and authorisation for services. ".repeat(20);
        const topic = "long-repository-topic-".repeat(20);
        const homepage = `https://example.org/${"documentation-".repeat(30)}?version=latest#installation`;
        await render(
          <NuqsTestingAdapter hasMemory>
            <App
              profile={{
                ...profile,
                repositories: [
                  { ...profile.repositories[0], description, topics: [topic] },
                  {
                    ...profile.repositories[1],
                    license: "Apache-2.0",
                    homepage,
                  },
                ],
              }}
            />
          </NuqsTestingAdapter>,
        );
        // Use fixed local badge images so remote image loading cannot affect layout.
        for (const image of document.querySelectorAll<HTMLImageElement>(
          "tbody img",
        )) {
          image.src =
            "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='20'/%3E";
          await image.decode();
        }
        const columnBounds = () =>
          Array.from(document.querySelectorAll("thead th"), (header) => {
            const { left, width } = header.getBoundingClientRect();
            return { left, width };
          });
        const section = page.getByRole("region", {
          name: "External contributions table",
        });
        const scrollWidth = section.element().scrollWidth;
        const collapsed = columnBounds();
        expect(collapsed).toHaveLength(4);
        const beta = page.getByRole("button", {
          name: "Description for owner/beta",
        });
        const alpha = page.getByRole("button", {
          name: "Description for other/alpha",
        });
        const details = page.getByText(topic, { exact: true });
        await beta.click();
        await expect.element(details).toBeVisible();
        expect(columnBounds()).toEqual(collapsed);
        expect(section.element().scrollWidth).toBe(scrollWidth);
        await alpha.click();
        await expect.element(page.getByText("Apache-2.0")).toBeVisible();
        const website = page.getByRole("link", { name: homepage, exact: true });
        await expect.element(website).toBeVisible();
        await expect.element(website).toHaveAttribute("href", homepage);
        expect(website.element().getClientRects().length).toBeGreaterThan(1);
        expect(columnBounds()).toEqual(collapsed);
        expect(section.element().scrollWidth).toBe(scrollWidth);
        await beta.click();
        await expect.element(details).not.toBeVisible();
        expect(columnBounds()).toEqual(collapsed);
        await alpha.click();
        await expect.element(page.getByText("Apache-2.0")).not.toBeVisible();
        expect(columnBounds()).toEqual(collapsed);
        expect(section.element().scrollWidth).toBe(scrollWidth);
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );
  it("searches descriptions, languages and names with typo tolerance", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    const search = page.getByRole("searchbox", { name: "Search", exact: true });
    await expect.element(search).toHaveAttribute("placeholder", "e.g. auth");
    await search.fill("  OWNER  ");
    await expect
      .poll(() => [...names()].sort())
      .toEqual(["owner/beta", "owner/none", "owner/zeta"]);
    await search.fill("PDF converter");
    await expect.poll(names).toEqual(["other/alpha"]);
    await search.fill("owner");
    await expect
      .poll(() => [...names()].sort())
      .toEqual(["owner/beta", "owner/none", "owner/zeta"]);
    const relevance = names();
    const stars = page.getByRole("button", { name: "Stars", exact: true });
    await stars.click();
    await expect
      .poll(names)
      .toEqual(["owner/none", "owner/zeta", "owner/beta"]);
    await stars.click();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "owner/zeta", "owner/none"]);
    await stars.click();
    await expect.poll(names).toEqual(relevance);
    await search.fill("orchestration");
    await expect.poll(names).toEqual(["owner/beta"]);
    await search.fill("authentcation");
    await expect.poll(names).toEqual(["owner/zeta"]);
    await search.fill("missing");
    await expect
      .element(page.getByText("No matching repositories."))
      .toBeVisible();
    await expect.element(page.getByText("0 of 4 repositories")).toBeVisible();
    await search.fill("gO");
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("1 of 4 repositories");
    await search.fill("");
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
    await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
  });
  it("combines multiple languages with search and allows removing or clearing them", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    const languages = page.getByRole("button", {
      name: "Languages",
      exact: true,
    });
    await languages.click();
    await expect
      .element(page.getByRole("button", { name: "Deselect all", exact: true }))
      .toBeDisabled();
    const typescript = page.getByRole("checkbox", {
      name: "TypeScript (2)",
      exact: true,
    });
    const go = page.getByRole("checkbox", { name: "Go (1)", exact: true });
    await typescript.click();
    await expect.element(typescript).toBeChecked();
    await expect.poll(names).toEqual(["owner/beta", "owner/zeta"]);
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("2 of 4 repositories");
    await go.click();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/zeta"]);
    await typescript.click();
    await expect.poll(names).toEqual(["other/alpha"]);
    await typescript.click();
    await page.getByRole("searchbox", { name: "Search", exact: true }).click();
    await page
      .getByRole("searchbox", { name: "Search", exact: true })
      .fill("PDF");
    await expect.poll(names).toEqual(["other/alpha"]);
    await page.getByRole("button", { name: "Remove Go filter" }).click();
    await expect.poll(names).toEqual([]);
    await languages.click();
    await page
      .getByRole("button", { name: "Deselect all", exact: true })
      .click();
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect.element(languages).toHaveTextContent("All languages");
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("1 of 4 repositories");
    await page.getByRole("searchbox", { name: "Search", exact: true }).fill("");
    await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
  });
  it("searches languages and bulk-selects only matching options, preserving hidden selections", async () => {
    const onUrlUpdate = vi.fn();
    const extraLanguage = {
      ...profile,
      repositories: [
        ...profile.repositories,
        {
          ...profile.repositories[0],
          name: "owner/js",
          language: "JavaScript",
        },
      ],
    };
    await render(
      <NuqsTestingAdapter hasMemory onUrlUpdate={onUrlUpdate}>
        <App profile={extraLanguage} />
      </NuqsTestingAdapter>,
    );
    const trigger = page.getByRole("button", {
      name: "Languages",
      exact: true,
    });
    const menu = page.getByRole("dialog", { name: "Filter by language" });
    const search = menu.getByRole("searchbox", { name: "Search languages" });
    const go = menu.getByRole("checkbox", { name: "Go (1)", exact: true });
    const ts = menu.getByRole("checkbox", {
      name: "TypeScript (2)",
      exact: true,
    });
    const js = menu.getByRole("checkbox", {
      name: "JavaScript (1)",
      exact: true,
    });
    const selectAll = menu.getByRole("button", {
      name: "Select all",
      exact: true,
    });
    const deselectAll = menu.getByRole("button", {
      name: "Deselect all",
      exact: true,
    });
    await trigger.click();
    await expect.element(search).toHaveFocus();
    const invert = menu.getByRole("button", { name: "Invert", exact: true });
    await expect.element(deselectAll).toBeDisabled();
    await expect.element(invert).toBeEnabled();
    await selectAll.click();
    await expect.element(go).toBeChecked();
    await expect.element(js).toBeChecked();
    await expect.element(ts).toBeChecked();
    await expect.element(selectAll).toBeDisabled();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/zeta", "owner/js"]);
    await deselectAll.click();
    await expect.poll(names).toHaveLength(5);
    await expect.element(trigger).toHaveTextContent("All languages");
    await go.click();
    await search.fill("  SCRIPT  ");
    await expect.element(go).not.toBeInTheDocument();
    await expect.element(ts).toBeVisible();
    await expect.element(js).toBeVisible();
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("languages"))
      .toBe("Go");
    await menu.getByRole("button", { name: "Select all", exact: true }).click();
    await expect.element(ts).toBeChecked();
    await expect.element(js).toBeChecked();
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("languages"))
      .toBe("Go,JavaScript,TypeScript");
    await expect.poll(names).toHaveLength(4);
    await menu
      .getByRole("button", { name: "Deselect all", exact: true })
      .click();
    await expect.element(ts).not.toBeChecked();
    await expect.element(js).not.toBeChecked();
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect.element(deselectAll).toBeDisabled();
    await ts.click();
    await invert.click();
    await expect.element(ts).not.toBeChecked();
    await expect.element(js).toBeChecked();
    await expect.poll(names).toEqual(["other/alpha", "owner/js"]);
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("languages"))
      .toBe("Go,JavaScript");
    await deselectAll.click();
    await search.fill("does not exist");
    await expect
      .element(menu.getByText("No matching languages."))
      .toBeVisible();
    await expect.element(selectAll).toBeDisabled();
    await expect.element(deselectAll).toBeDisabled();
    await expect.element(invert).toBeDisabled();
    await expect.poll(names).toEqual(["other/alpha"]);
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(search).toHaveFocus();
    await expect.element(search).toHaveValue("");
    await expect.element(go).toBeChecked();
    await menu
      .getByRole("button", { name: "Deselect all", exact: true })
      .click();
    await expect.element(go).not.toBeChecked();
    await expect.poll(names).toHaveLength(5);
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.has("languages"))
      .toBe(false);
  });
  it("reserves scrollbar space beside language counts in a long list", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App
          profile={{
            ...profile,
            repositories: Array.from({ length: 20 }, (_, index) => ({
              ...profile.repositories[0],
              name: `owner/repo-${index}`,
              language: `Language ${index.toString().padStart(2, "0")}`,
            })),
          }}
        />
      </NuqsTestingAdapter>,
    );
    await page.getByRole("button", { name: "Languages", exact: true }).click();
    const menu = page.getByRole("dialog", { name: "Filter by language" });
    const list = menu.getByRole("group", { name: "Available languages" });
    await expect.element(list).toBeVisible();
    const element = list.element();
    expect(element.scrollHeight).toBeGreaterThan(element.clientHeight);
    const style = getComputedStyle(element);
    expect(style.scrollbarGutter).toBe("stable");
    const rem = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    );
    expect(Number.parseFloat(style.paddingRight)).toBeCloseTo(0.5 * rem);
    for (const label of element.querySelectorAll("label")) {
      const badge = label.lastElementChild;
      expect(badge?.textContent).toBe("(1)");
      expect(badge?.getBoundingClientRect().right).toBeLessThanOrEqual(
        element.getBoundingClientRect().left + element.clientWidth - 0.5 * rem,
      );
    }
  });
  it("handles tabs with no known languages", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App
          profile={{ ...profile, repositories: [profile.repositories[2]] }}
        />
      </NuqsTestingAdapter>,
    );
    await page.getByRole("button", { name: "Languages", exact: true }).click();
    const menu = page.getByRole("dialog", { name: "Filter by language" });
    await expect
      .element(menu.getByText("No matching languages."))
      .toBeVisible();
    await expect
      .element(menu.getByRole("button", { name: "Select all", exact: true }))
      .toBeDisabled();
    await expect
      .element(menu.getByRole("button", { name: "Deselect all", exact: true }))
      .toBeDisabled();
    await expect
      .element(menu.getByRole("button", { name: "Invert" }))
      .toBeDisabled();
    await expect.poll(names).toEqual(["owner/none"]);
  });
  it("restores query parameters and updates the URL when controls change", async () => {
    const original = window.location.href;
    const url = new URL(original);
    url.searchParams.set("q", "owner");
    url.searchParams.set("languages", "TypeScript,Go,Unknown,TypeScript");
    url.searchParams.set("sort", "stars");
    url.searchParams.set("order", "desc");
    window.history.replaceState(window.history.state, "", url);
    const container = document.createElement("div");
    document.body.append(container);
    const root = mount(container, profile);
    const params = () => new URLSearchParams(window.location.search);
    try {
      await expect.poll(names).toEqual(["owner/beta", "owner/zeta"]);
      await expect
        .element(page.getByRole("searchbox", { name: "Search", exact: true }))
        .toHaveValue("owner");
      await expect
        .element(page.getByRole("button", { name: "Languages" }))
        .toHaveTextContent("Languages (2)");
      await expect
        .element(page.getByRole("columnheader", { name: "Stars" }))
        .toHaveAttribute("aria-sort", "descending");
      await page.getByRole("button", { name: "Stars", exact: true }).click();
      await expect
        .poll(() => params().has("sort") || params().has("order"))
        .toBe(false);
      const historyLength = window.history.length;
      const search = page.getByRole("searchbox", {
        name: "Search",
        exact: true,
      });
      await search.fill("PDF");
      await expect.poll(() => params().get("q")).toBe("PDF");
      expect(window.history.length).toBe(historyLength);
      await search.fill("owner");
      await expect.poll(() => params().get("q")).toBe("owner");
      expect(window.history.length).toBe(historyLength);
      await search.fill("");
      await expect.poll(() => params().has("q")).toBe(false);
      expect(window.history.length).toBe(historyLength);
      await page
        .getByRole("button", { name: "Remove TypeScript filter" })
        .click();
      await expect.poll(() => params().get("languages")).toBe("Go");
      await expect.poll(names).toEqual(["other/alpha"]);
      await page.getByRole("button", { name: "Remove Go filter" }).click();
      await expect.poll(() => params().has("languages")).toBe(false);
      await expect.poll(names).toHaveLength(4);
      window.history.back();
      await expect.poll(() => params().get("languages")).toBe("Go");
      await expect.poll(names).toEqual(["other/alpha"]);
      window.history.forward();
      await expect.poll(() => params().has("languages")).toBe(false);
      await expect.poll(names).toHaveLength(4);
    } finally {
      root.unmount();
      container.remove();
      window.history.replaceState(window.history.state, "", original);
    }
  });
  it("expands topics even when there is no description", async () => {
    const topicOnly = {
      ...profile,
      repositories: [
        { ...profile.repositories[2], topics: ["developer-tools"] },
      ],
    };
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={topicOnly} />
      </NuqsTestingAdapter>,
    );
    const button = page.getByRole("button", {
      name: "Description for owner/none",
    });
    await button.click();
    await expect
      .element(page.getByText("developer-tools", { exact: true }))
      .toBeVisible();
    await button.click();
    await expect
      .element(page.getByText("developer-tools", { exact: true }))
      .not.toBeVisible();
  });
  it("expands metadata-only rows with safe website links and displays zero forks", async () => {
    const metadataOnly: Profile = {
      ...profile,
      repositories: [
        {
          ...profile.repositories[2],
          license: "MIT",
          forks: 0,
          homepage: "https://example.org/",
          pushedAt: "2026-01-02T03:04:05Z",
          archived: true,
        },
        {
          ...profile.repositories[3],
          description: null,
          forks: 12,
          archived: false,
        },
      ],
    };
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={metadataOnly} />
      </NuqsTestingAdapter>,
    );
    const trigger = page.getByRole("button", {
      name: "Description for owner/none",
    });
    await trigger.click();
    await expect.element(page.getByText("MIT", { exact: true })).toBeVisible();
    await expect.element(page.getByText("0", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("2026-01-02", { exact: true }))
      .toHaveAttribute("datetime", "2026-01-02T03:04:05Z");
    await expect
      .element(page.getByText("Archived", { exact: true }))
      .toBeVisible();
    const website = page.getByRole("link", {
      name: "https://example.org/",
      exact: true,
    });
    await expect
      .element(website)
      .toHaveAttribute("href", "https://example.org/");
    await expect.element(website).toHaveAttribute("target", "_blank");
    await expect.element(website).toHaveAttribute("rel", "noopener noreferrer");
    await page
      .getByRole("button", { name: "Description for owner/zeta" })
      .click();
    await expect.element(page.getByText("12", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("Archived", { exact: true }))
      .toBeVisible();
    await page
      .getByRole("searchbox", { name: "Search", exact: true })
      .fill("MIT");
    await expect.poll(names).toEqual(["owner/none"]);
    await expect.element(website).toBeVisible();
    await expect
      .element(page.getByText("12", { exact: true }))
      .not.toBeInTheDocument();
  });
  it.each([
    [{ homepage: "https://example.org/" }, "https://example.org/"],
    [{ pushedAt: "2026-01-02T03:04:05Z" }, "2026-01-02"],
    [{ archived: true }, "Archived"],
  ])("expands a row with only %j metadata", async (metadata, label) => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App
          profile={{
            ...profile,
            repositories: [{ ...profile.repositories[2], ...metadata }],
          }}
        />
      </NuqsTestingAdapter>,
    );
    await page
      .getByRole("button", { name: "Description for owner/none" })
      .click();
    await expect.element(page.getByText(label, { exact: true })).toBeVisible();
  });
  it.each([320, 768, 1280])(
    "shows an accessible GitHub icon to the left of the theme control at %ipx",
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 600);
      try {
        await render(
          <NuqsTestingAdapter hasMemory>
            <App profile={profile} />
          </NuqsTestingAdapter>,
        );
        const github = page.getByRole("link", { name: "GitHub profile" });
        const theme = page.getByRole("button", { name: "Theme", exact: true });
        await expect.element(github).toBeVisible();
        await expect
          .element(github)
          .toHaveAttribute("href", "https://github.com/nktnet1");
        await expect.element(github).toHaveAttribute("target", "_blank");
        await expect
          .element(github)
          .toHaveAttribute("rel", "noopener noreferrer");
        await expect.element(github).toHaveTextContent("GitHub profile");
        expect(
          github.element().querySelector("svg")?.getAttribute("aria-hidden"),
        ).toBe("true");
        expect(github.element().nextElementSibling).toBe(theme.element());
        const githubBounds = github.element().getBoundingClientRect();
        const themeBounds = theme.element().getBoundingClientRect();
        expect(githubBounds.right).toBeLessThan(themeBounds.left);
        expect(githubBounds.top).toBeCloseTo(themeBounds.top);
        expect(githubBounds.width).toBeCloseTo(themeBounds.width);
        expect(githubBounds.height).toBeCloseTo(themeBounds.height);
        expect(themeBounds.right).toBeLessThanOrEqual(width);
        github.element().focus();
        await expect.element(github).toHaveFocus();
        await userEvent.keyboard("{Tab}");
        await expect.element(theme).toHaveFocus();
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );
  it.each([320, 768, 1280])(
    "keeps header tooltips inside the viewport at %ipx",
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 600);
      try {
        await render(
          <NuqsTestingAdapter hasMemory>
            <App profile={profile} />
          </NuqsTestingAdapter>,
        );
        const github = page.getByRole("link", { name: "GitHub profile" });
        const theme = page.getByRole("button", { name: "Theme", exact: true });
        for (const [trigger, label] of [
          [github, "GitHub profile"],
          [theme, "Theme: system"],
        ] as const) {
          await expect.element(trigger).not.toHaveAttribute("title");
          await trigger.hover();
          await expect
            .element(page.getByRole("tooltip", { name: label }))
            .toBeInTheDocument();
          await expect.element(trigger).toHaveAccessibleDescription(label);
          await expect
            .poll(() => {
              // Radix provides a visually hidden accessible copy; measure the
              // visible content, not the element with role="tooltip".
              const tooltip = document.querySelector(
                '[data-slot="tooltip-content"]',
              );
              if (!tooltip) {
                return false;
              }
              const bounds = tooltip.getBoundingClientRect();
              return (
                bounds.width > 0 &&
                bounds.left >= 12 &&
                bounds.right <= document.documentElement.clientWidth - 12 &&
                bounds.top >= 12 &&
                bounds.bottom <= window.innerHeight - 12
              );
            })
            .toBe(true);
          expect(
            document.querySelector('main [data-slot="tooltip-content"]'),
          ).toBeNull();
          await userEvent.keyboard("{Escape}");
          await expect
            .element(page.getByRole("tooltip"))
            .not.toBeInTheDocument();
          await page
            .getByRole("heading", { name: "External Contributions" })
            .hover();
        }
        github.element().focus();
        await expect
          .element(github)
          .toHaveAccessibleDescription("GitHub profile");
        await userEvent.keyboard("{Tab}");
        await expect.element(theme).toHaveFocus();
        await expect
          .element(theme)
          .toHaveAccessibleDescription("Theme: system");
        await userEvent.keyboard("{Enter}");
        await expect.element(page.getByRole("menu")).toBeVisible();
        await expect.element(page.getByRole("tooltip")).not.toBeInTheDocument();
        await page
          .getByRole("menuitemradio", { name: "Dark", exact: true })
          .click();
        expect(document.documentElement.dataset.theme).toBe("dark");
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );
  it("uses an icon-only theme dropdown and persists the selected mode", async () => {
    const view = await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    const trigger = page.getByRole("button", { name: "Theme", exact: true });
    const chooseTheme = async (label: string) => {
      await trigger.click();
      await page
        .getByRole("menuitemradio", { name: label, exact: true })
        .click();
    };
    await expect.element(trigger).not.toHaveAttribute("title");
    trigger.element().focus();
    await expect.element(trigger).toHaveAccessibleDescription("Theme: system");
    await expect.element(trigger).toHaveTextContent("");
    await chooseTheme("Dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(themeKey)).toBe("dark");
    await view.unmount();
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    trigger.element().focus();
    await expect.element(trigger).toHaveAccessibleDescription("Theme: dark");
    await chooseTheme("Light");
    expect(document.documentElement.dataset.theme).toBe("light");
    await chooseTheme("System");
    expect(document.documentElement.dataset.theme).toBe("system");
  });
  it("validates the data at startup and mounts an empty snapshot", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    expect(() => mount(container, {})).toThrow();
    const root = mount(container, { ...profile, repositories: [] });
    try {
      await expect
        .element(page.getByText("No matching repositories."))
        .toBeVisible();
      await expect
        .element(
          page.getByText("0 pull requests across 0 public repositories."),
        )
        .toBeVisible();
      await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
    } finally {
      root.unmount();
      container.remove();
    }
  });
});

describe("Separate contribution tabs", () => {
  const withActivity: Profile = {
    ...profile,
    activity: [
      { name: "owner/beta", issues: [12, 7], discussions: [3] },
      { name: "other/issue-only", issues: [8], discussions: [] },
      { name: "other/discussion-only", issues: [], discussions: [9, 10] },
    ],
  };
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const column = (name: string) =>
    page.getByRole("columnheader", { name, exact: true }).getByRole("button");
  it("defaults to the original PR table and displays separate author-filtered activity links", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={withActivity} />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(tab("Pull requests"))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByText("36 pull requests across 4 public repositories."))
      .toBeVisible();
    await expect.element(column("Pull Requests")).toBeVisible();
    await expect.element(column("Issues")).not.toBeInTheDocument();
    await expect.element(column("Discussions")).not.toBeInTheDocument();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
    await tab("Issues").click();
    await expect
      .element(tab("Issues"))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByText("3 issues across 2 public repositories."))
      .toBeVisible();
    await expect.element(column("Issues")).toBeVisible();
    await expect.element(column("Pull Requests")).not.toBeInTheDocument();
    await expect.element(column("Discussions")).not.toBeInTheDocument();
    await expect.poll(names).toEqual(["owner/beta", "other/issue-only"]);
    const issueRow = page.getByRole("row").filter({
      has: page.getByRole("link", { name: "owner/beta", exact: true }),
    });
    await expect
      .element(issueRow.getByRole("link", { name: "2", exact: true }))
      .toHaveAttribute(
        "href",
        "https://github.com/owner/beta/issues?q=is%3Aissue+author%3Aexample",
      );
    await expect.element(page.getByText("—", { exact: true })).toBeVisible();
    expect(document.querySelectorAll("main table details")).toHaveLength(0);
    await tab("Discussions").click();
    await expect
      .element(tab("Discussions"))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByText("3 discussions across 2 public repositories."))
      .toBeVisible();
    await expect.element(column("Discussions")).toBeVisible();
    await expect.element(column("Issues")).not.toBeInTheDocument();
    await expect.element(column("Pull Requests")).not.toBeInTheDocument();
    await expect.poll(names).toEqual(["other/discussion-only", "owner/beta"]);
    await expect
      .element(page.getByRole("link", { name: "2", exact: true }))
      .toHaveAttribute(
        "href",
        "https://github.com/other/discussion-only/discussions?discussions_q=author%3Aexample",
      );
    expect(document.querySelectorAll("main table details")).toHaveLength(0);
    expect(document.querySelectorAll("main table")).toHaveLength(1);
    await tab("Pull requests").click();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
  });
  it("right-aligns numeric headers and cells in every contribution tab", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={withActivity} />
      </NuqsTestingAdapter>,
    );
    for (const [tabName, countHeader] of [
      ["Pull requests", "Pull Requests"],
      ["Issues", "Issues"],
      ["Discussions", "Discussions"],
    ]) {
      await tab(tabName).click();
      await expect.element(column(countHeader)).toBeVisible();
      const cells = document.querySelectorAll(
        "main table th, main table tbody td:not([colspan])",
      );
      expect(cells.length).toBeGreaterThan(4);
      for (const [index, cell] of Array.from(cells).entries()) {
        const numeric = index % 4 === 1 || index % 4 === 2;
        const style = getComputedStyle(cell);
        expect(style.textAlign).toBe(numeric ? "right" : "left");
        expect(style.fontVariantNumeric).toBe(
          numeric ? "tabular-nums" : "normal",
        );
      }
    }
  });
  it("shows repository stars, languages and details for activity-only repositories", async () => {
    await render(
      <NuqsTestingAdapter hasMemory searchParams="?view=issues">
        <App
          profile={{
            ...withActivity,
            activity: [
              { name: "owner/beta", issues: [12, 7], discussions: [3] },
              {
                name: "other/issue-only",
                issues: [8],
                discussions: [],
                metadata: {
                  stars: 0,
                  language: "Rust",
                  description: "Distributed storage",
                  topics: ["storage"],
                  license: "MIT",
                  forks: 2,
                },
              },
              {
                name: "other/discussion-only",
                issues: [],
                discussions: [9, 10],
                metadata: {
                  stars: 250,
                  language: "Python",
                  description: "Community project",
                  topics: [],
                },
              },
            ],
          }}
        />
      </NuqsTestingAdapter>,
    );
    const issueRow = page.getByRole("row").filter({
      has: page.getByRole("link", { name: "other/issue-only", exact: true }),
    });
    await expect
      .element(issueRow.getByRole("img", { name: "0 stars at last refresh" }))
      .toBeVisible();
    await expect
      .element(issueRow.getByText("Rust", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText("—", { exact: true }))
      .not.toBeInTheDocument();
    await issueRow
      .getByRole("button", { name: "Description for other/issue-only" })
      .click();
    await expect
      .element(page.getByText("Distributed storage", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("MIT", { exact: true })).toBeVisible();
    await column("Stars").click();
    await expect.poll(names).toEqual(["other/issue-only", "owner/beta"]);
    await page
      .getByRole("searchbox", { name: "Search", exact: true })
      .fill("storage");
    await expect.poll(names).toEqual(["other/issue-only"]);
    await page.getByRole("searchbox", { name: "Search", exact: true }).fill("");
    await tab("Discussions").click();
    const discussionRow = page.getByRole("row").filter({
      has: page.getByRole("link", {
        name: "other/discussion-only",
        exact: true,
      }),
    });
    await expect
      .element(
        discussionRow.getByRole("img", { name: "250 stars at last refresh" }),
      )
      .toBeVisible();
    await expect
      .element(discussionRow.getByText("Python", { exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Languages" }).click();
    await page
      .getByRole("checkbox", { name: "Python (1)", exact: true })
      .click();
    await expect.poll(names).toEqual(["other/discussion-only"]);
  });
  it("shows language repository counts for the active tab regardless of search or selection", async () => {
    await render(
      <NuqsTestingAdapter hasMemory>
        <App profile={withActivity} />
      </NuqsTestingAdapter>,
    );
    const trigger = page.getByRole("button", {
      name: "Languages",
      exact: true,
    });
    const menu = page.getByRole("dialog", { name: "Filter by language" });
    const search = page.getByRole("searchbox", { name: "Search", exact: true });
    await trigger.click();
    const ts = menu.getByRole("checkbox", {
      name: "TypeScript (2)",
      exact: true,
    });
    const go = menu.getByRole("checkbox", { name: "Go (1)", exact: true });
    await ts.click();
    await expect.element(ts).toBeChecked();
    await expect.element(go).toBeVisible();
    await search.click();
    await search.fill("beta");
    await expect.poll(names).toEqual(["owner/beta"]);
    await trigger.click();
    await expect.element(ts).toBeVisible();
    await expect.element(go).toBeVisible();
    await tab("Issues").click();
    await trigger.click();
    await expect
      .element(
        menu.getByRole("checkbox", { name: "TypeScript (1)", exact: true }),
      )
      .toBeVisible();
    await expect.element(go).not.toBeInTheDocument();
    await tab("Discussions").click();
    await trigger.click();
    await expect
      .element(
        menu.getByRole("checkbox", { name: "TypeScript (1)", exact: true }),
      )
      .toBeVisible();
  });
  it("sorts and searches the active tab, ignores incompatible sorts, and retains compatible language filters", async () => {
    const onUrlUpdate = vi.fn();
    await render(
      <NuqsTestingAdapter
        hasMemory
        searchParams="?view=issues"
        onUrlUpdate={onUrlUpdate}
      >
        <App profile={withActivity} />
      </NuqsTestingAdapter>,
    );
    await column("Issues").click();
    await expect.poll(names).toEqual(["other/issue-only", "owner/beta"]);
    await column("Issues").click();
    await expect.poll(names).toEqual(["owner/beta", "other/issue-only"]);
    await tab("Discussions").click();
    await expect.poll(names).toEqual(["other/discussion-only", "owner/beta"]);
    await expect
      .element(page.getByRole("columnheader", { name: "Discussions" }))
      .not.toHaveAttribute("aria-sort");
    await column("Discussions").click();
    await expect.poll(names).toEqual(["owner/beta", "other/discussion-only"]);
    await column("Discussions").click();
    await expect.poll(names).toEqual(["other/discussion-only", "owner/beta"]);
    await column("Discussions").click();
    await page
      .getByRole("searchbox", { name: "Search", exact: true })
      .fill("issue-only");
    await expect
      .element(page.getByText("No matching repositories."))
      .toBeVisible();
    await tab("Issues").click();
    await expect.poll(names).toEqual(["other/issue-only"]);
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("view"))
      .toBe("issues");
    await expect
      .element(page.getByRole("searchbox", { name: "Search", exact: true }))
      .toHaveValue("issue-only");
    await page.getByRole("searchbox", { name: "Search", exact: true }).fill("");
    await page.getByRole("button", { name: "Languages" }).click();
    await page
      .getByRole("checkbox", { name: "TypeScript (1)", exact: true })
      .click();
    await expect.poll(names).toEqual(["owner/beta"]);
  });
  it("honours legacy activity links and supports keyboard navigation between tabs", async () => {
    const onUrlUpdate = vi.fn();
    await render(
      <NuqsTestingAdapter
        hasMemory
        searchParams="?view=activity&types=issues,discussions"
        onUrlUpdate={onUrlUpdate}
      >
        <App profile={withActivity} />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(tab("Issues"))
      .toHaveAttribute("aria-selected", "true");
    await tab("Issues").click();
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(tab("Discussions"))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("view"))
      .toBe("discussions");
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("types"))
      .toBeNull();
    await userEvent.keyboard("{Home}");
    await expect
      .element(tab("Pull requests"))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() => onUrlUpdate.mock.lastCall?.[0].searchParams.get("view"))
      .toBeNull();
  });
  it("handles empty activity and keeps legacy snapshots PR-only", async () => {
    const empty = await render(
      <NuqsTestingAdapter searchParams="?view=issues">
        <App profile={{ ...profile, activity: [] }} />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(page.getByText("0 issues across 0 public repositories."))
      .toBeVisible();
    await expect
      .element(page.getByText("No matching repositories."))
      .toBeVisible();
    await expect.element(column("Issues")).toBeVisible();
    await empty.unmount();
    await render(
      <NuqsTestingAdapter searchParams="?view=discussions&sort=discussions&order=desc">
        <App profile={profile} />
      </NuqsTestingAdapter>,
    );
    await expect
      .element(page.getByRole("tablist", { name: "Contribution types" }))
      .not.toBeInTheDocument();
    await expect.element(column("Discussions")).not.toBeInTheDocument();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
  });
});
