import { describe, expect, it } from "vitest";
import {
  contributionTypeFromQuery,
  contributionTypeToQuery,
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
} from "../src/query.ts";

describe("URL state validation", () => {
  it.each(["name", "mergedPRs", "issues", "discussions", "stars", "language"])(
    "restores and serialises both sort directions for %s",
    (sort) => {
      for (const order of ["asc", "desc"]) {
        const sorting = sortingFromQuery(
          { sort, order },
          sort === "issues" || sort === "discussions" ? sort : "prs",
        );
        expect(sorting).toEqual([{ id: sort, desc: order === "desc" }]);
        expect(sortingToQuery(sorting)).toEqual({ sort, order });
      }
    },
  );
  it.each([
    { sort: null, order: null },
    { sort: "stars", order: null },
    { sort: null, order: "desc" },
    { sort: "unknown", order: "desc" },
    { sort: "stars", order: "invalid" },
  ])("ignores invalid or incomplete sorting: %j", (query) => {
    expect(sortingFromQuery(query)).toEqual([]);
  });
  it("clears both query keys when sorting is removed and rejects unknown columns", () => {
    expect(sortingToQuery([])).toEqual({ sort: null, order: null });
    expect(() => sortingToQuery([{ id: "unknown", desc: true }])).toThrow();
  });
  it("deduplicates language filters, ignores unknown values and uses the available order", () => {
    expect(
      selectedLanguagesFromQuery(
        ["TypeScript", "Unknown", "Go", "Go", "C++", "C#"],
        ["C#", "C++", "Go", "TypeScript"],
      ),
    ).toEqual(["C#", "C++", "Go", "TypeScript"]);
    expect(selectedLanguagesFromQuery([], ["Go"])).toEqual([]);
    expect(selectedLanguagesFromQuery(["Go"], [])).toEqual([]);
  });
});

describe("Contribution tab URL state", () => {
  it.each([
    [null, null, true, "prs"],
    [null, "activity", true, "issues"],
    [null, "other", true, "prs"],
    [null, "prs", true, "prs"],
    [null, "issues", true, "issues"],
    ["prs", "discussions", true, "discussions"],
    ["issues", "activity", false, "prs"],
    ["prs", "activity", true, "prs"],
    ["discussions,prs,issues,unknown", null, true, "prs"],
    ["discussions,issues", null, true, "issues"],
    ["discussions", null, true, "discussions"],
    ["none", null, true, "prs"],
  ] as const)(
    "resolves legacy and current tab links (%s, %s, %s)",
    (types, view, hasActivity, expected) => {
      expect(contributionTypeFromQuery(types, view, hasActivity)).toBe(
        expected,
      );
    },
  );
  it("serialises exactly one tab and clears legacy filters", () => {
    expect(contributionTypeToQuery("prs")).toEqual({ types: null, view: null });
    expect(contributionTypeToQuery("issues")).toEqual({
      types: null,
      view: "issues",
    });
    expect(contributionTypeToQuery("discussions")).toEqual({
      types: null,
      view: "discussions",
    });
  });
  it("ignores count sorts from another tab and preserves common sorts", () => {
    for (const [sort, type] of [
      ["issues", "prs"],
      ["discussions", "issues"],
      ["mergedPRs", "discussions"],
    ] as const) {
      expect(sortingFromQuery({ sort, order: "desc" }, type)).toEqual([]);
    }
    for (const type of ["prs", "issues", "discussions"] as const) {
      expect(sortingFromQuery({ sort: "stars", order: "desc" }, type)).toEqual([
        { id: "stars", desc: true },
      ]);
    }
  });
});
