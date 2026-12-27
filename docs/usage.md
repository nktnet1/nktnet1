# GitHub profile contributions

Generate a compact Markdown table of public external repositories where you have
at least one merged pull request. The default configuration is for `nktnet1`.
The generator is a small TypeScript CLI using native Node.js `fetch`, filesystem
APIs and `util.styleText`, with Commander and Valibot.

## Setup

1. Create or clone your public profile repository, `nktnet1/nktnet1`. GitHub
   displays the root `README.md` of a public repository named after your login
   on your profile. See [GitHub's profile README documentation](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme).
2. Copy the contents of this project into the repository. If you have an existing
   profile README, keep it and add the following block rather than replacing it:

   ```markdown
   <!-- Open source contributions are generated automatically. See docs/usage.md for configuration. -->

   ## External Contributions

   <!-- contributions:start -->
   *Not generated yet.*
   <!-- contributions:end -->
   ```

   Each marker must be on its own line and occur exactly once. Generation replaces
   only the marked content, then Biome formats the complete Markdown file. The
   HTML comment is hidden on the rendered profile.
3. Use Node.js 26 (see `.nvmrc`) and pnpm 12.30.1 (see `packageManager`). For example,
   with nvm and npm already installed:

   ```sh
   nvm install
   nvm use
   npm install -g pnpm@12.30.1
   pnpm install
   pnpm exec lefthook install
   pnpm exec playwright install chromium
   pnpm verify
   ```

   The ZIP contains exact direct dependency versions but no generated lockfile.
   Commit the `pnpm-lock.yaml` created by the initial install to lock the
   transitive dependencies too. The workflows use a frozen install if the lockfile
   is present. Run `pnpm update --latest` when you deliberately want to upgrade
   dependencies, keep Vitest and its coverage provider aligned, and rerun the checks.
4. Review `contributions.json` and provide a GitHub token if tracking other activity
   (optional for PR-only mode). To avoid
   putting a token into shell history, you can use GitHub CLI (`gh auth login`)
   and `GH_TOKEN="$(gh auth token)" pnpm contributions generate`. Alternatively,
   set `GH_TOKEN` in a local `.env` file (ignored by Git) or export it from your
   shell. Do not commit tokens. `GITHUB_TOKEN` is the fallback variable. Public
   PR searches work without authentication, but GitHub imposes much lower limits.
5. Validate and preview, then write when you are happy with the output:

   ```sh
   pnpm contributions validate
   pnpm contributions generate
   pnpm contributions generate --write
   git diff -- README.md
   ```

   Progress is written to stderr as search pages and repository metadata are
   fetched, with elapsed times for live search pages and repository requests.
   All enabled searches (merged PRs, authored issues and authored discussions)
   complete before a single metadata stage for their combined repository list.
   Each search has its own page progress and collected repository count.
   Each repository has a heading with its status and an indented line of metrics:
   stars, contribution counts and primary language, plus a weighted score for PRs.
   Reasons are shown for exclusions and star exceptions, with separate markers
   for secondary, documentation and low priority in PR progress. A repository
   that fails PR thresholds may still be included for its issues or discussions.
   Progress counters align, repository names are emphasised, and metric values
   and statuses use selective colour on supported terminals.
   Repositories excluded by name or owner before fetching are marked as skipped
   without an API request. For renamed repositories, counts and decisions reflect
   the canonical group collected so far and are recalculated after all aliases
   have been fetched. The log also reports the number of matching repositories
   and merged PRs, and the total generation time, including formatting and
   writing when enabled.
   Preview Markdown is written to stdout, so it can be redirected
   without including progress messages. With `--write`, the installed Biome
   formatter processes the generated README before it is written atomically.
   Preview mode does not format or edit the README, but it can populate the local cache.
   Empty results can be previewed, but a write is rejected by default to protect
   an existing contribution table. Check the token, filters and search results
   and try `--refresh` before deliberately allowing an empty list with
   `pnpm contributions generate --write --allow-empty`.

   Generation also writes `contributions-data.json` beside the README, containing
   only validated public display data. Commit only README.md and push it to your
   profile repository. The ignored snapshot is required for local Pages builds
   and previews.

## Configuration

Edit `contributions.json`. All settings except `username` are optional and use the
defaults shown below. The names in the lists are examples. The checked-in
`contributions.json` contains the actual profile filters.

```json
{
  "username": "nktnet1",
  "pagesUrl": "https://nktnet1.github.io/nktnet1/",
  "excludeRepositories": ["example-org/example-repo"],
  "excludeOwners": ["example-owner"],
  "minimumStars": 0,
  "includeRepositories": ["example-org/docs"],
  "secondaryRepositories": ["example-org/types"],
  "documentationRepositories": ["example-org/docs"],
  "deprioritizedRepositories": ["example-org/curated-list"],
  "minimumMergedPRs": 1,
  "trackActivity": false,
  "sortBy": "weighted",
  "showDescriptions": false,
  "showStars": true,
  "showLanguage": false,
  "cacheTtlSeconds": 21600,
  "languageOverrides": { "example-org/docs": "Markdown" },
  "maxPRLinks": 0
}
```

| Key                         | Meaning                                                                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `username`                  | GitHub login whose merged PRs are searched; repositories it owns are always excluded.                                                                                                                                       |
| `pagesUrl`                  | Optional absolute HTTP(S) URL for the interactive view link above all contribution headings.                                                                                                                                |
| `excludeRepositories`       | Exact `owner/repo` names to exclude, case-insensitive.                                                                                                                                                                      |
| `excludeOwners`             | Exact user or organisation names to exclude, case-insensitive. Use this for your own organisations or projects you do not want shown.                                                                                       |
| `minimumStars`              | Non-negative integer. Only repositories with at least this many stars are shown (default `0`).                                                                                                                              |
| `includeRepositories`       | Case-insensitive exact `owner/repo` names exempt from the star threshold only, such as official companion repositories.                                                                                                     |
| `secondaryRepositories`     | Case-insensitive exact `owner/repo` names to place below regular repositories but above documentation (default `[]`).                                                                                                       |
| `documentationRepositories` | Case-insensitive exact `owner/repo` names to place below secondary repositories but above the final tier (default `[]`).                                                                                                    |
| `deprioritizedRepositories` | Case-insensitive exact `owner/repo` names to place below all other matching repositories, regardless of sorting mode (default `[]`).                                                                                        |
| `minimumMergedPRs`          | Positive integer; repositories below this count are omitted.                                                                                                                                                                |
| `trackActivity`             | Collect authored public issues and discussions in separate collapsed README tables and the Pages snapshot (default `false`, enabled for this profile). Requires an authenticated token with public Discussions read access. |
| `sortBy`                    | `weighted` (default), `stars`, `contributions`, or `name`. Numeric sorts are descending, with alphabetical tie-breaks.                                                                                                      |
| `showDescriptions`          | Include an optional description column (default `false`).                                                                                                                                                                   |
| `showStars`                 | Include live Shields.io star badges (default `true`).                                                                                                                                                                       |
| `showLanguage`              | Include Shields.io primary-language name badges (default `false`, enabled in the profile configuration).                                                                                                                    |
| `cacheTtlSeconds`           | Cache lifetime in seconds (default `21600`, six hours). Set to `0` to disable reads and writes.                                                                                                                             |
| `languageOverrides`         | Map of canonical `owner/repo` names to explicit display labels, matched case-insensitively (default `{}`).                                                                                                                  |
| `maxPRLinks`                | Integer from 0 to 100, default `0`. Positive values add a column of individual PR links, highest numbers first.                                                                                                             |

The profile configuration uses a 100-star minimum, with exceptions for
`Dokploy/website`, `gotenberg/gotenberg.dev`, `xabd/PrivacyScanner` and
`arduoi/extensions`, and `gianklug/wearewaylandnow`. Explicit repository and owner exclusions are permanent until
removed from the config. Low-star repositories need no explicit exclusion unless
they should stay hidden even after reaching the threshold. Star exceptions cannot
override ownership, visibility, explicit exclusions or `minimumMergedPRs`.
Use canonical repository names (after any GitHub rename) for star exceptions.
Selected type-definition and starter repositories are placed in the
secondary tier via `secondaryRepositories`. Documentation and website
repositories form a separate tier via `documentationRepositories`. Curated lists
and resource indexes are retained but placed at the bottom via
`deprioritizedRepositories`, including listings of your own projects. These
settings affect ordering and collapse those repositories in the README, but do
not bypass any filters. A repository listed in multiple tiers belongs to the
lowest applicable tier.
The generator does not attempt to infer the type of contribution or ownership
of projects mentioned within PRs. Small test and bug-report repositories are
left to the star threshold rather than listed individually.

The profile shows an interactive view link above all contribution headings when
`pagesUrl` is configured. The Pull Requests section shows a total repository and
merged PR count, and a compact Markdown table with repository links, linked
merged PR counts, dynamic star badges and primary-language badges
(when enabled). Secondary, documentation and deprioritised repositories appear
in a single table inside a collapsed "More contributions" section, preserving
the tier order. The totals include every matching repository, and the interactive
site still lists them all.
The generator omits the collapsed section when there are no lower-priority
matches and omits the main table when every match is lower priority.
The default `weighted` ordering balances repository popularity with contribution
frequency using `log10(stars + 1) + 2 * log10(mergedPRs + 1)`. The logarithms
reduce the influence of outliers, and merged PRs receive twice the weight of
stars in log space. This is a ranking heuristic, not a measure of contribution
quality. The score is shown in the CLI log, not the profile. Use `stars`,
`contributions` or `name` for alternative orderings. The generator orders regular
repositories first, then secondary, documentation and deprioritised repositories,
using the selected sorting method within each tier. Use canonical repository
names (after any GitHub rename) in all priority lists. Remove `previewLimit` from
any older custom config.

[Shields.io star badges](https://shields.io/badges/git-hub-repo-stars) update
independently of README commits and link to the repository homepage. Badge
values can lag due to Shields.io and GitHub image caching. They do not require
any additional tokens or npm dependencies. If the badge service is unavailable,
repository and PR links remain usable. Star counts from the GitHub API are still
used during generation for ordering and filtering. The scheduled workflow still
updates those, the list of repositories and the merged PR counts.
[Shields.io static badges](https://shields.io/docs/static-badges) display the
primary language name rather than its percentage of repository code. A repository
with no detected primary language has an empty cell unless explicitly labelled
in `languageOverrides`. The profile uses `Markdown` for `gotenberg/awesome-gotenberg`
and `offa/android-foss`, whose main content is Markdown, and `YAML` for
`awesome-selfhosted/awesome-selfhosted-data`, a YAML data collection. Overrides are display
labels, not GitHub-detected languages. The language field comes from metadata
already fetched by the CLI, so this adds no API requests during generation.
Language badges use a local palette based on [GitHub Linguist](https://github.com/github-linguist/linguist/blob/main/lib/linguist/languages.yml)
for common languages, with corresponding ANSI colours in terminal progress.
Unrecognised languages use neutral grey. No extra network requests are needed.
Language names refresh on generation, while star badges update independently. The language badge describes the repository, not necessarily the
language of the contributed PRs.

```markdown
### Pull Requests

**1 external repository** &middot; **2 merged PRs**

| Repository                                        |                                                                      Pull Requests |                                                                                                                                                            Stars |
| :------------------------------------------------ | ---------------------------------------------------------------------------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [owner/project](https://github.com/owner/project) | [2](https://github.com/owner/project/pulls?q=is%3Apr+is%3Amerged+author%3Anktnet1) | [![Stars for owner/project](https://img.shields.io/github/stars/owner/project?style=flat-square&label=%E2%98%85&color=57606a)](https://github.com/owner/project) |
```

The CLI accepts alternative file paths:

```sh
pnpm contributions validate --config custom.json --readme PROFILE.md
pnpm contributions generate -c custom.json -r PROFILE.md --write
pnpm contributions --help
```

## Local cache

Successful, complete PR, issue and discussion searches and public repository metadata are cached in
`.cache/github-contributions/` next to the configuration file. Entries normally expire
individually after `cacheTtlSeconds` (six hours by default). Repeated previews,
README generation reuses fresh entries, so adjusting filters,
sorting or language labels does not require fetching the same data again.
Progress logs identify cache hits with `[cache]` instead of elapsed times or
entry ages. Total generation time is always reported. The cache is ignored by Git.
Tokens are not stored in the cache, and entries are scoped to the credential
and query or repository. Invalid or expired entries are fetched again. Failed
requests are not cached, non-public metadata is not saved, and writes are atomic.
If the cache cannot be written, the generator logs a warning and continues.
Cached visibility, star counts and PRs are snapshots, so they can lag changes
until expiry. Star badges are unaffected and still refresh independently.

```sh
pnpm contributions generate --refresh
pnpm contributions generate --write --refresh
```

`--refresh` bypasses cache reads and replaces entries on successful fetches.
Set `cacheTtlSeconds` in your contribution configuration to any non-negative
integer in seconds (for example, `3600` for one hour or `86400` for one day).
Set it to `0` to disable the persistent cache, or delete the local cache directory
to discard saved entries. The scheduled workflow uses
`--refresh` to request current data. Within each generation, PRs, issues and
discussions share repository lookups, including known canonical names, even
with `--refresh` or persistent caching disabled.

For explicit cache-only generation, even after the usual TTL expires, use:

```sh
pnpm contributions generate --write --offline
```

This performs no GitHub API requests. It requires a complete, valid cache for
the current credentials and cache version, and fails without changing the
outputs if any required entry is missing, invalid or future-dated. It cannot be
combined with `--refresh`, or used when caching is disabled. Cached data may be
stale, so use it for local development and refresh online before publishing.
After a cache schema upgrade, generate online once to populate the new entries.

## Automatic updates

The included `Update open source contributions` workflow runs each Monday at
03:17 UTC and on manual dispatch from your repository's **Actions** tab. It
installs dependencies and Chromium, runs the checks, generates the README and
public Pages data snapshot, and commits only README changes. The snapshot is
passed to the Pages workflow as a short-lived Actions artefact, not committed
to Git. The built-in `GITHUB_TOKEN` is used by default. If your repository's
installation-scoped token cannot return the full public search results or you
encounter rate limits, add a repository Actions secret named
`CONTRIBUTIONS_TOKEN` with a minimally privileged token that can read the public
GitHub REST and GraphQL APIs. Use a fine-grained personal access token with
public read access where supported, including Discussions read access when
`trackActivity` is enabled; no write permission is needed on that token. The separate built-in
workflow token handles the generated output commit. Confirm the generated results against
GitHub's search before relying on automatic updates.

The repository must allow GitHub Actions and allow the workflow's
`contents: write` permission. Branch protection or organisation policies may
prevent direct pushes; if so, review the workflow or use manual updates. The
workflow will report a failure rather than force-push. Refreshes are restricted
to `main`, run sequentially and queue pending requests rather than cancel them.
Each queued refresh checks out the latest `main` before generating to avoid
starting from an outdated workflow event commit. If a normal push races with
a refresh, Git rejects the non-fast-forward update.

Separate CI runs on pushes and pull requests with read-only permissions,
cancelling outdated runs for the same ref. Dependabot
checks npm dependencies and GitHub Actions weekly.

## GitHub Pages

The `Deploy GitHub Pages` workflow builds a static React site using Vite,
TanStack Table and Tailwind CSS. It consumes the validated
`contributions-data.json` snapshot produced by the same generator as the README.
Only the built `dist/` directory is deployed. No Jekyll, Ruby, server, runtime
GitHub token or browser-side GitHub API requests are needed.

The site labels the list as external contributions and explains that
only public repositories owned by others are included. The generated README
summary also identifies the repositories as external. The README heading is
outside the generation markers; to use the same heading as the site, change it
manually to `## External Contributions`.

### Other activity

Merged PRs remain the default view and the sole input to the main README table,
PR totals, ranking and priority tiers. With `trackActivity: true`, generation
also collects issues opened and discussions started by the configured user, in
public external repositories. Both open and closed items are counted. Comments,
replies, reviews, and unmerged PRs are not counted. The activity collection honours
owner and repository exclusions but not the minimum stars or merged PR thresholds,
so repositories with no merged PRs can appear here. Only public repository details and contribution item numbers are published. The README shows separate, collapsed **Issues** and
**Discussions** tables with plain headings and the same totals format as
**Pull Requests**. Each uses a "View repositories" collapsed summary, with the
external repository count, contribution total and linked per-repository counts
inside the details.
The same `showStars`, `showLanguage` and `languageOverrides` settings apply to all
three contribution tables, including repositories with no qualifying PRs, without
additional GitHub API requests. Pull Requests has its own heading, and all
collapsed tables have space below their summary. Empty activity categories are
omitted. Each count links directly to the
repository's GitHub issues or discussions search filtered by author, rather
than listing individual items.

Pages offers three separate tabs: **Pull requests** (default), **Issues**, and
**Discussions**. Each shows only repositories with contributions of that type,
with its own total and sortable count column. The activity tabs rank by their
own count, then repository name; the original PR ranking is unchanged. Search,
language filters and compatible sorts remain shared. Repository metadata is collected independently of PR eligibility: stars,
primary language, descriptions, topics, licence, website, forks, archived status
and last push date are retained for activity-only repositories as well. The same
public repository cache, validation and language overrides apply to every tab.
Metadata is stored only once for repositories shared with the PR snapshot.
Older snapshots without activity metadata still render; regenerate to populate
the missing details. The selected tab is shared via
`?view=issues` or `?view=discussions`; the default PR tab removes the parameter.
Legacy `?view=activity` opens Issues, and old `types` selections resolve to the
first selected tab in PR, Issues, Discussions order (or PRs if none). This is
public data, not a private view. Older snapshots without activity show only the
PR table.

Issues use GitHub REST search and discussions use authenticated GraphQL search.
Use `GH_TOKEN` (or `GITHUB_TOKEN`) with read access to public Discussions. If the
workflow's installation token cannot access external Discussions, configure
`CONTRIBUTIONS_TOKEN` with an appropriate read-only token (GitHub documents the
`public_repo` scope for classic tokens). Incomplete results, GraphQL errors or
searches exceeding the 1,000-result limit abort generation before writing, rather
than publishing misleading zero or partial counts. Activity searches use separate
cache entries and support `--refresh` and `--offline`. Disable `trackActivity` if
you want PR-only generation without an authenticated Discussions search. Preview
mode includes the same activity tables as write mode, without changing either file.

### Interactive contribution table

The site indexes repository names, public descriptions, GitHub topics, primary
languages and licences with ZBSearch. Prefix matching and relevance ranking are
used first. When no matches are found, four- or five-character queries allow one
edit and longer queries allow two. Shorter queries do not use fuzzy matching.
The search placeholder gives an example (`e.g. authentication`). Descriptions
are already returned by repository metadata requests and are copied into the
validated public snapshot without extra API requests. Licence, project website,
fork count, last push date and archived status are also included when available.
Only absolute HTTP(S) websites are linked. Missing fields are omitted, and the
last push date refers to the repository, not the contributor. Descriptions stay out of
the default README display. On Pages, click the down chevron after a repository
name to read its full description and metadata inline beneath the row. Click again
to collapse it. The chevron points up while the details are expanded. Multiple
rows can be expanded independently without shifting the table columns, and
their state stays with each repository when sorting or filtering. The chevron
works with touch and keyboard navigation.
All site links open in a new tab, and repository links also provide a native
hover preview. GitHub topics are displayed as compact
chips. Repositories without descriptions, topics or displayable metadata have
no chevron. Older snapshots remain valid, and the repository cache is versioned
so that the next generation fetches the additional metadata without invalidating
search cache entries.

The language dropdown supports multiple selections (any selected language
matches) and case-insensitive search within the list. Each language displays
the number of repositories in the active contribution tab before any search
or language selection is applied. Select all, Deselect all
and Invert are grouped beneath the search field and affect only visible
languages, leaving hidden selections unchanged. Its search resets when closed;
the repository search and URL-backed language selections are independent.
Deselecting the last language restores all repositories, including those
without a primary language. Filter chips can also be removed individually.
The site includes a visible-result count and sorting by repository name, merged
PR count, star count at the last generation or primary language. Click a column header to
cycle through ascending, descending and unsorted, with a Lucide indicator
showing the active direction. Only one column is sorted at a time. Clearing
the sort restores the generator ranking when there is no search query and
relevance when searching. Live star badges may show newer counts than the sort
order. Sorting and filtering are local browser operations. Search, languages and
sorting are shared via the URL using [nuqs](https://nuqs.dev/), for example
`?q=pdf&languages=Go,TypeScript&sort=stars&order=desc`. Empty controls remove
their parameters. Search typing replaces the current history entry, while filter
and sort changes create history entries for Back and Forward navigation. Unknown
languages and invalid or incomplete sort pairs are ignored. Language labels have
a coloured dot
from the same palette used by README badges. The site always displays stars and
primary languages, independent of the optional README columns. JavaScript is
required for the interactive site.

The icon-only theme dropdown offers System, Light and Dark with Lucide icons.
The selected preference is saved locally in the browser when storage is
available. System follows changes to the device preference. Controls use local
shadcn/ui-style components built on Radix and Tailwind, with accessible keyboard
navigation. The browser tab uses a vector contribution-graph favicon. The layout
stacks controls on narrow screens and the table scrolls
within a keyboard-accessible container when needed.

### Local preview

Generate the snapshot once, or reuse your existing local file. It is ignored by
Git. Generation updates the README as well and reuses the local cache.

```sh
pnpm contributions generate --write
pnpm pages:dev
```

Open the local URL printed by Vite for the development preview with hot reload.
React component edits use Fast Refresh, while regenerating the imported snapshot
reloads the page with the new data. Search, language and sort settings remain in
the URL. The production preview does not watch files.
To check the actual production build, run:

```sh
pnpm pages:build
pnpm pages:preview
```

The Vite build uses relative asset paths for GitHub project sites. Building and
previewing an existing snapshot requires no GitHub API calls. Live Shields.io
badges still require internet access to display their images. On a fresh clone
without cached data, you can preview with synthetic data instead:

```sh
cp tests/fixtures/contributions-data.json contributions-data.json
pnpm pages:dev
```

CI uses this fixture to verify the build without GitHub API requests. Never
commit the generated `contributions-data.json` or `dist/`. If upgrading from a
version that tracked the snapshot, run `git rm --cached -- contributions-data.json`
once to untrack it while preserving the local file.

To enable deployment, open the repository's [Pages settings](https://github.com/nktnet1/nktnet1/settings/pages)
and choose **GitHub Actions** as the build and deployment source. Run the Pages
workflow manually once if needed. The default project site URL for this repository
is `https://nktnet1.github.io/nktnet1/`, independent of the profile README at
`https://github.com/nktnet1`.

The site redeploys when the README, contribution configuration, Pages workflow,
dependencies or site source change on `main`, and on manual dispatch from `main`.
The Pages workflow generates fresh data on ordinary deployments. The scheduled
contribution-update workflow also calls the same deployment workflow after a
successful refresh, even when the README is unchanged, because repository
metadata and star counts can change independently. The Pages workflow reuses the
uploaded snapshot when its commit matches the checked-out `main`, otherwise it
generates fresh data. This explicit workflow call covers automated README commits
made with `GITHUB_TOKEN`, which do not trigger a separate push workflow.
Deployment uses the built-in token by default. If it cannot read external
Discussions, set `CONTRIBUTIONS_TOKEN` or disable `trackActivity`. No `gh-pages`
branch is required. Deployments are serialised separately from
refreshes, with the newest pending deployment replacing any older pending
deployment. Each build checks out the latest `main`, so queued deployments use
current profile content.

## Development

```sh
pnpm format      # Biome formatting and safe fixes
pnpm check       # Biome, treating warnings as errors
pnpm typecheck   # TypeScript strict type checking
pnpm test        # Vitest Node and Chromium projects with V8 coverage
pnpm test:watch  # Watch mode
pnpm verify      # All checks
```

The pre-commit hook runs Biome and (when TypeScript or TSX files are staged)
TypeScript checks. After successful checks, every commit with the installed
hook runs `pnpm contributions generate --write`, regardless of which files are
staged. This regenerates the README and local Pages snapshot using the local
cache when possible, fetching from GitHub when entries are missing or expired
(six hours by default). Generation or staging failures stop the commit. After
successful generation, the hook stages `README.md` so the updated content is
included in the current commit. The local Pages snapshot is not staged. The
scheduled workflow maintains the public profile with fresh data automatically.

Hooks are local to each Git clone. If the commit output does not show Lefthook,
run `pnpm exec lefthook install` from the repository root. Check
`git config --show-origin --get core.hooksPath` for a custom hooks directory and
make sure `LEFTHOOK=0` is not set and the commit is not made with `--no-verify`.
To include generated files reliably, stage your intended changes and use a normal
`git commit -m "..."` rather than passing individual paths to `git commit`.
The hook does not amend a commit that has already completed.
Node tests use mocked HTTP responses and temporary directories. Browser tests
use Vitest Browser Mode with Playwright Chromium and fixture data. Install the
browser with `pnpm exec playwright install chromium` before running the suite.
No tests require tokens or live GitHub API access.

## Scope and failure behaviour

- Uses GitHub's [search issues and pull requests endpoint](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests)
  with `is:pr is:merged is:public author:<username> -user:<username>`.
- Includes only repositories returned by that search and verified to be public.
  Contributions via direct commits, reviews, issues, unmerged PRs and private
  repositories are intentionally not included. Your forks and personal
  repositories are excluded by owner; exclude your organisations explicitly.
- On a cache miss, fetches all search pages and metadata, using 100 results per
  search page and one metadata request per distinct, non-excluded repository name.
  Requests are deliberately sequential, following [GitHub's REST API best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#avoid-concurrent-requests)
  to reduce secondary rate-limit risk. Local configuration and README reads run
  concurrently. Each HTTP request has a 30-second timeout. Transient network and
  server failures and rate limits are retried up to twice. Retry waits use
  exponential backoff, honour `Retry-After` and the primary rate-limit reset,
  and are reported in the progress log. Secondary rate limits without a retry
  header wait at least one minute. A requested wait longer than two minutes, an
  unknown primary quota reset or a non-transient error stops generation.
- GitHub Search has a 1,000-result limit;
  if exceeded, the generator fails rather than silently truncating the list.
  Date-partitioned searches could be added if you reach that limit.
- Rejects invalid configuration, missing or duplicated markers, malformed API
  data, incomplete search results, and HTTP errors. On these failures it leaves
  the previous README untouched. An empty result produces a short empty-state
  preview but cannot overwrite the README unless `--allow-empty` is supplied.
  This also protects against filters accidentally excluding all repositories.
- A dry run is the default and writes are explicit. Biome formats the entire
  generated Markdown document before it is written, preserving the existing
  marker line-ending style (LF or CRLF). Formatting can adjust whitespace outside
  the marked section. If formatting fails, the previous README remains unchanged.
  Updates use a temporary file and rename, check for concurrent modifications and
  skip unchanged output.
- The generator does not send your README or config to GitHub; it only sends
  the search and repository requests required to retrieve public contribution
  information. It does not use a third-party service or GitHub API SDK.

## Licence

The generator is available under the [MIT licence](../LICENSE).
