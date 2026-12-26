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

   ## Open Source Contributions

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
   pnpm verify
   ```

   The ZIP contains exact direct dependency versions but no generated lockfile.
   Commit the `pnpm-lock.yaml` created by the initial install to lock the
   transitive dependencies too. The workflows use a frozen install if the lockfile
   is present. Run `pnpm update --latest` when you deliberately want to upgrade
   dependencies, keep Vitest and its coverage provider aligned, and rerun the checks.
4. Review `contributions.json` and optionally provide a GitHub token. To avoid
   putting a token into shell history, you can use GitHub CLI (`gh auth login`)
   and `GH_TOKEN="$(gh auth token)" pnpm contributions generate`. Alternatively,
   set `GH_TOKEN` in a local `.env` file (ignored by Git) or export it from your
   shell. Do not commit tokens. `GITHUB_TOKEN` is the fallback variable. Public
   searches work without authentication, but GitHub imposes much lower limits.
5. Validate and preview, then write when you are happy with the output:

   ```sh
   pnpm contributions validate
   pnpm contributions generate
   pnpm contributions generate --write
   git diff -- README.md
   ```

   Progress is written to stderr as search pages and repository metadata are
   fetched, with elapsed times for live search pages and repository requests.
   Each repository has a heading with its status and an indented line of metrics:
   stars, merged PR count, weighted score and primary language. Reasons are shown for
   exclusions and star exceptions only, with a separate low-priority marker.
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

   Commit and push the files to your profile repository.

## Configuration

Edit `contributions.json`. All settings except `username` are optional and use the
defaults shown below. The names in the lists are examples. The checked-in
`contributions.json` contains the actual profile filters.

```json
{
  "username": "nktnet1",
  "excludeRepositories": ["example-org/example-repo"],
  "excludeOwners": ["example-owner"],
  "minimumStars": 0,
  "includeRepositories": ["example-org/docs"],
  "deprioritizedRepositories": ["example-org/curated-list"],
  "minimumMergedPRs": 1,
  "sortBy": "weighted",
  "showDescriptions": false,
  "showStars": true,
  "showLanguage": false,
  "cacheTtlSeconds": 3600,
  "languageOverrides": { "example-org/docs": "Markdown" },
  "maxPRLinks": 0
}
```

| Key                         | Meaning                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `username`                  | GitHub login whose merged PRs are searched; repositories it owns are always excluded.                                                 |
| `excludeRepositories`       | Exact `owner/repo` names to exclude, case-insensitive.                                                                                |
| `excludeOwners`             | Exact user or organisation names to exclude, case-insensitive. Use this for your own organisations or projects you do not want shown. |
| `minimumStars`              | Non-negative integer. Only repositories with at least this many stars are shown (default `0`).                                        |
| `includeRepositories`       | Case-insensitive exact `owner/repo` names exempt from the star threshold only, such as official companion repositories.               |
| `deprioritizedRepositories` | Case-insensitive exact `owner/repo` names to place below all other matching repositories, regardless of sorting mode.                 |
| `minimumMergedPRs`          | Positive integer; repositories below this count are omitted.                                                                          |
| `sortBy`                    | `weighted` (default), `stars`, `contributions`, or `name`. Numeric sorts are descending, with alphabetical tie-breaks.                |
| `showDescriptions`          | Include an optional description column (default `false`).                                                                             |
| `showStars`                 | Include live Shields.io star badges (default `true`).                                                                                 |
| `showLanguage`              | Include Shields.io primary-language name badges (default `false`, enabled in the profile configuration).                              |
| `cacheTtlSeconds`           | Cache lifetime in seconds (default `3600`). Set to `0` to disable reads and writes.                                                   |
| `languageOverrides`         | Map of canonical `owner/repo` names to explicit display labels, matched case-insensitively (default `{}`).                            |
| `maxPRLinks`                | Integer from 0 to 100, default `0`. Positive values add a column of individual PR links, highest numbers first.                       |

The profile configuration uses a 100-star minimum, with exceptions for
`Dokploy/website`, `gotenberg/gotenberg.dev`, `xabd/PrivacyScanner` and
`arduoi/extensions`, and `gianklug/wearewaylandnow`. Explicit repository and owner exclusions are permanent until
removed from the config. Low-star repositories need no explicit exclusion unless
they should stay hidden even after reaching the threshold. Star exceptions cannot
override ownership, visibility, explicit exclusions or `minimumMergedPRs`.
Use canonical repository names (after any GitHub rename) for star exceptions.
Curated lists and resource indexes are retained but placed at the bottom via
`deprioritizedRepositories`, including listings of your own projects. This
setting affects ordering only and does not bypass any filters. The generator
does not attempt to infer the type of contribution or ownership of projects
mentioned within PRs. Small test and bug-report repositories are left to the
star threshold rather than listed individually.

The profile shows a total repository and merged PR count, followed by a compact
Markdown table with repository links, linked merged PR counts and dynamic star
badges and primary-language badges (when enabled). All matching repositories appear in one table, with no collapsed rows.
The default `weighted` ordering balances repository popularity with contribution
frequency using `log10(stars + 1) + 2 * log10(mergedPRs + 1)`. The logarithms
reduce the influence of outliers, and merged PRs receive twice the weight of
stars in log space. This is a ranking heuristic, not a measure of contribution
quality. The score is shown in the CLI log, not the profile. Use `stars`,
`contributions` or `name` for alternative orderings. Deprioritized repositories
form a separate final tier,
ordered by the selected sorting method within that tier. Remove `previewLimit` from any older custom config.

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
and `offa/android-foss`, whose main content is Markdown. Overrides are display
labels, not GitHub-detected languages. The language field comes from metadata
already fetched by the CLI, so this adds no API requests during generation.
Language badges use a local palette based on [GitHub Linguist](https://github.com/github-linguist/linguist/blob/main/lib/linguist/languages.yml)
for common languages, with corresponding ANSI colours in terminal progress.
Unrecognised languages use neutral grey. No extra network requests are needed.
Language names refresh on generation, while star badges update independently. The language badge describes the repository, not necessarily the
language of the contributed PRs.

```markdown
**1 repository** &middot; **2 merged PRs**

| Repository                                        |                                                                         Merged PRs |                                                                                                                                                            Stars |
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

Successful, complete PR searches and public repository metadata are cached in
`.cache/github-contributions/` next to the configuration file. Entries expire
individually after `cacheTtlSeconds` (one hour by default). Repeated previews,
README generation and pre-commit hooks reuse fresh entries, so adjusting filters,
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
Set `cacheTtlSeconds` to `0` to disable caching entirely, or delete the local
cache directory to discard saved entries. The scheduled workflow uses
`--refresh` to request current data.

## Automatic updates

The included `Update open source contributions` workflow runs each Monday at
03:17 UTC and on manual dispatch from your repository's **Actions** tab. It
installs dependencies, runs the checks, generates the README and commits it only
if it changed. The built-in `GITHUB_TOKEN` is used by default. If your repository's
installation-scoped token cannot return the full public search results or you
encounter rate limits, add a repository Actions secret named
`CONTRIBUTIONS_TOKEN` with a minimally privileged token that can read the public
GitHub REST API. Prefer a fine-grained personal access token with only public
read access; no write permission is needed on that token. The separate built-in
workflow token handles the README commit. Confirm the generated results against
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

The `Deploy GitHub Pages` workflow also publishes the generated profile README
as a standalone website using GitHub Pages and the Primer Jekyll theme. It builds
from a temporary source directory containing only the README, site configuration
and small browser assets, not the repository contents. It does not regenerate or
commit the README. The Pages site adds a search field for repository names and
primary languages, a visible-result count and sorting by repository, merged PR
count or primary language. The default order preserves the generated ranking.
Sorting and filtering are local browser operations. Star badges stay dynamic and
are not sortable without requesting extra data. Without JavaScript the full
original table remains visible. The Pages stylesheet adapts to the system light
or dark colour scheme by default. A Theme selector offers System, Light and
Dark. An explicit choice is saved locally in the browser and restored before
the page stylesheet loads. System follows changes to the device preference.
If browser storage is blocked, the selector still works for the current page.
The stylesheet stacks full-width search and sort controls on narrow screens. The
table wraps repository names and scrolls within its own area if necessary,
without requiring horizontal page scrolling. Keyboard users can focus the
table when JavaScript is enabled. The theme loads in the page head.

To enable deployment, open the repository's [Pages settings](https://github.com/nktnet1/nktnet1/settings/pages)
and choose **GitHub Actions** as the build and deployment source. Run the Pages
workflow manually once if needed. The default project site URL for this repository
is `https://nktnet1.github.io/nktnet1/`, independent of the profile README at
`https://github.com/nktnet1`.

The site redeploys when the README, Pages workflow or browser assets change on
`main`, and on manual dispatch from `main`. A contribution-update workflow calls
the same deployment workflow only after it successfully commits and pushes a
changed README. Unchanged refreshes skip deployment. This explicit workflow call
covers automated README commits made with `GITHUB_TOKEN`, which do not trigger
a separate push workflow. Deployment uses the built-in token and does not
require another secret or a `gh-pages` branch. Deployments are serialised
separately from refreshes, with the newest pending deployment replacing any
older pending deployment. Each build checks out the latest `main`, so queued
deployments use current profile content.

## Development

```sh
pnpm format      # Biome formatting and safe fixes
pnpm check       # Biome, treating warnings as errors
pnpm typecheck   # TypeScript strict type checking
pnpm test        # Vitest with V8 coverage
pnpm test:watch  # Watch mode
pnpm verify      # All checks
```

The pre-commit hook regenerates and formats `README.md`, streams progress,
runs Biome and (when TypeScript files are staged) TypeScript checks, then stages
`README.md` automatically, even if it was not originally staged. The steps run
in order and a failure stops the commit before the automatic staging step.
The hook reuses fresh cached data when available and requires GitHub API access
when entries are absent or expired. Keep the README free of unrelated unstaged edits because the hook stages the whole file.
Tests use mocked HTTP responses and temporary directories and do not require
tokens or live GitHub access.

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
