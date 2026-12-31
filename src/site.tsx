import {
  createColumnHelper,
  createSortedRowModel,
  functionalUpdate,
  rowSortingFeature,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronDown,
  Monitor,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import {
  parseAsArrayOf,
  parseAsString,
  useQueryState,
  useQueryStates,
} from "nuqs";
import { Fragment, useLayoutEffect, useMemo, useState } from "react";
import * as v from "valibot";
import { LanguageFilter } from "./components/language-filter.tsx";
import {
  Button,
  buttonVariants,
  Input,
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./components/ui/controls.tsx";
import { languageStyle } from "./languages.ts";
import {
  contributionTypeFromQuery,
  contributionTypeToQuery,
  type LanguageSelectionAction,
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
  updateSelectedLanguages,
} from "./query.ts";
import {
  activityUrl,
  type ContributionType,
  contributionTypes,
  filterContributionType,
  type RepositoryRow,
  repositoryLanguageCounts,
  repositoryRows,
} from "./repository-view.ts";
import type { Profile } from "./schemas.ts";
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
const helper = createColumnHelper<typeof features, RepositoryRow>();
const count = new Intl.NumberFormat("en-US");
const numericColumns = new Set(["mergedPRs", "issues", "discussions", "stars"]);
const columnAlignment = (id: string) =>
  numericColumns.has(id) ? "text-right tabular-nums" : "text-left";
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
const columnsFor = (username: string, type: ContributionType) =>
  helper.columns([
    helper.accessor("name", {
      header: "Repository",
      sortFn: "text",
      cell: ({ getValue, row }) => (
        <a
          className={link}
          href={`https://github.com/${getValue()}`}
          target="_blank"
          rel="noopener noreferrer"
          title={row.original.description || undefined}
        >
          {getValue()}
        </a>
      ),
    }),
    type === "prs"
      ? helper.accessor("mergedPRs", {
          header: "Pull Requests",
          cell: ({ getValue, row }) => (
            <a
              className={link}
              href={`https://github.com/${row.original.name}/pulls?${new URLSearchParams({ q: `is:pr is:merged author:${username}` })}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {count.format(getValue())}
            </a>
          ),
        })
      : helper.accessor((repo) => repo[type].length, {
          id: type,
          header: typeLabels[type],
          cell: ({ getValue, row }) => (
            <a
              className={link}
              href={activityUrl(row.original.name, username, type)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {count.format(getValue())}
            </a>
          ),
        }),
    helper.accessor("stars", {
      header: "Stars",
      sortUndefined: "last",
      cell: ({ getValue, row }) => {
        const stars = getValue();
        return stars === undefined ? (
          <span
            className="text-muted"
            title="Star count unavailable in this snapshot"
          >
            —
          </span>
        ) : (
          <a
            href={`https://github.com/${row.original.name}`}
            target="_blank"
            rel="noopener noreferrer"
            title={`Star count at last refresh: ${count.format(stars)}`}
            className="inline-flex align-middle"
          >
            <img
              loading="lazy"
              className="h-5 max-w-none"
              src={`https://img.shields.io/github/stars/${row.original.name}?style=flat-square&label=%E2%98%85&color=57606a`}
              alt={`${count.format(stars)} stars at last refresh`}
            />
          </a>
        );
      },
    }),
    helper.accessor("language", {
      header: "Language",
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

type Repository = RepositoryRow;
const hasMetadata = (repo: Repository) =>
  Boolean(
    repo.license ||
      repo.homepage ||
      repo.pushedAt ||
      repo.archived ||
      repo.forks !== undefined,
  );
const hasDetails = (repo: Repository) =>
  Boolean(repo.description || repo.topics.length > 0 || hasMetadata(repo));

const RepositoryDetails = ({ repo }: { repo: Repository }) => (
  <div className="space-y-3 contain-inline-size">
    {repo.description && (
      <p className="max-w-3xl text-sm leading-relaxed text-muted wrap-anywhere">
        {repo.description}
      </p>
    )}
    {repo.topics.length > 0 && (
      <ul
        aria-label="Repository topics"
        className="flex flex-wrap gap-x-1.5 gap-y-1.5 text-xs text-muted"
      >
        {repo.topics.map((topic) => (
          <li
            key={topic}
            className="rounded-full border border-line bg-panel px-2 py-0.5 wrap-anywhere"
          >
            {topic}
          </li>
        ))}
      </ul>
    )}
    {hasMetadata(repo) && (
      <dl
        aria-label="Repository metadata"
        className="flex flex-wrap gap-x-5 gap-y-2 text-xs leading-relaxed text-muted wrap-anywhere"
      >
        {repo.license && (
          <div className="flex items-baseline gap-1">
            <dt>Licence:</dt>
            <dd className="font-medium text-ink">{repo.license}</dd>
          </div>
        )}
        {repo.forks !== undefined && (
          <div className="flex items-baseline gap-1">
            <dt>Forks:</dt>
            <dd className="font-medium text-ink">{count.format(repo.forks)}</dd>
          </div>
        )}
        {repo.pushedAt && (
          <div className="flex items-baseline gap-1">
            <dt>Last push:</dt>
            <dd className="font-medium text-ink">
              <time dateTime={repo.pushedAt}>{repo.pushedAt.slice(0, 10)}</time>
            </dd>
          </div>
        )}
        {repo.homepage && (
          <div className="flex max-w-full items-baseline gap-1">
            <dt className="shrink-0">Website:</dt>
            <dd className="min-w-0">
              <a
                className={link}
                href={repo.homepage}
                target="_blank"
                rel="noopener noreferrer"
              >
                {repo.homepage}
              </a>
            </dd>
          </div>
        )}
        {repo.archived && (
          <div className="flex items-baseline gap-1">
            <dt>Status:</dt>
            <dd className="font-medium text-ink">Archived</dd>
          </div>
        )}
      </dl>
    )}
  </div>
);

const typeLabels: Record<ContributionType, string> = {
  prs: "Pull requests",
  issues: "Issues",
  discussions: "Discussions",
};

export const App = ({ profile }: { profile: Profile }) => {
  const hasActivity = profile.activity !== undefined;
  const [typeQuery, setTypeQuery] = useQueryStates(
    { types: parseAsString, view: parseAsString },
    { history: "push" },
  );
  const activeType = useMemo(
    () =>
      contributionTypeFromQuery(typeQuery.types, typeQuery.view, hasActivity),
    [typeQuery, hasActivity],
  );
  const repositories = useMemo(() => repositoryRows(profile), [profile]);
  const eligibleRows = useMemo(
    () => filterContributionType(repositories, activeType),
    [repositories, activeType],
  );
  const [theme, setTheme] = useState<Theme>(() => readTheme(window));
  useLayoutEffect(() => {
    applyTheme(theme, document.documentElement);
  }, [theme]);
  const [query, setQuery] = useQueryState(
    "q",
    parseAsString.withDefault("").withOptions({ history: "replace" }),
  );
  const [languageQuery, setLanguageQuery] = useQueryState(
    "languages",
    parseAsArrayOf(parseAsString)
      .withDefault([])
      .withOptions({ history: "push" }),
  );
  const [sortQuery, setSortQuery] = useQueryStates(
    { sort: parseAsString, order: parseAsString },
    { history: "push" },
  );
  const sorting = useMemo(
    () => sortingFromQuery(sortQuery, activeType),
    [sortQuery, activeType],
  );
  const [expandedRepositories, setExpandedRepositories] = useState(
    () => new Set<string>(),
  );
  const columns = useMemo(
    () => columnsFor(profile.username, activeType),
    [profile.username, activeType],
  );
  const languageCounts = useMemo(
    () => repositoryLanguageCounts(eligibleRows),
    [eligibleRows],
  );
  const languages = useMemo(() => [...languageCounts.keys()], [languageCounts]);
  const selectedLanguages = useMemo(
    () => selectedLanguagesFromQuery(languageQuery, languages),
    [languageQuery, languages],
  );
  const changeLanguages = (
    items: readonly string[],
    action: LanguageSelectionAction,
  ) => {
    void setLanguageQuery((current) =>
      updateSelectedLanguages(current, items, action, languages),
    );
  };
  const findRepositories = useMemo(
    () => createRepositorySearch(eligibleRows),
    [eligibleRows],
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
    onSortingChange: (updater) => {
      void setSortQuery((current) =>
        sortingToQuery(
          functionalUpdate(updater, sortingFromQuery(current, activeType)),
        ),
      );
    },
    sortDescFirst: false,
    enableSortingRemoval: true,
    enableMultiSort: false,
  });
  const rows = table.getRowModel().rows;
  const repositoryCount = eligibleRows.length;
  const repositoryLabel = repositoryCount === 1 ? "repository" : "repositories";
  const isFiltering = query.trim() !== "" || selectedLanguages.length > 0;
  const total = eligibleRows.reduce(
    (sum, repo) =>
      sum + (activeType === "prs" ? repo.mergedPRs : repo[activeType].length),
    0,
  );
  const contributionLabel = {
    prs: ["pull request", "pull requests"],
    issues: ["issue", "issues"],
    discussions: ["discussion", "discussions"],
  }[activeType][total === 1 ? 0 : 1];
  const content = (
    <>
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
            placeholder="e.g. auth"
            value={query}
            onChange={(event) => {
              void setQuery(event.currentTarget.value);
            }}
          />
        </div>
        <LanguageFilter
          languageCounts={languageCounts}
          selected={selectedLanguages}
          onSelectionChange={changeLanguages}
        />
      </div>
      {selectedLanguages.length > 0 && (
        <fieldset className="mt-3 flex min-w-0 flex-wrap gap-1.5">
          <legend className="sr-only">Selected languages</legend>
          {selectedLanguages.map((language) => (
            <Button
              key={language}
              className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              aria-label={`Remove ${language} filter`}
              onClick={() => changeLanguages([language], false)}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{
                  backgroundColor: `#${languageStyle(language).badge}`,
                }}
              />
              {language}
              <X aria-hidden="true" className="text-muted" />
            </Button>
          ))}
        </fieldset>
      )}
      <output
        className="my-3 block text-sm text-muted empty:my-0 empty:h-6"
        aria-live="polite"
      >
        {isFiltering &&
          `${count.format(rows.length)} of ${count.format(repositoryCount)} ${repositoryLabel}`}
      </output>
      <section
        className="overflow-x-auto rounded-lg border border-line bg-panel focus-visible:outline-2 focus-visible:outline-offset-2"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard access to scrollable table.
        tabIndex={0}
        aria-label="External contributions table"
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-subtle text-muted">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const direction = header.column.getIsSorted();
                  const alignment = columnAlignment(header.column.id);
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
                      className={`px-3 py-3 font-semibold sm:px-4 ${alignment}`}
                    >
                      <button
                        type="button"
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link ${alignment}`}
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
                <tr className="transition-colors hover:bg-subtle/40 motion-reduce:transition-none">
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={`px-3 py-3 align-middle wrap-anywhere sm:px-4 ${columnAlignment(cell.column.id)}`}
                    >
                      {cell.column.id === "name" ? (
                        <div className="flex items-center gap-1">
                          <table.FlexRender cell={cell} />
                          {hasDetails(row.original) && (
                            <button
                              type="button"
                              aria-label={`Description for ${row.original.name}`}
                              aria-expanded={expandedRepositories.has(row.id)}
                              aria-controls={descriptionId(row.id)}
                              onClick={() =>
                                setExpandedRepositories((current) => {
                                  const next = new Set(current);
                                  if (next.has(row.id)) {
                                    next.delete(row.id);
                                  } else {
                                    next.add(row.id);
                                  }
                                  return next;
                                })
                              }
                              className="group inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-line/40 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none"
                            >
                              <ChevronDown
                                aria-hidden="true"
                                className="size-3.5 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
                              />
                            </button>
                          )}
                        </div>
                      ) : (
                        <table.FlexRender cell={cell} />
                      )}
                    </td>
                  ))}
                </tr>
                {hasDetails(row.original) && (
                  <tr
                    id={descriptionId(row.id)}
                    hidden={!expandedRepositories.has(row.id)}
                    className="bg-subtle/40"
                  >
                    <td
                      colSpan={columns.length}
                      className="px-3 py-4 sm:px-4 sm:py-5"
                    >
                      <RepositoryDetails repo={row.original} />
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
    </>
  );
  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-8 sm:px-8 sm:pt-10 sm:pb-12">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 border-b border-line pb-5">
        <div>
          <a
            className={link}
            href={`https://github.com/${profile.username}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            @{profile.username}
          </a>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            External Contributions
          </h1>
          <p className="mt-2 text-sm text-muted">
            <strong className="text-ink">{count.format(total)}</strong>{" "}
            {contributionLabel} across{" "}
            <strong className="text-ink">
              {count.format(repositoryCount)}
            </strong>{" "}
            public {repositoryLabel}.
          </p>
        </div>
        <TooltipProvider delayDuration={300}>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <a
                  className={buttonVariants({ size: "icon" })}
                  href="https://github.com/nktnet1"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="sr-only">GitHub profile</span>
                  <svg
                    viewBox="0 0 16 16"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                  </svg>
                </a>
              </TooltipTrigger>
              <TooltipContent>GitHub profile</TooltipContent>
            </Tooltip>
            <Menu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <MenuTrigger asChild>
                    <Button size="icon" aria-label="Theme">
                      {themeIcons[theme]}
                    </Button>
                  </MenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Theme: {theme}</TooltipContent>
              </Tooltip>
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
          </div>
        </TooltipProvider>
      </header>
      {hasActivity ? (
        <Tabs
          value={activeType}
          onValueChange={(value) => {
            const next = v.parse(v.picklist(contributionTypes), value);
            void setTypeQuery(contributionTypeToQuery(next));
          }}
        >
          <TabsList aria-label="Contribution types">
            {contributionTypes.map((type) => (
              <TabsTrigger key={type} value={type}>
                {typeLabels[type]}
              </TabsTrigger>
            ))}
          </TabsList>
          {contributionTypes.map((type) => (
            <TabsContent key={type} value={type}>
              {type === activeType && content}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        content
      )}
    </main>
  );
};
