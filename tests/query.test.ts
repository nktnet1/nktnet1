import { describe, expect, it } from "vitest";
import {
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
} from "../src/query.ts";

describe("URL state validation", () => {
  it.each(["name", "mergedPRs", "stars", "language"])(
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
