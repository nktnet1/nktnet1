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
  ListFilter,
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
import {
  Fragment,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "./components/ui/controls.tsx";
import { languageStyle } from "./languages.ts";
import {
  selectedLanguagesFromQuery,
  sortingFromQuery,
  sortingToQuery,
} from "./query.ts";
import type { Activity, Profile } from "./schemas.ts";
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
          target="_blank"
          rel="noopener noreferrer"
          title={row.original.description || undefined}
        >
          {getValue()}
        </a>
      ),
    }),
    helper.accessor("mergedPRs", {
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
    }),
    helper.accessor("stars", {
      header: "Stars",
      cell: ({ getValue, row }) => (
        <a
          href={`https://github.com/${row.original.name}`}
          target="_blank"
          rel="noopener noreferrer"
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

type Repository = Profile["repositories"][number];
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

const ActivityLinks = ({
  name,
  kind,
  numbers,
}: {
  name: string;
  kind: "issues" | "discussions";
  numbers: number[];
}) =>
  numbers.length === 0 ? (
    <span className="text-muted">0</span>
  ) : (
    <details className="min-w-16">
      <summary
        className="cursor-pointer font-medium text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        aria-label={`View ${kind} in ${name} (${count.format(numbers.length)})`}
      >
        {count.format(numbers.length)}
      </summary>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {numbers.map((number) => (
          <li key={number}>
            <a
              className={link}
              href={`https://github.com/${name}/${kind}/${number}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              #{number}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );

const ActivityView = ({ activity }: { activity: Activity }) => {
  const [query, setQuery] = useQueryState(
    "activityQ",
    parseAsString.withDefault(""),
  );
  const totalIssues = activity.reduce(
    (total, repo) => total + repo.issues.length,
    0,
  );
  const totalDiscussions = activity.reduce(
    (total, repo) => total + repo.discussions.length,
    0,
  );
  const filtered = activity.filter((repo) =>
    repo.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="mt-6 space-y-4" aria-label="Other activity">
      <p className="text-sm text-muted">
        Public external issues and discussions you started. This activity does
        not affect merged PR totals or rankings. Expand a count to view
        individual items.
      </p>
      <dl className="grid grid-cols-3 gap-3 rounded-lg border border-line bg-panel p-4">
        <div>
          <dt className="text-sm text-muted">Issues opened</dt>
          <dd className="mt-1 text-2xl font-semibold">
            {count.format(totalIssues)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Discussions started</dt>
          <dd className="mt-1 text-2xl font-semibold">
            {count.format(totalDiscussions)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Repositories</dt>
          <dd className="mt-1 text-2xl font-semibold">
            {count.format(activity.length)}
          </dd>
        </div>
      </dl>
      <Input
        type="search"
        aria-label="Search other activity"
        placeholder="Search repositories"
        value={query}
        onChange={(event) => {
          void setQuery(event.currentTarget.value);
        }}
      />
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table
          className="w-full border-collapse text-left text-sm"
          aria-label="Issues and discussions by repository"
        >
          <thead className="bg-subtle text-muted">
            <tr>
              <th scope="col" className="px-3 py-3 font-semibold sm:px-4">
                Repository
              </th>
              <th scope="col" className="px-3 py-3 font-semibold sm:px-4">
                Issues
              </th>
              <th scope="col" className="px-3 py-3 font-semibold sm:px-4">
                Discussions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((repo) => (
              <tr key={repo.name}>
                <td className="px-3 py-3 align-top wrap-anywhere sm:px-4">
                  <a
                    className={link}
                    href={`https://github.com/${repo.name}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {repo.name}
                  </a>
                </td>
                <td className="px-3 py-3 align-top sm:px-4">
                  <ActivityLinks
                    name={repo.name}
                    kind="issues"
                    numbers={repo.issues}
                  />
                </td>
                <td className="px-3 py-3 align-top sm:px-4">
                  <ActivityLinks
                    name={repo.name}
                    kind="discussions"
                    numbers={repo.discussions}
                  />
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-muted">
                  {activity.length === 0
                    ? "No other activity found."
                    : "No matching repositories."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const ContributionTabs = ({
  activity,
  showActivity,
  onValueChange,
  children,
}: {
  activity: Activity | undefined;
  showActivity: boolean;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) =>
  activity === undefined ? (
    children
  ) : (
    <Tabs
      value={showActivity ? "activity" : "prs"}
      onValueChange={onValueChange}
    >
      <TabsList aria-label="Contribution views">
        <TabsTrigger value="prs">Pull requests</TabsTrigger>
        <TabsTrigger value="activity">Other activity</TabsTrigger>
      </TabsList>
      <TabsContent value="prs">{children}</TabsContent>
      <TabsContent value="activity">
        <ActivityView activity={activity} />
      </TabsContent>
    </Tabs>
  );

export const App = ({ profile }: { profile: Profile }) => {
  const [view, setView] = useQueryState(
    "view",
    parseAsString.withOptions({ history: "push" }),
  );
  const activity = profile.activity;
  const showActivity = view === "activity" && activity !== undefined;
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
  const sorting = useMemo(() => sortingFromQuery(sortQuery), [sortQuery]);
  const [expandedRepositories, setExpandedRepositories] = useState(
    () => new Set<string>(),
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
  const selectedLanguages = useMemo(
    () => selectedLanguagesFromQuery(languageQuery, languages),
    [languageQuery, languages],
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
    onSortingChange: (updater) => {
      void setSortQuery((current) =>
        sortingToQuery(functionalUpdate(updater, sortingFromQuery(current))),
      );
    },
    sortDescFirst: false,
    enableSortingRemoval: true,
    enableMultiSort: false,
  });
  const rows = table.getRowModel().rows;
  const repositoryCount = profile.repositories.length;
  const repositoryLabel = repositoryCount === 1 ? "repository" : "repositories";
  const isFiltering = query.trim() !== "" || selectedLanguages.length > 0;
  const totalPRs = profile.repositories.reduce(
    (total, repo) => total + repo.mergedPRs,
    0,
  );
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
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
            {showActivity
              ? "Other Activity"
              : "External Open Source Contributions"}
          </h1>
          {!showActivity && (
            <p className="mt-2 text-sm text-muted">
              <strong className="text-ink">{count.format(totalPRs)}</strong>{" "}
              {totalPRs === 1 ? "pull request" : "pull requests"} across{" "}
              <strong className="text-ink">
                {count.format(repositoryCount)}
              </strong>{" "}
              public {repositoryLabel}.
            </p>
          )}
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
      <ContributionTabs
        activity={activity}
        showActivity={showActivity}
        onValueChange={(value) => {
          void setView(value === "activity" ? "activity" : null);
        }}
      >
        <div>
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
                  <ChevronDown
                    aria-hidden="true"
                    className="ml-auto text-muted"
                  />
                </Button>
              </MenuTrigger>
              <MenuContent className="w-56">
                {languages.map((item) => (
                  <MenuCheckboxItem
                    key={item}
                    checked={selectedLanguages.includes(item)}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(checked) => {
                      void setLanguageQuery((current) =>
                        selectedLanguagesFromQuery(
                          checked
                            ? [...current, item]
                            : current.filter((language) => language !== item),
                          languages,
                        ),
                      );
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: `#${languageStyle(item).badge}`,
                      }}
                    />
                    <span className="truncate">{item}</span>
                  </MenuCheckboxItem>
                ))}
                <MenuSeparator />
                <MenuItem
                  disabled={selectedLanguages.length === 0}
                  onSelect={() => {
                    void setLanguageQuery([]);
                  }}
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
                  onClick={() => {
                    void setLanguageQuery((current) =>
                      selectedLanguagesFromQuery(
                        current.filter((item) => item !== language),
                        languages,
                      ),
                    );
                  }}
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
            aria-label="External open source contributions table"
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
                    <tr className="transition-colors hover:bg-subtle/40 motion-reduce:transition-none">
                      {row.getAllCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="px-3 py-3 align-middle wrap-anywhere sm:px-4"
                        >
                          {cell.column.id === "name" ? (
                            <div className="flex items-center gap-1">
                              <table.FlexRender cell={cell} />
                              {hasDetails(row.original) && (
                                <button
                                  type="button"
                                  aria-label={`Description for ${row.original.name}`}
                                  aria-expanded={expandedRepositories.has(
                                    row.id,
                                  )}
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
        </div>
      </ContributionTabs>
    </main>
  );
};
