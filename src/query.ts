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
  type: ContributionType = "prs",
): SortingState => {
  const result = v.safeParse(SortQuerySchema, query);
  return result.success &&
    ["name", "stars", "language", type === "prs" ? "mergedPRs" : type].includes(
      result.output.sort,
    )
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

// Search changes the available choices, not the applied repository filters.
export const matchingLanguages = (
  available: readonly string[],
  search: string,
) => {
  const term = search.trim().toLowerCase();
  return available.filter((language) => language.toLowerCase().includes(term));
};

export type LanguageSelectionAction = boolean | "invert";

export const updateSelectedLanguages = (
  selected: readonly string[],
  affected: readonly string[],
  action: LanguageSelectionAction,
  available: readonly string[],
) =>
  available.filter((language) => {
    const isSelected = selected.includes(language);
    if (!affected.includes(language)) {
      return isSelected;
    }
    return action === "invert" ? !isSelected : action;
  });

// Old combined views resolve to one tab (PRs first, then issues, then discussions).
export const contributionTypeFromQuery = (
  types: string | null,
  view: string | null,
  hasActivity: boolean,
): ContributionType => {
  if (!hasActivity) {
    return "prs";
  }
  if (view === "prs" || view === "issues" || view === "discussions") {
    return view;
  }
  if (types !== null) {
    return (
      contributionTypes.find((type) => types.split(",").includes(type)) ?? "prs"
    );
  }
  return view === "activity" ? "issues" : "prs";
};

export const contributionTypeToQuery = (type: ContributionType) => ({
  types: null,
  view: type === "prs" ? null : type,
});
