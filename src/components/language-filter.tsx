import { ChevronDown, ListFilter, Search } from "lucide-react";
import { useState } from "react";
import { languageStyle } from "../languages.ts";
import { matchingLanguages } from "../query.ts";
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./ui/controls.tsx";

type LanguageFilterProps = {
  languages: readonly string[];
  selected: readonly string[];
  onSelectionChange: (items: readonly string[], checked: boolean) => void;
  onClear: () => void;
};

// The popover unmounts its contents on close, resetting the local search.
const LanguageOptions = ({
  languages,
  selected,
  onSelectionChange,
  onClear,
}: LanguageFilterProps) => {
  const [search, setSearch] = useState("");
  const visible = matchingLanguages(languages, search);
  const allSelected =
    visible.length > 0 &&
    visible.every((language) => selected.includes(language));
  const bulkLabel = allSelected ? "Deselect all" : "Select all";
  return (
    <>
      <div className="relative m-1">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted"
        />
        <Input
          type="search"
          aria-label="Search languages"
          placeholder="Search languages..."
          className="pl-8"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
      </div>
      <div className="border-b border-line px-1 py-1">
        <Button
          className="h-8 w-full justify-start border-0 px-2 shadow-none"
          disabled={visible.length === 0}
          onClick={() => onSelectionChange(visible, !allSelected)}
        >
          {bulkLabel}
          {search.trim() !== "" && " matching"}
        </Button>
      </div>
      <fieldset className="max-h-64 min-w-0 overflow-y-auto py-1">
        <legend className="sr-only">Available languages</legend>
        {visible.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted">No matching languages.</p>
        ) : (
          visible.map((language) => (
            <label
              key={language}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-subtle focus-within:bg-subtle"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 cursor-pointer accent-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                checked={selected.includes(language)}
                onChange={(event) =>
                  onSelectionChange([language], event.currentTarget.checked)
                }
              />
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: `#${languageStyle(language).badge}` }}
              />
              <span className="truncate">{language}</span>
            </label>
          ))
        )}
      </fieldset>
      <div className="border-t border-line px-1 pt-1">
        <Button
          className="h-8 w-full justify-start border-0 px-2 shadow-none"
          disabled={selected.length === 0}
          onClick={onClear}
        >
          Clear filters
        </Button>
      </div>
    </>
  );
};

export const LanguageFilter = (props: LanguageFilterProps) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button aria-label="Languages" className="w-full min-w-0 justify-start">
        <ListFilter aria-hidden="true" />
        <span className="truncate">
          {props.selected.length === 0
            ? "All languages"
            : `Languages (${props.selected.length})`}
        </span>
        <ChevronDown aria-hidden="true" className="ml-auto text-muted" />
      </Button>
    </PopoverTrigger>
    <PopoverContent aria-label="Filter by language" className="w-64">
      <LanguageOptions {...props} />
    </PopoverContent>
  </Popover>
);
