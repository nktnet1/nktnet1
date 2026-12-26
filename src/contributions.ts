import { stripVTControlCharacters } from "node:util";
import type { GitHubClient } from "./github.ts";
import type { Config, Repository } from "./schemas.ts";

export interface Contribution {
  repository: Repository;
  numbers: number[];
}

export const collect = async (
  config: Config,
  client: GitHubClient,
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
  for (const group of groups.values()) {
    const repository = await client.repository(group.name);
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
      const alphabetical = a.repository.full_name.localeCompare(
        b.repository.full_name,
        "en",
        { sensitivity: "base" },
      );
      switch (config.sortBy) {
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
  return items
    .map(({ repository, numbers }) => {
      const url = `https://github.com/${repository.full_name}`;
      const parts = [`**[${plain(repository.full_name)}](${url})**`];
      if (config.showDescriptions && repository.description?.trim()) {
        parts.push(plain(repository.description));
      }
      const count = `${formatCount.format(numbers.length)} merged ${numbers.length === 1 ? "PR" : "PRs"}`;
      const query = new URLSearchParams({
        q: `is:pr is:merged author:${config.username}`,
      });
      const details = [`[${count}](${url}/pulls?${query})`];
      if (config.showStars) {
        details.push(
          `${formatCount.format(repository.stargazers_count)} stars`,
        );
      }
      const links = numbers
        .slice(0, config.maxPRLinks)
        .map((number) => `[#${number}](${url}/pull/${number})`);
      if (links.length > 0) {
        details.push(links.join(", "));
      }
      return `- ${parts.join(" — ")} (${details.join(" · ")})`;
    })
    .join("\n");
};
