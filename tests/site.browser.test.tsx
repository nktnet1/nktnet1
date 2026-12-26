import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../pages/style.css";
import type { Profile } from "../src/schemas.ts";
import { App, mount } from "../src/site.tsx";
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
    },
    {
      name: "other/alpha",
      stars: 1000,
      mergedPRs: 2,
      language: "Go",
      description: "PDF converter",
    },
    {
      name: "owner/none",
      stars: 0,
      mergedPRs: 3,
      language: null,
      description: null,
    },
    {
      name: "owner/zeta",
      stars: 10,
      mergedPRs: 2,
      language: "TypeScript",
      description: "Authentication framework",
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
    document.querySelectorAll("tbody tr td:first-child a"),
    (element) => element.textContent,
  );

describe("Static contribution site", () => {
  it("renders the full table in the original order with accessible links and language labels", async () => {
    await render(<App profile={profile} />);
    await expect
      .element(page.getByRole("heading", { name: "Open Source Contributions" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "@example" }))
      .toHaveAttribute("href", "https://github.com/example");
    await expect.element(page.getByText("4 of 4 repositories")).toBeVisible();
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
      .element(page.getByRole("columnheader", { name: "Primary language" }))
      .toBeVisible();
  });
  it("cycles each column through ascending, descending and default order", async () => {
    await render(<App profile={profile} />);
    const original = names();
    const cases = [
      {
        name: "Stars",
        asc: ["owner/none", "owner/zeta", "owner/beta", "other/alpha"],
        desc: ["other/alpha", "owner/beta", "owner/zeta", "owner/none"],
      },
      {
        name: "Merged PRs",
        asc: ["other/alpha", "owner/zeta", "owner/none", "owner/beta"],
        desc: ["owner/beta", "owner/none", "other/alpha", "owner/zeta"],
      },
      {
        name: "Repository",
        asc: ["other/alpha", "owner/beta", "owner/none", "owner/zeta"],
        desc: ["owner/zeta", "owner/none", "owner/beta", "other/alpha"],
      },
      {
        name: "Primary language",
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
  it("exposes descriptions on hover and in a keyboard-accessible popover", async () => {
    await render(<App profile={profile} />);
    await expect
      .element(page.getByRole("link", { name: "other/alpha" }))
      .toHaveAttribute("title", "PDF converter");
    await expect
      .element(page.getByRole("button", { name: "About owner/none" }))
      .not.toBeInTheDocument();
    const trigger = page.getByRole("button", { name: "About other/alpha" });
    const description = page.getByRole("dialog", { name: "About other/alpha" });
    await trigger.click();
    await expect.element(description).toBeVisible();
    await expect.element(description).toHaveTextContent("PDF converter");
    await userEvent.keyboard("{Escape}");
    await expect.element(description).not.toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await expect.element(description).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });
  it("searches descriptions, languages and names with typo tolerance", async () => {
    await render(<App profile={profile} />);
    const search = page.getByRole("searchbox");
    await expect
      .element(search)
      .toHaveAttribute("placeholder", "e.g. PDF converter");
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
    await search.fill("authentcation");
    await expect.poll(names).toEqual(["owner/zeta"]);
    await search.fill("missing");
    await expect
      .element(page.getByText("No matching repositories."))
      .toBeVisible();
    await expect.element(page.getByText("0 of 4 repositories")).toBeVisible();
    await search.fill("gO");
    await expect.poll(names).toEqual(["other/alpha"]);
    await search.fill("");
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
  });
  it("combines multiple languages with search and allows removing or clearing them", async () => {
    await render(<App profile={profile} />);
    const languages = page.getByRole("button", {
      name: "Languages",
      exact: true,
    });
    await languages.click();
    await expect
      .element(page.getByRole("menuitem", { name: "Clear filters" }))
      .toHaveAttribute("aria-disabled", "true");
    const typescript = page.getByRole("menuitemcheckbox", {
      name: "TypeScript",
      exact: true,
    });
    const go = page.getByRole("menuitemcheckbox", { name: "Go", exact: true });
    await typescript.click();
    await expect.element(typescript).toHaveAttribute("aria-checked", "true");
    await expect.poll(names).toEqual(["owner/beta", "owner/zeta"]);
    await go.click();
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/zeta"]);
    await typescript.click();
    await expect.poll(names).toEqual(["other/alpha"]);
    await typescript.click();
    await page.getByRole("searchbox").click();
    await page.getByRole("searchbox").fill("PDF");
    await expect.poll(names).toEqual(["other/alpha"]);
    await page.getByRole("button", { name: "Remove Go filter" }).click();
    await expect.poll(names).toEqual([]);
    await languages.click();
    await page.getByRole("menuitem", { name: "Clear filters" }).click();
    await expect.poll(names).toEqual(["other/alpha"]);
    await expect.element(languages).toHaveTextContent("All languages");
  });
  it("uses an icon-only theme dropdown and persists the selected mode", async () => {
    const view = await render(<App profile={profile} />);
    const trigger = page.getByRole("button", { name: "Theme", exact: true });
    const chooseTheme = async (label: string) => {
      await trigger.click();
      await page
        .getByRole("menuitemradio", { name: label, exact: true })
        .click();
    };
    await expect.element(trigger).toHaveAttribute("title", "Theme: system");
    await expect.element(trigger).toHaveTextContent("");
    await chooseTheme("Dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(themeKey)).toBe("dark");
    await view.unmount();
    await render(<App profile={profile} />);
    await expect.element(trigger).toHaveAttribute("title", "Theme: dark");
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
      await expect.element(page.getByText("0 of 0 repositories")).toBeVisible();
    } finally {
      root.unmount();
      container.remove();
    }
  });
});
