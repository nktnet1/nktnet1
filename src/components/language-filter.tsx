import { ChevronDown, ListFilter, Search } from "lucide-react";
import { useState } from "react";
import { languageStyle } from "../languages.ts";
import { type LanguageSelectionAction, matchingLanguages } from "../query.ts";
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./ui/controls.tsx";

type LanguageFilterProps = {
  languageCounts: ReadonlyMap<string, number>;
  selected: readonly string[];
  onSelectionChange: (
    items: readonly string[],
    action: LanguageSelectionAction,
  ) => void;
};

// The popover unmounts its contents on close, resetting the local search.
const LanguageOptions = ({
  languageCounts,
  selected,
  onSelectionChange,
}: LanguageFilterProps) => {
  const [search, setSearch] = useState("");
  const visible = matchingLanguages([...languageCounts.keys()], search);
  const allSelected = visible.every((language) => selected.includes(language));
  const anySelected = visible.some((language) => selected.includes(language));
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
      <fieldset className="grid min-w-0 grid-cols-3 gap-1 border-b border-line px-1 py-1">
        <legend className="sr-only">
          Selection actions for visible languages
        </legend>
        <Button
          className="h-8 min-w-0 px-1 text-xs"
          disabled={allSelected}
          onClick={() => onSelectionChange(visible, true)}
        >
          Select all
        </Button>
        <Button
          className="h-8 min-w-0 px-1 text-xs"
          disabled={!anySelected}
          onClick={() => onSelectionChange(visible, false)}
        >
          Deselect all
        </Button>
        <Button
          className="h-8 min-w-0 px-1 text-xs"
          disabled={visible.length === 0}
          onClick={() => onSelectionChange(visible, "invert")}
        >
          Invert
        </Button>
      </fieldset>
      <fieldset className="max-h-64 min-w-0 overflow-y-auto py-1 pr-2 scrollbar-gutter-stable">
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
              <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">
                ({languageCounts.get(language)})
              </span>
            </label>
          ))
        )}
      </fieldset>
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
    <PopoverContent
      aria-label="Filter by language"
      className="w-72 max-w-(--radix-popover-content-available-width)"
    >
      <LanguageOptions {...props} />
    </PopoverContent>
  </Popover>
);
