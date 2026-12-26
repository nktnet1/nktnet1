import { stripVTControlCharacters } from "node:util";
import type { GitHubClient } from "./github.ts";
import type { Config, Repository } from "./schemas.ts";

export interface Contribution {
  repository: Repository;
  numbers: number[];
}

const weightedScore = ({ repository, numbers }: Contribution) =>
  Math.log10(repository.stargazers_count + 1) +
  2 * Math.log10(numbers.length + 1);

export const collect = async (
  config: Config,
  client: GitHubClient,
  onRepository?: (
    current: number,
    total: number,
    name: string,
    elapsedMs?: number,
  ) => void,
): Promise<Contribution[]> => {
  const owners = new Set(
    [config.username, ...config.excludeOwners].map((owner) =>
      owner.toLowerCase(),
    ),
  );
  const excluded = new Set(
    config.excludeRepositories.map((name) => name.toLowerCase()),
  );
  const included = new Set(
    config.includeRepositories.map((name) => name.toLowerCase()),
  );
  const deprioritized = new Set(
    config.deprioritizedRepositories.map((name) => name.toLowerCase()),
  );
  const allowed = (name: string) =>
    !owners.has(name.toLowerCase().split("/")[0]) &&
    !excluded.has(name.toLowerCase());
  const groups = new Map<string, { name: string; numbers: number[] }>();
  for (const pr of await client.search(config.username)) {
    const name = pr.repository_url;
    if (!allowed(name)) {
      continue;
    }
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { name, numbers: [] };
    group.numbers.push(pr.number);
    groups.set(key, group);
  }
  const canonical = new Map<string, Contribution>();
  const candidates = [...groups.values()];
  for (const [index, group] of candidates.entries()) {
    onRepository?.(index + 1, candidates.length, group.name);
    const started = performance.now();
    const repository = await client.repository(group.name).finally(() => {
      onRepository?.(
        index + 1,
        candidates.length,
        group.name,
        performance.now() - started,
      );
    });
    if (
      repository.private ||
      repository.visibility !== "public" ||
      !allowed(repository.full_name)
    ) {
      continue;
    }
    const key = repository.full_name.toLowerCase();
    const numbers = [
      ...new Set([...(canonical.get(key)?.numbers ?? []), ...group.numbers]),
    ].sort((a, b) => b - a);
    canonical.set(key, { repository, numbers });
  }
  return [...canonical.values()]
    .filter(
      (item) =>
        item.numbers.length >= config.minimumMergedPRs &&
        (item.repository.stargazers_count >= config.minimumStars ||
          included.has(item.repository.full_name.toLowerCase())),
    )
    .sort((a, b) => {
      const priority =
        Number(deprioritized.has(a.repository.full_name.toLowerCase())) -
        Number(deprioritized.has(b.repository.full_name.toLowerCase()));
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

export const render = (config: Config, items: Contribution[]): string => {
  if (items.length === 0) {
    return "*No matching public merged pull requests.*";
  }
  const headings = ["Repository", "Merged PRs"];
  const alignment = [":---", "---:"];
  if (config.showStars) {
    headings.push("Stars");
    alignment.push("---:");
  }
  if (config.showDescriptions) {
    headings.push("Description");
    alignment.push(":---");
  }
  if (config.maxPRLinks > 0) {
    headings.push("Pull requests");
    alignment.push(":---");
  }
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const rows = items.map(({ repository, numbers }) => {
    const url = `https://github.com/${repository.full_name}`;
    const query = new URLSearchParams({
      q: `is:pr is:merged author:${config.username}`,
    });
    const cells = [
      `[${plain(repository.full_name)}](${url})`,
      `[${formatCount.format(numbers.length)}](${url}/pulls?${query})`,
    ];
    if (config.showStars) {
      cells.push(
        `[![Stars for ${plain(repository.full_name)}](https://img.shields.io/github/stars/${repository.full_name}?style=flat-square&label=%E2%98%85&color=57606a)](${url}/stargazers)`,
      );
    }
    if (config.showDescriptions) {
      cells.push(plain(repository.description ?? ""));
    }
    if (config.maxPRLinks > 0) {
      cells.push(
        numbers
          .slice(0, config.maxPRLinks)
          .map((number) => `[#${number}](${url}/pull/${number})`)
          .join(", "),
      );
    }
    return row(cells);
  });
  const table = [row(headings), row(alignment), ...rows].join("\n");
  const totalPRs = items.reduce(
    (total, item) => total + item.numbers.length,
    0,
  );
  const summary = `**${formatCount.format(items.length)} ${items.length === 1 ? "repository" : "repositories"}** &middot; **${formatCount.format(totalPRs)} merged ${totalPRs === 1 ? "PR" : "PRs"}**`;
  return [summary, table].join("\n\n");
};
