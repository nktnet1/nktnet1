import { stripVTControlCharacters } from "node:util";
import { expandEmojiShortcodes } from "./emoji.ts";
import type { GitHubClient } from "./github.ts";
import { languageStyle } from "./languages.ts";
import { activityRows, activityUrl } from "./repository-view.ts";
import type { Activity, Config, PullRequest, Repository } from "./schemas.ts";

export interface Contribution {
  repository: Repository;
  numbers: number[];
}

type ActivityEntry = Omit<Activity[number], "metadata">;
export type CollectedActivity = (ActivityEntry & { repository: Repository })[];

type Group = ActivityEntry & { numbers: number[] };
type CanonicalGroup = Group & { repository: Repository };
type SearchKind =
  "merged pull requests" | "authored issues" | "authored discussions";

const counts = (group: Group) => ({
  mergedPRs: group.numbers.length,
  issues: group.issues.length,
  discussions: group.discussions.length,
});
const mergeNumbers = (existing: number[], incoming: number[]) =>
  [...new Set([...existing, ...incoming])].sort((a, b) => b - a);

const weightedScore = ({ repository, numbers }: Contribution) =>
  Math.log10(repository.stargazers_count + 1) +
  2 * Math.log10(numbers.length + 1);

type Decision =
  | { included: true; reason: "meets thresholds" | "star exception" }
  | { included: false; reason: string };

type Priority = 0 | 1 | 2 | 3;

const createPriorityLookup = (config: Config) => {
  const secondary = new Set(
    config.secondaryRepositories.map((name) => name.toLowerCase()),
  );
  const documentation = new Set(
    config.documentationRepositories.map((name) => name.toLowerCase()),
  );
  const deprioritized = new Set(
    config.deprioritizedRepositories.map((name) => name.toLowerCase()),
  );
  // Lower priority wins when a repository appears in multiple lists.
  return (name: string): Priority => {
    const key = name.toLowerCase();
    return deprioritized.has(key)
      ? 3
      : documentation.has(key)
        ? 2
        : secondary.has(key)
          ? 1
          : 0;
  };
};

type RequestProgress = { current: number; total: number; name: string };

export type RepositoryProgress =
  | (ReturnType<typeof counts> & {
      kind: "skipped";
      name: string;
      reason: string;
    })
  | (RequestProgress & { kind: "started" })
  | (RequestProgress & { kind: "failed"; elapsedMs: number })
  | (RequestProgress &
      ReturnType<typeof counts> & {
        kind: "completed";
        elapsedMs: number;
        canonicalName: string;
        stars: number;
        language: string | null;
        score: number;
        reason: string | undefined;
        decision: Decision;
        priority: Priority;
      });

export const collect = async (
  config: Config,
  client: GitHubClient,
  onRepository?: (progress: RepositoryProgress) => void,
  onSearch?: (kind: SearchKind) => void,
): Promise<{
  items: Contribution[];
  activity: CollectedActivity | undefined;
}> => {
  const owner = config.username.toLowerCase();
  const owners = new Set(
    config.excludeOwners.map((name) => name.toLowerCase()),
  );
  const excluded = new Set(
    config.excludeRepositories.map((name) => name.toLowerCase()),
  );
  const included = new Set(
    config.includeRepositories.map((name) => name.toLowerCase()),
  );
  const priorityFor = createPriorityLookup(config);
  const exclusionReason = (name: string) => {
    const key = name.toLowerCase();
    const repositoryOwner = key.split("/")[0];
    if (repositoryOwner === owner) {
      return "own repository";
    }
    if (owners.has(repositoryOwner)) {
      return "excluded owner";
    }
    if (excluded.has(key)) {
      return "excluded repository";
    }
    return undefined;
  };
  const thresholdDecision = (item: Contribution): Decision => {
    if (item.numbers.length < config.minimumMergedPRs) {
      return {
        included: false,
        reason: `below ${config.minimumMergedPRs} merged PR minimum`,
      };
    }
    if (item.repository.stargazers_count >= config.minimumStars) {
      return { included: true, reason: "meets thresholds" };
    }
    if (included.has(item.repository.full_name.toLowerCase())) {
      return { included: true, reason: "star exception" };
    }
    return {
      included: false,
      reason: `below ${config.minimumStars} star minimum`,
    };
  };
  const groups = new Map<string, Group>();
  const add = (
    items: PullRequest[],
    kind: "numbers" | "issues" | "discussions",
  ) => {
    for (const { repository_url: name, number } of items) {
      const key = name.toLowerCase();
      const group = groups.get(key) ?? {
        name,
        numbers: [],
        issues: [],
        discussions: [],
      };
      group[kind].push(number);
      groups.set(key, group);
    }
  };
  onSearch?.("merged pull requests");
  add(await client.search(config.username), "numbers");
  if (config.trackActivity) {
    onSearch?.("authored issues");
    add(await client.searchIssues(config.username), "issues");
    onSearch?.("authored discussions");
    add(await client.searchDiscussions(config.username), "discussions");
  }
  const canonical = new Map<string, CanonicalGroup>();
  const candidates = [...groups.values()].filter((group) => {
    const reason = exclusionReason(group.name);
    if (reason === undefined) {
      return true;
    }
    onRepository?.({
      kind: "skipped",
      name: group.name,
      ...counts(group),
      reason,
    });
    return false;
  });
  for (const [index, group] of candidates.entries()) {
    const progress = {
      current: index + 1,
      total: candidates.length,
      name: group.name,
    };
    onRepository?.({ kind: "started", ...progress });
    const started = performance.now();
    const repository = await client
      .repository(group.name)
      .catch((error: unknown) => {
        onRepository?.({
          kind: "failed",
          ...progress,
          elapsedMs: performance.now() - started,
        });
        throw error;
      });
    const elapsedMs = performance.now() - started;
    const key = repository.full_name.toLowerCase();
    const reason =
      repository.private || repository.visibility !== "public"
        ? "not public"
        : exclusionReason(repository.full_name);
    const existing = canonical.get(key);
    const item = {
      name: repository.full_name,
      repository: existing?.repository ?? repository,
      numbers: mergeNumbers(existing?.numbers ?? [], group.numbers),
      issues: mergeNumbers(existing?.issues ?? [], group.issues),
      discussions: mergeNumbers(existing?.discussions ?? [], group.discussions),
    };
    if (reason === undefined) {
      canonical.set(key, item);
    }
    onRepository?.({
      kind: "completed",
      ...progress,
      elapsedMs,
      canonicalName: repository.full_name,
      stars: item.repository.stargazers_count,
      language: languageFor(config, item.repository),
      ...counts(item),
      score: weightedScore(item),
      reason,
      decision: thresholdDecision(item),
      priority: priorityFor(key),
    });
  }
  // Renamed repositories can share contributions, so evaluate thresholds on the final groups.
  const collected = [...canonical.values()];
  const items = collected
    .filter((item) => thresholdDecision(item).included)
    .map(({ repository, numbers }) => ({ repository, numbers }))
    .sort((a, b) => {
      const priority =
        priorityFor(a.repository.full_name) -
        priorityFor(b.repository.full_name);
      if (priority !== 0) {
        return priority;
      }
      const alphabetical = a.repository.full_name.localeCompare(
        b.repository.full_name,
        "en",
        { sensitivity: "base" },
      );
      switch (config.sortBy) {
        case "weighted":
          return weightedScore(b) - weightedScore(a) || alphabetical;
        case "stars":
          return (
            b.repository.stargazers_count - a.repository.stargazers_count ||
            alphabetical
          );
        case "contributions":
          return b.numbers.length - a.numbers.length || alphabetical;
        default:
          return alphabetical;
      }
    });
  const activity = config.trackActivity
    ? collected
        .filter(
          ({ issues, discussions }) => issues.length + discussions.length > 0,
        )
        .map(({ name, repository, issues, discussions }) => ({
          name,
          repository,
          issues,
          discussions,
        }))
        .sort(
          (a, b) =>
            b.issues.length +
              b.discussions.length -
              a.issues.length -
              a.discussions.length || a.name.localeCompare(b.name),
        )
    : undefined;
  return { items, activity };
};

// Encode punctuation as entities so API-supplied descriptions cannot introduce
// Markdown links, HTML, README markers, headings or additional lines.
const plain = (text: string) =>
  stripVTControlCharacters(text)
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /[&<>`*_[\]{}!#|~\\]/g,
      (character) => `&#${character.charCodeAt(0)};`,
    );
const formatCount = new Intl.NumberFormat("en-US");

const renderSummary = (repositories: number, total: number, singular: string) =>
  `**${formatCount.format(repositories)} external ${repositories === 1 ? "repository" : "repositories"}** &middot; **${formatCount.format(total)} ${singular}${total === 1 ? "" : "s"}**`;

export const languageFor = (config: Config, repository: Repository) =>
  Object.entries(config.languageOverrides).find(
    ([name]) => name.toLowerCase() === repository.full_name.toLowerCase(),
  )?.[1] ?? repository.language;

const renderDetails = (summary: string, content: string) =>
  [
    "<details>",
    `<summary>${summary}</summary>`,
    "",
    "<br>",
    "",
    content,
    "",
    "</details>",
  ].join("\n");

const row = (cells: string[]) => `| ${cells.join(" | ")} |`;

// All contribution tables use the same repository badges and display settings.
const badgeColumns = (config: Config) => {
  const columns: {
    heading: string;
    alignment: string;
    cell: (repository: Repository) => string;
  }[] = [];
  if (config.showStars) {
    columns.push({
      heading: "Stars",
      alignment: "---:",
      cell: (repository) =>
        `[![Stars for ${plain(repository.full_name)}](https://img.shields.io/github/stars/${repository.full_name}?style=flat-square&label=%E2%98%85&color=57606a)](https://github.com/${repository.full_name})`,
    });
  }
  if (config.showLanguage) {
    columns.push({
      heading: "Language",
      alignment: ":---",
      cell: (repository) => {
        const language = languageFor(config, repository);
        return language === null
          ? ""
          : `![${plain(language)}](https://img.shields.io/static/v1?${new URLSearchParams({ label: "", message: language, color: languageStyle(language).badge, style: "flat-square" })})`;
      },
    });
  }
  return columns;
};

const renderActivity = (
  activity: CollectedActivity,
  username: string,
  badges: ReturnType<typeof badgeColumns>,
): string[] =>
  (["issues", "discussions"] as const).flatMap((kind) => {
    const rows = activityRows(activity, kind);
    if (rows.length === 0) {
      return [];
    }
    const total = rows.reduce((sum, repo) => sum + repo[kind].length, 0);
    const label = kind === "issues" ? "Issues" : "Discussions";
    return [
      `### ${label}`,
      renderDetails(
        "View repositories",
        [
          renderSummary(
            rows.length,
            total,
            kind === "issues" ? "issue" : "discussion",
          ),
          "",
          row(["Repository", label, ...badges.map((badge) => badge.heading)]),
          row([":---", "---:", ...badges.map((badge) => badge.alignment)]),
          ...rows.map((repo) =>
            row([
              `[${plain(repo.name)}](https://github.com/${repo.name})`,
              `[${formatCount.format(repo[kind].length)}](${activityUrl(repo.name, username, kind)})`,
              ...badges.map((badge) => badge.cell(repo.repository)),
            ]),
          ),
        ].join("\n"),
      ),
    ];
  });

export const render = (
  config: Config,
  items: Contribution[],
  activity: CollectedActivity = [],
): string => {
  const badges = badgeColumns(config);
  const activitySections = renderActivity(activity, config.username, badges);
  const pagesLink =
    config.pagesUrl === undefined
      ? []
      : [`Interactive view: <${config.pagesUrl}>`];
  if (items.length === 0) {
    return [
      ...pagesLink,
      "### Pull Requests",
      "*No matching public merged pull requests.*",
      ...activitySections,
    ].join("\n\n");
  }
  const headings = [
    "Repository",
    "Pull Requests",
    ...badges.map((badge) => badge.heading),
  ];
  const alignment = [":---", "---:", ...badges.map((badge) => badge.alignment)];
  if (config.showDescriptions) {
    headings.push("Description");
    alignment.push(":---");
  }
  if (config.maxPRLinks > 0) {
    headings.push("PR links");
    alignment.push(":---");
  }
  const priorityFor = createPriorityLookup(config);
  const rowsByPriority: [string[], string[], string[], string[]] = [
    [],
    [],
    [],
    [],
  ];
  for (const { repository, numbers } of items) {
    const url = `https://github.com/${repository.full_name}`;
    const query = new URLSearchParams({
      q: `is:pr is:merged author:${config.username}`,
    });
    const cells = [
      `[${plain(repository.full_name)}](${url})`,
      `[${formatCount.format(numbers.length)}](${url}/pulls?${query})`,
    ];
    cells.push(...badges.map((badge) => badge.cell(repository)));
    if (config.showDescriptions) {
      cells.push(plain(expandEmojiShortcodes(repository.description ?? "")));
    }
    if (config.maxPRLinks > 0) {
      cells.push(
        numbers
          .slice(0, config.maxPRLinks)
          .map((number) => `[#${number}](${url}/pull/${number})`)
          .join(", "),
      );
    }
    rowsByPriority[priorityFor(repository.full_name)].push(row(cells));
  }
  const table = (rows: string[]) =>
    [row(headings), row(alignment), ...rows].join("\n");
  const totalPRs = items.reduce(
    (total, item) => total + item.numbers.length,
    0,
  );
  const summary = renderSummary(items.length, totalPRs, "merged PR");
  const sections = [...pagesLink, "### Pull Requests", summary];
  const [visibleRows, secondaryRows, documentationRows, deprioritizedRows] =
    rowsByPriority;
  if (visibleRows.length > 0) {
    sections.push(table(visibleRows));
  }
  const collapsedRows = [
    ...secondaryRows,
    ...documentationRows,
    ...deprioritizedRows,
  ];
  if (collapsedRows.length > 0) {
    sections.push(renderDetails("More contributions", table(collapsedRows)));
  }
  return [...sections, ...activitySections].join("\n\n");
};
