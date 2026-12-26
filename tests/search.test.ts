import { describe, expect, it } from "vitest";
import type { Profile } from "../src/schemas.ts";
import { createRepositorySearch } from "../src/search.ts";

const repositories: Profile["repositories"] = [
  {
    name: "owner/beta",
    language: "TypeScript",
    description: "Reliable database scheduler",
    stars: 100,
    mergedPRs: 3,
  },
  {
    name: "other/alpha",
    language: "Go",
    description: "PDF converter",
    stars: 40,
    mergedPRs: 1,
  },
  {
    name: "owner/none",
    language: null,
    description: null,
    stars: 5,
    mergedPRs: 2,
  },
  {
    name: "owner/zeta",
    language: "TypeScript",
    description: "Authentication framework",
    stars: 1,
    mergedPRs: 1,
  },
  {
    name: "example/native",
    language: "C++",
    description: "Native bindings",
    stars: 1,
    mergedPRs: 1,
  },
  {
    name: "example/managed",
    language: "C#",
    description: "Managed bindings",
    stars: 1,
    mergedPRs: 1,
  },
  {
    name: "example/functional",
    language: "F#",
    description: "Functional programming",
    stars: 1,
    mergedPRs: 1,
  },
];
const names = (items: typeof repositories) => items.map((repo) => repo.name);

describe("Repository search", () => {
  it("preserves the generator ranking when search is blank", () => {
    const find = createRepositorySearch(repositories);
    expect(find("  ", [])).toBe(repositories);
    expect(names(find("", ["Go", "TypeScript"]))).toEqual([
      "owner/beta",
      "other/alpha",
      "owner/zeta",
    ]);
    expect(find("", ["Rust"])).toEqual([]);
  });
  it("indexes names, descriptions and language with prefix matching and relevance", () => {
    const find = createRepositorySearch(repositories);
    expect(names(find("  OWNER  ", [])).sort()).toEqual([
      "owner/beta",
      "owner/none",
      "owner/zeta",
    ]);
    expect(names(find("PDF converter", []))).toEqual(["other/alpha"]);
    expect(names(find("sched", []))).toEqual(["owner/beta"]);
    expect(names(find("TypeScript", []))).toEqual(["owner/beta", "owner/zeta"]);
    expect(names(find("owner/beta", []))[0]).toBe("owner/beta");
    expect(names(find("gO", []))).toEqual(["other/alpha"]);
  });
  it("falls back to typo tolerance without broadening short or successful queries", () => {
    const find = createRepositorySearch(repositories);
    expect(names(find("schedulr", []))).toEqual(["owner/beta"]);
    expect(names(find("typscript", []))).toEqual(["owner/beta", "owner/zeta"]);
    expect(find("missing", [])).toEqual([]);
    expect(find("zzz", [])).toEqual([]);
  });
  it("distinguishes punctuation-sensitive languages", () => {
    const find = createRepositorySearch(repositories);
    expect(names(find("C++", []))).toEqual(["example/native"]);
    expect(names(find("c#", []))).toEqual(["example/managed"]);
    expect(names(find("F#", []))).toEqual(["example/functional"]);
  });
  it("combines search matches with any selected language and handles empty snapshots", () => {
    const find = createRepositorySearch(repositories);
    expect(names(find("OWNER", ["Go", "TypeScript"])).sort()).toEqual([
      "owner/beta",
      "owner/zeta",
    ]);
    expect(find("PDF", ["TypeScript"])).toEqual([]);
    expect(createRepositorySearch([])("anything", [])).toEqual([]);
  });
});
