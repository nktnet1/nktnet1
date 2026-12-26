import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_equalsString,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  type SortingState,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useLayoutEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import * as v from "valibot";
import { languageStyle } from "./languages.ts";
import { type Profile, ProfileSchema } from "./schemas.ts";
import {
  applyTheme,
  readTheme,
  saveTheme,
  type Theme,
  ThemeSchema,
} from "./theme.ts";

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
    equalsString: filterFn_equalsString,
  },
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const helper = createColumnHelper<
  typeof features,
  Profile["repositories"][number]
>();
const count = new Intl.NumberFormat("en-US");
const control =
  "w-full min-w-0 rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link";
const link =
  "font-medium text-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";
const SortSchema = v.picklist(["default", "name", "prs", "stars", "language"]);
type Sort = v.InferOutput<typeof SortSchema>;
const orders: Record<Sort, SortingState> = {
  default: [],
  name: [{ id: "name", desc: false }],
  prs: [
    { id: "mergedPRs", desc: true },
    { id: "name", desc: false },
  ],
  stars: [
    { id: "stars", desc: true },
    { id: "name", desc: false },
  ],
  language: [
    { id: "language", desc: false },
    { id: "name", desc: false },
  ],
};

const columnsFor = (username: string) =>
  helper.columns([
    helper.accessor("name", {
      header: "Repository",
      sortFn: "text",
      cell: ({ getValue }) => (
        <a className={link} href={`https://github.com/${getValue()}`}>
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
      filterFn: "equalsString",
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
  const [language, setLanguage] = useState("");
  const [sort, setSort] = useState<Sort>("default");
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
  const table = useTable({
    features,
    columns,
    data: profile.repositories,
    state: {
      globalFilter: query.trim(),
      columnFilters: language ? [{ id: "language", value: language }] : [],
      sorting: orders[sort],
    },
    globalFilterFn: "includesString",
    getColumnCanGlobalFilter: (column) =>
      column.id === "name" || column.id === "language",
  });
  const rows = table.getRowModel().rows;
  const totalPRs = profile.repositories.reduce(
    (total, repo) => total + repo.mergedPRs,
    0,
  );
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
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
        <label className="flex items-center gap-2 text-sm text-muted">
          Theme
          <select
            className={control}
            value={theme}
            onChange={(event) => {
              const next = v.parse(ThemeSchema, event.currentTarget.value);
              setTheme(next);
              saveTheme(window, next);
            }}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </header>
      <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="grid gap-1 text-sm font-medium">
          Search
          <input
            type="search"
            className={control}
            placeholder="Repository or language"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Language
          <select
            className={control}
            value={language}
            onChange={(event) => setLanguage(event.currentTarget.value)}
          >
            <option value="">All languages</option>
            {languages.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Sort
          <select
            className={control}
            value={sort}
            onChange={(event) =>
              setSort(v.parse(SortSchema, event.currentTarget.value))
            }
          >
            <option value="default">Default ranking</option>
            <option value="name">Repository (A-Z)</option>
            <option value="prs">Merged PRs (most first)</option>
            <option value="stars">Stars (most first)</option>
            <option value="language">Primary language (A-Z)</option>
          </select>
        </label>
      </div>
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
                {group.headers.map((header) => (
                  <th
                    scope="col"
                    key={header.id}
                    className="px-3 py-3 font-semibold sm:px-4"
                  >
                    <table.FlexRender header={header} />
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-subtle">
                {row.getAllCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="px-3 py-3 align-middle wrap-anywhere sm:px-4"
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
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
