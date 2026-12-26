import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  type SortingState,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ListFilter,
  Monitor,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { Fragment, useLayoutEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import * as v from "valibot";
import {
  Button,
  Input,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "./components/ui/controls.tsx";
import { languageStyle } from "./languages.ts";
import { type Profile, ProfileSchema } from "./schemas.ts";
import { createRepositorySearch } from "./search.ts";
import {
  applyTheme,
  readTheme,
  saveTheme,
  type Theme,
  ThemeSchema,
} from "./theme.ts";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const helper = createColumnHelper<
  typeof features,
  Profile["repositories"][number]
>();
const count = new Intl.NumberFormat("en-US");
const link =
  "font-medium text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";
const themeIcons = {
  system: <Monitor aria-hidden="true" />,
  light: <Sun aria-hidden="true" />,
  dark: <Moon aria-hidden="true" />,
};
const themeLabels: Record<Theme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};
const descriptionId = (name: string) => `description-${name}`;
const columnsFor = (username: string) =>
  helper.columns([
    helper.accessor("name", {
      header: "Repository",
      sortFn: "text",
      cell: ({ getValue, row }) => (
        <a
          className={link}
          href={`https://github.com/${getValue()}`}
          title={row.original.description || undefined}
        >
          {getValue()}
        </a>
      ),
    }),
    helper.accessor("mergedPRs", {
      header: "Merged PRs",
      cell: ({ getValue, row }) => (
        <a
          className={link}
          href={`https://github.com/${row.original.name}/pulls?${new URLSearchParams({ q: `is:pr is:merged author:${username}` })}`}
        >
          {count.format(getValue())}
        </a>
      ),
    }),
    helper.accessor("stars", {
      header: "Stars",
      cell: ({ getValue, row }) => (
        <a
          href={`https://github.com/${row.original.name}`}
          title={`Star count at last refresh: ${count.format(getValue())}`}
          className="inline-flex align-middle"
        >
          <img
            loading="lazy"
            className="h-5 max-w-none"
            src={`https://img.shields.io/github/stars/${row.original.name}?style=flat-square&label=%E2%98%85&color=57606a`}
            alt={`${count.format(getValue())} stars at last refresh`}
          />
        </a>
      ),
    }),
    helper.accessor("language", {
      header: "Primary language",
      sortFn: "text",
      cell: ({ getValue }) => {
        const language = getValue();
        return language === null ? null : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs font-medium whitespace-nowrap">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full"
              style={{ backgroundColor: `#${languageStyle(language).badge}` }}
            />
            {language}
          </span>
        );
      },
    }),
  ]);

export const App = ({ profile }: { profile: Profile }) => {
  const [theme, setTheme] = useState<Theme>(() => readTheme(window));
  useLayoutEffect(() => {
    applyTheme(theme, document.documentElement);
  }, [theme]);
  const [query, setQuery] = useState("");
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [expandedRepository, setExpandedRepository] = useState<string | null>(
    null,
  );
  const columns = useMemo(
    () => columnsFor(profile.username),
    [profile.username],
  );
  const languages = useMemo(
    () =>
      [
        ...new Set(
          profile.repositories.flatMap((repo) =>
            repo.language === null ? [] : [repo.language],
          ),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [profile.repositories],
  );
  const findRepositories = useMemo(
    () => createRepositorySearch(profile.repositories),
    [profile.repositories],
  );
  const filtered = useMemo(
    () => findRepositories(query, selectedLanguages),
    [findRepositories, query, selectedLanguages],
  );
  const table = useTable({
    features,
    columns,
    data: filtered,
    getRowId: (repo) => repo.name,
    state: { sorting },
    onSortingChange: setSorting,
    sortDescFirst: false,
    enableSortingRemoval: true,
    enableMultiSort: false,
  });
  const rows = table.getRowModel().rows;
  const totalPRs = profile.repositories.reduce(
    (total, repo) => total + repo.mergedPRs,
    0,
  );
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 border-b border-line pb-5">
        <div>
          <a className={link} href={`https://github.com/${profile.username}`}>
            @{profile.username}
          </a>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Open Source Contributions
          </h1>
          <p className="mt-2 text-sm text-muted">
            <strong className="text-ink">
              {count.format(profile.repositories.length)}
            </strong>{" "}
            repositories <span aria-hidden="true">&middot;</span>{" "}
            <strong className="text-ink">{count.format(totalPRs)}</strong>{" "}
            merged PRs
          </p>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <Button size="icon" aria-label="Theme" title={`Theme: ${theme}`}>
              {themeIcons[theme]}
            </Button>
          </MenuTrigger>
          <MenuContent>
            <MenuRadioGroup
              value={theme}
              onValueChange={(value) => {
                const next = v.parse(ThemeSchema, value);
                setTheme(next);
                saveTheme(window, next);
              }}
            >
              {ThemeSchema.options.map((item) => (
                <MenuRadioItem key={item} value={item}>
                  {themeIcons[item]}
                  {themeLabels[item]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
      </header>
      <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted"
          />
          <Input
            type="search"
            aria-label="Search"
            className="pl-9"
            placeholder="e.g. PDF converter"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </div>
        <Menu modal={false}>
          <MenuTrigger asChild>
            <Button
              aria-label="Languages"
              className="w-full min-w-0 justify-start"
            >
              <ListFilter aria-hidden="true" />
              <span className="truncate">
                {selectedLanguages.length === 0
                  ? "All languages"
                  : `Languages (${selectedLanguages.length})`}
              </span>
              <ChevronDown aria-hidden="true" className="ml-auto text-muted" />
            </Button>
          </MenuTrigger>
          <MenuContent className="w-56">
            {languages.map((item) => (
              <MenuCheckboxItem
                key={item}
                checked={selectedLanguages.includes(item)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  setSelectedLanguages((current) =>
                    checked
                      ? [...current, item]
                      : current.filter((language) => language !== item),
                  )
                }
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: `#${languageStyle(item).badge}` }}
                />
                <span className="truncate">{item}</span>
              </MenuCheckboxItem>
            ))}
            <MenuSeparator />
            <MenuItem
              disabled={selectedLanguages.length === 0}
              onSelect={() => setSelectedLanguages([])}
            >
              Clear filters
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      {selectedLanguages.length > 0 && (
        <fieldset className="mt-3 flex min-w-0 flex-wrap gap-1.5">
          <legend className="sr-only">Selected languages</legend>
          {selectedLanguages.map((language) => (
            <Button
              key={language}
              className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              aria-label={`Remove ${language} filter`}
              onClick={() =>
                setSelectedLanguages((current) =>
                  current.filter((item) => item !== language),
                )
              }
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: `#${languageStyle(language).badge}` }}
              />
              {language}
              <X aria-hidden="true" className="text-muted" />
            </Button>
          ))}
        </fieldset>
      )}
      <output className="my-3 block text-sm text-muted" aria-live="polite">
        {count.format(rows.length)} of{" "}
        {count.format(profile.repositories.length)} repositories
      </output>
      <section
        className="overflow-x-auto rounded-lg border border-line bg-panel focus-visible:outline-2 focus-visible:outline-offset-2"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard access to scrollable table.
        tabIndex={0}
        aria-label="Open source contributions table"
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-subtle text-muted">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const direction = header.column.getIsSorted();
                  return (
                    <th
                      scope="col"
                      key={header.id}
                      aria-sort={
                        direction === "asc"
                          ? "ascending"
                          : direction === "desc"
                            ? "descending"
                            : undefined
                      }
                      className="px-3 py-3 font-semibold sm:px-4"
                    >
                      <button
                        type="button"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-left hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                        title={
                          direction === "asc"
                            ? "Sort descending"
                            : direction === "desc"
                              ? "Clear sort"
                              : "Sort ascending"
                        }
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        {direction === "asc" ? (
                          <ArrowUp
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-link"
                          />
                        ) : direction === "desc" ? (
                          <ArrowDown
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-link"
                          />
                        ) : (
                          <ArrowDownUp
                            aria-hidden="true"
                            className="size-3.5 shrink-0 opacity-50"
                          />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <Fragment key={row.id}>
                <tr className="hover:bg-subtle">
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="px-3 py-3 align-middle wrap-anywhere sm:px-4"
                    >
                      {cell.column.id === "name" ? (
                        <div className="flex items-center gap-1.5">
                          {row.original.description ? (
                            <button
                              type="button"
                              aria-label={`Description for ${row.original.name}`}
                              aria-expanded={expandedRepository === row.id}
                              aria-controls={descriptionId(row.id)}
                              onClick={() =>
                                setExpandedRepository((current) =>
                                  current === row.id ? null : row.id,
                                )
                              }
                              className="group inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                            >
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4 transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none"
                              />
                            </button>
                          ) : (
                            <span
                              aria-hidden="true"
                              className="size-7 shrink-0"
                            />
                          )}
                          <table.FlexRender cell={cell} />
                        </div>
                      ) : (
                        <table.FlexRender cell={cell} />
                      )}
                    </td>
                  ))}
                </tr>
                {row.original.description && (
                  <tr
                    id={descriptionId(row.id)}
                    hidden={expandedRepository !== row.id}
                    className="bg-subtle"
                  >
                    <td
                      colSpan={columns.length}
                      className="py-3 pr-3 pl-[2.875rem] sm:pr-4 sm:pl-[3.125rem]"
                    >
                      <p className="max-w-3xl text-sm leading-relaxed text-muted wrap-anywhere">
                        {row.original.description}
                      </p>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-10 text-center text-muted"
                >
                  No matching repositories.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
};

export const mount = (target: HTMLElement, data: unknown) => {
  const profile = v.parse(ProfileSchema, data);
  const root = createRoot(target);
  root.render(<App profile={profile} />);
  return root;
};
