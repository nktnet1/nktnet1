import { describe, expect, it } from "vitest";
import {
  contributionTypesFromQuery,
  contributionTypesToQuery,
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
} from "../src/query.ts";

describe("URL state validation", () => {
  it.each(["name", "mergedPRs", "issues", "discussions", "stars", "language"])(
    "restores and serialises both sort directions for %s",
    (sort) => {
      for (const order of ["asc", "desc"]) {
        const sorting = sortingFromQuery({ sort, order });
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

describe("Contribution type URL filters", () => {
  it("defaults to PRs, respects the old activity link, and ignores unavailable activity", () => {
    expect(contributionTypesFromQuery(null, null, true)).toEqual(["prs"]);
    expect(contributionTypesFromQuery(null, "activity", true)).toEqual([
      "issues",
      "discussions",
    ]);
    expect(contributionTypesFromQuery(null, "other", true)).toEqual(["prs"]);
    expect(contributionTypesFromQuery("issues", "activity", false)).toEqual([
      "prs",
    ]);
    expect(contributionTypesFromQuery("prs", "activity", true)).toEqual([
      "prs",
    ]);
    expect(
      contributionTypesFromQuery(
        "discussions,prs,issues,issues,unknown",
        null,
        true,
      ),
    ).toEqual(["prs", "issues", "discussions"]);
    expect(contributionTypesFromQuery("none", null, true)).toEqual([]);
  });
  it("serialises selections canonically and clears the legacy view key", () => {
    expect(contributionTypesToQuery(["prs"])).toEqual({
      types: null,
      view: null,
    });
    expect(
      contributionTypesToQuery(["discussions", "prs", "discussions"]),
    ).toEqual({ types: "prs,discussions", view: null });
    expect(contributionTypesToQuery([])).toEqual({ types: "none", view: null });
  });
  it("ignores activity sorting when the snapshot does not contain activity", () => {
    expect(sortingFromQuery({ sort: "issues", order: "desc" }, false)).toEqual(
      [],
    );
    expect(
      sortingFromQuery({ sort: "discussions", order: "asc" }, false),
    ).toEqual([]);
    expect(sortingFromQuery({ sort: "stars", order: "desc" }, false)).toEqual([
      { id: "stars", desc: true },
    ]);
  });
});
