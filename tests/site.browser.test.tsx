import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../pages/style.css";
import type { Profile } from "../src/schemas.ts";
import { App, mount } from "../src/site.tsx";
import { themeKey } from "../src/theme.ts";

const profile: Profile = {
  username: "example",
  repositories: [
    { name: "owner/beta", stars: 100, mergedPRs: 29, language: "TypeScript" },
    { name: "other/alpha", stars: 1000, mergedPRs: 2, language: "Go" },
    { name: "owner/none", stars: 0, mergedPRs: 3, language: null },
    { name: "owner/zeta", stars: 10, mergedPRs: 2, language: "TypeScript" },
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
  it("sorts using the snapshot counts and restores default ranking", async () => {
    await render(<App profile={profile} />);
    const sort = page.getByLabelText("Sort", { exact: true });
    await sort.selectOptions("stars");
    await expect
      .poll(names)
      .toEqual(["other/alpha", "owner/beta", "owner/zeta", "owner/none"]);
    await sort.selectOptions("prs");
    await expect
      .poll(names)
      .toEqual(["owner/beta", "owner/none", "other/alpha", "owner/zeta"]);
    await sort.selectOptions("name");
    await expect
      .poll(names)
      .toEqual(["other/alpha", "owner/beta", "owner/none", "owner/zeta"]);
    await sort.selectOptions("language");
    await expect
      .poll(names)
      .not.toEqual(["other/alpha", "owner/beta", "owner/none", "owner/zeta"]);
    await sort.selectOptions("default");
    await expect
      .poll(names)
      .toEqual(["owner/beta", "other/alpha", "owner/none", "owner/zeta"]);
  });
  it("combines case-insensitive search and exact language filtering", async () => {
    await render(<App profile={profile} />);
    const search = page.getByRole("searchbox");
    const language = page.getByLabelText("Language", { exact: true });
    await search.fill("  OWNER  ");
    await expect
      .poll(names)
      .toEqual(["owner/beta", "owner/none", "owner/zeta"]);
    await language.selectOptions("TypeScript");
    await expect.poll(names).toEqual(["owner/beta", "owner/zeta"]);
    await search.fill("missing");
    await expect
      .element(page.getByText("No matching repositories."))
      .toBeVisible();
    await expect.element(page.getByText("0 of 4 repositories")).toBeVisible();
    await language.selectOptions("");
    await search.fill("gO");
    await expect.poll(names).toEqual(["other/alpha"]);
  });
  it("uses a native theme dropdown and persists the selected mode", async () => {
    const view = await render(<App profile={profile} />);
    const select = page.getByLabelText("Theme", { exact: true });
    await expect.element(select).toHaveValue("system");
    await select.selectOptions("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(themeKey)).toBe("dark");
    await view.unmount();
    await render(<App profile={profile} />);
    await expect.element(select).toHaveValue("dark");
    await select.selectOptions("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    await select.selectOptions("system");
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
