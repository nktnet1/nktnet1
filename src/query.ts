import type { SortingState } from "@tanstack/react-table";
import * as v from "valibot";

const SortColumnSchema = v.picklist(["name", "mergedPRs", "stars", "language"]);
const SortOrderSchema = v.picklist(["asc", "desc"]);
const SortQuerySchema = v.object({
  sort: SortColumnSchema,
  order: SortOrderSchema,
});

type SortQuery = { sort: string | null; order: string | null };

export const sortingFromQuery = (query: SortQuery): SortingState => {
  const result = v.safeParse(SortQuerySchema, query);
  return result.success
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
