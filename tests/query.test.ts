import { describe, expect, it } from "vitest";
import {
  contributionTypeFromQuery,
  contributionTypeToQuery,
  matchingLanguages,
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
  updateSelectedLanguages,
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

describe("Language filter selection", () => {
  const available = ["C#", "C++", "Go", "JavaScript", "TypeScript"];
  it("matches language substrings case-insensitively, ignoring surrounding whitespace", () => {
    expect(matchingLanguages(available, "  SCRIPT ")).toEqual([
      "JavaScript",
      "TypeScript",
    ]);
    expect(matchingLanguages(available, "c++")).toEqual(["C++"]);
    expect(matchingLanguages(available, " ")).toEqual(available);
    expect(matchingLanguages(available, "unknown")).toEqual([]);
    expect(matchingLanguages([], "")).toEqual([]);
  });
  it("selects and deselects matching languages without disturbing hidden selections", () => {
    const matching = matchingLanguages(available, "script");
    const selected = updateSelectedLanguages(
      ["Go", "TypeScript", "Go", "Unknown"],
      matching,
      true,
      available,
    );
    expect(selected).toEqual(["Go", "JavaScript", "TypeScript"]);
    expect(
      updateSelectedLanguages(selected, matching, false, available),
    ).toEqual(["Go"]);
    expect(updateSelectedLanguages(["Go"], available, true, available)).toEqual(
      available,
    );
    expect(
      updateSelectedLanguages(available, available, false, available),
    ).toEqual([]);
    expect(updateSelectedLanguages(["Go"], [], false, available)).toEqual([
      "Go",
    ]);
    expect(updateSelectedLanguages(["Go"], [], true, available)).toEqual([
      "Go",
    ]);
  });
  it("inverts visible selections atomically, preserving hidden selections and available order", () => {
    const matching = matchingLanguages(available, "script");
    expect(
      updateSelectedLanguages(
        ["Go", "TypeScript", "Unknown"],
        matching,
        "invert",
        available,
      ),
    ).toEqual(["Go", "JavaScript"]);
    expect(updateSelectedLanguages(["Go"], [], "invert", available)).toEqual([
      "Go",
    ]);
    expect(updateSelectedLanguages([], available, "invert", available)).toEqual(
      available,
    );
    expect(
      updateSelectedLanguages(available, available, "invert", available),
    ).toEqual([]);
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
