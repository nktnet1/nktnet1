import type { SortingState } from "@tanstack/react-table";
import * as v from "valibot";
import { type ContributionType, contributionTypes } from "./repository-view.ts";

const SortColumnSchema = v.picklist([
  "name",
  "mergedPRs",
  "issues",
  "discussions",
  "stars",
  "language",
]);
const SortOrderSchema = v.picklist(["asc", "desc"]);
const SortQuerySchema = v.object({
  sort: SortColumnSchema,
  order: SortOrderSchema,
});

type SortQuery = { sort: string | null; order: string | null };

export const sortingFromQuery = (
  query: SortQuery,
  hasActivity = true,
): SortingState => {
  const result = v.safeParse(SortQuerySchema, query);
  return result.success &&
    (hasActivity ||
      (result.output.sort !== "issues" && result.output.sort !== "discussions"))
    ? [{ id: result.output.sort, desc: result.output.order === "desc" }]
    : [];
};

export const sortingToQuery = (sorting: SortingState): SortQuery => {
  const [column] = sorting;
  return column === undefined
    ? { sort: null, order: null }
    : {
        sort: v.parse(SortColumnSchema, column.id),
        order: column.desc ? "desc" : "asc",
      };
};

export const selectedLanguagesFromQuery = (
  selected: readonly string[],
  available: readonly string[],
) => available.filter((language) => selected.includes(language));

// Keep the old activity URL working; new links use an independent type filter.
export const contributionTypesFromQuery = (
  types: string | null,
  view: string | null,
  hasActivity: boolean,
): ContributionType[] => {
  if (!hasActivity) {
    return ["prs"];
  }
  if (types === null) {
    return view === "activity" ? ["issues", "discussions"] : ["prs"];
  }
  return contributionTypes.filter((type) => types.split(",").includes(type));
};

export const contributionTypesToQuery = (
  selected: readonly ContributionType[],
) => {
  const types = contributionTypes
    .filter((type) => selected.includes(type))
    .join(",");
  return { types: types === "prs" ? null : types || "none", view: null };
};
