import { dirname, join } from "node:path";
import { stripVTControlCharacters, styleText } from "node:util";
import { Command, CommanderError } from "commander";
import * as v from "valibot";
import { collectActivity } from "./activity.ts";
import { cacheClient, reuseRepositoryRequests } from "./cache.ts";
import { collect, languageFor, render } from "./contributions.ts";
import { createClient } from "./github.ts";
import { languageStyle } from "./languages.ts";
import { createProfile, PROFILE_FILENAME, writeProfile } from "./profile.ts";
import {
  formatReadme,
  readConfig,
  readReadme,
  replaceSection,
  writeReadme,
} from "./readme.ts";
import { EnvSchema, OptionsSchema } from "./schemas.ts";

export interface Output {
  out: (message: string) => void;
  err: (message: string) => void;
}

const duration = (elapsedMs: number) => `${(elapsedMs / 1000).toFixed(2)}s`;
const count = new Intl.NumberFormat("en-US");
const colour = (format: Parameters<typeof styleText>[0], text: string) =>
  styleText(format, text, { stream: process.stderr });
const position = (current: number, total: number) =>
  `[${String(current).padStart(String(total).length)}/${total}]`;
const metric = (
  label: string,
  value: string,
  format: Parameters<typeof styleText>[0] = "cyan",
) => `${colour("gray", `${label}:`)} ${colour(format, value)}`;

const terminalLanguage = (language: string | null) =>
  language === null
    ? "none"
    : stripVTControlCharacters(language).replace(/\s+/g, " ").trim();

export const run = async (
  argv: string[],
  env: NodeJS.ProcessEnv,
  fetcher: typeof fetch,
  io: Output,
): Promise<number> => {
  const separator = colour("gray", " | ");
  const program = new Command();
  program
    .name("github-contributions")
    .description(
      "Generate external open-source contributions for a GitHub profile README.",
    )
    .exitOverride()
    .configureOutput({ writeOut: io.out, writeErr: io.err });
  const paths = (command: Command) =>
    command
      .option("-c, --config <path>", "Configuration JSON", "contributions.json")
      .option("-r, --readme <path>", "Profile README", "README.md");
  const stage = (label: string, detail: string) =>
    io.err(`\n${colour("cyan", label)} ${detail}\n`);
  const timing = (elapsedMs: number) =>
    colour("gray", `(${duration(elapsedMs)})`);
  const step = (label: string, detail: string) =>
    io.err(`  ${colour("gray", label)} ${detail}`);
  paths(
    program
      .command("validate")
      .description(
        "Validate configuration and README markers without network access.",
      ),
  ).action(async (options: unknown) => {
    const parsed = v.parse(OptionsSchema, {
      ...v.parse(v.object({ config: v.string(), readme: v.string() }), options),
      write: false,
    });
    await readConfig(parsed.config);
    await readReadme(parsed.readme);
    io.err(`Configuration and README are ${colour("green", "valid")}.\n`);
  });
  paths(
    program
      .command("generate")
      .description(
        "Preview generated Markdown, or update the README with --write.",
      ),
  )
    .option(
      "--write",
      "Replace and format the README and write the Pages data snapshot",
      false,
    )
    .option(
      "--refresh",
      "Bypass the local cache and refresh its entries",
      false,
    )
    .option(
      "--offline",
      "Use only cached data, including expired entries, without GitHub requests",
      false,
    )
    .option(
      "--allow-empty",
      "Allow replacing the README with an empty contribution list",
      false,
    )
    .action(async (options: unknown) => {
      const started = performance.now();
      try {
        const parsed = v.parse(OptionsSchema, options);
        stage("Reading", "configuration and README");
        const [config, before] = await Promise.all([
          readConfig(parsed.config),
          readReadme(parsed.readme),
        ]);
        const credentials = v.parse(EnvSchema, env);
        if (parsed.offline) {
          stage("Offline", "Using cached data only (may be stale)");
        }
        stage("Searching", `merged pull requests for ${config.username}`);
        const token = credentials.GH_TOKEN ?? credentials.GITHUB_TOKEN;
        const client = createClient(
          fetcher,
          token,
          (kind, page, pages, fetched, total, elapsedMs) => {
            const label = {
              pr: "merged PRs",
              issue: "issues",
              discussion: "discussions",
            }[kind];
            step(
              position(page, pages),
              `${colour("cyan", `${count.format(fetched)}/${count.format(total)}`)} ${label} fetched ${timing(elapsedMs)}\n`,
            );
          },
          (attempt, delayMs, reason) => {
            io.err(
              `\n    ${colour("yellow", "Retry")} ${attempt}/3 in ${duration(delayMs)} (${reason})\n    `,
            );
          },
        );
        let repositoryCacheHit = false;
        const cached = cacheClient(client, {
          directory: join(
            dirname(parsed.config),
            ".cache",
            "github-contributions",
          ),
          ttlSeconds: config.cacheTtlSeconds,
          refresh: parsed.refresh,
          offline: parsed.offline,
          token,
          onHit: (kind) => {
            if (kind === "search") {
              step("[cache]", "merged PR search\n");
            } else if (kind === "repository") {
              repositoryCacheHit = true;
            } else {
              step("[cache]", `${kind} search\n`);
            }
          },
          onWarning: () =>
            io.err(
              `\n  ${colour("yellow", "Warning:")} could not write local cache\n`,
            ),
        });
        const shared = reuseRepositoryRequests(cached, () => {
          repositoryCacheHit = true;
        });
        const items = await collect(config, shared, (progress) => {
          switch (progress.kind) {
            case "skipped":
              step(
                "[skip]",
                `${colour("bold", progress.name)}${separator}${colour("yellow", "Excluded")} ${colour("gray", `(${progress.reason}, metadata skipped)`)}\n    ${metric("PRs", count.format(progress.mergedPRs))}\n`,
              );
              break;
            case "started":
              repositoryCacheHit = false;
              if (progress.current === 1) {
                stage(
                  "Fetching",
                  `metadata for ${progress.total} repositories`,
                );
              }
              step(
                position(progress.current, progress.total),
                colour("bold", progress.name),
              );
              break;
            case "failed":
              io.err(
                ` ${timing(progress.elapsedMs)}${separator}${colour("red", "Failed")}\n`,
              );
              break;
            case "completed": {
              const { decision } = progress;
              const status = decision.included
                ? colour("green", "Included")
                : colour("yellow", "Excluded");
              const reason =
                decision.included && decision.reason === "meets thresholds"
                  ? ""
                  : ` ${colour("gray", `(${decision.reason})`)}`;
              const priority =
                decision.included && progress.priority !== 0
                  ? `${separator}${colour("magenta", progress.priority === 3 ? "Low priority" : progress.priority === 2 ? "Documentation priority" : "Secondary priority")}`
                  : "";
              const alias =
                progress.canonicalName !== progress.name
                  ? ` ${colour("gray", "->")} ${colour("bold", progress.canonicalName)}`
                  : "";
              const language = terminalLanguage(progress.language);
              const details = [
                metric("stars", count.format(progress.stars)),
                metric("PRs", count.format(progress.mergedPRs)),
                metric("score", progress.score.toFixed(2), "magenta"),
                metric("lang", language, languageStyle(language).terminal),
              ];
              const request = repositoryCacheHit
                ? colour("gray", "[cache]")
                : timing(progress.elapsedMs);
              io.err(
                `${alias} ${request}${separator}${status}${reason}${priority}\n    ${details.join(separator)}\n`,
              );
              break;
            }
          }
        });
        const totalPRs = items.reduce(
          (total, item) => total + item.numbers.length,
          0,
        );
        stage(
          "Rendering",
          `${colour("cyan", count.format(items.length))} matching repositories, ${colour("cyan", count.format(totalPRs))} merged PRs`,
        );
        if (parsed.write && items.length === 0 && !parsed.allowEmpty) {
          throw new Error(
            "No matching contributions. README was not updated. Check token access and filters, retry with --refresh, or use --allow-empty if intentional.",
          );
        }
        let activity: Awaited<ReturnType<typeof collectActivity>> | undefined;
        if (config.trackActivity) {
          activity = await collectActivity(
            config,
            shared,
            (kind) => {
              stage("Searching", `authored ${kind} for ${config.username}`);
            },
            (progress) => {
              switch (progress.kind) {
                case "skipped":
                  step(
                    "[skip]",
                    `${colour("bold", progress.name)}${separator}${colour("yellow", "Excluded")} ${colour("gray", `(${progress.reason}, metadata skipped)`)}\n    ${metric("issues", count.format(progress.issues))}${separator}${metric("discussions", count.format(progress.discussions))}\n`,
                  );
                  break;
                case "started":
                  repositoryCacheHit = false;
                  if (progress.current === 1) {
                    stage(
                      "Fetching",
                      `activity metadata for ${progress.total} repositories`,
                    );
                  }
                  step(
                    position(progress.current, progress.total),
                    colour("bold", progress.name),
                  );
                  break;
                case "failed":
                  io.err(
                    ` ${timing(progress.elapsedMs)}${separator}${colour("red", "Failed")}\n`,
                  );
                  break;
                case "completed": {
                  const { repository, reason } = progress;
                  const status =
                    reason === undefined
                      ? colour("green", "Included")
                      : `${colour("yellow", "Excluded")} ${colour("gray", `(${reason})`)}`;
                  const alias =
                    repository.full_name !== progress.name
                      ? ` ${colour("gray", "->")} ${colour("bold", repository.full_name)}`
                      : "";
                  const language = terminalLanguage(
                    languageFor(config, repository),
                  );
                  const details = [
                    metric("stars", count.format(repository.stargazers_count)),
                    metric("issues", count.format(progress.issues)),
                    metric("discussions", count.format(progress.discussions)),
                    metric("lang", language, languageStyle(language).terminal),
                  ];
                  const request = repositoryCacheHit
                    ? colour("gray", "[cache]")
                    : timing(progress.elapsedMs);
                  io.err(
                    `${alias} ${request}${separator}${status}\n    ${details.join(separator)}\n`,
                  );
                  break;
                }
              }
            },
          );
          for (const kind of ["issues", "discussions"] as const) {
            const repositories = activity.filter(
              (repo) => repo[kind].length > 0,
            ).length;
            stage(
              "Collected",
              `${count.format(repositories)} ${repositories === 1 ? "repository" : "repositories"} with ${kind}`,
            );
          }
        }
        const markdown = render(config, items, activity);
        if (parsed.write) {
          stage(
            "Formatting",
            `${stripVTControlCharacters(parsed.readme)} with Biome`,
          );
          const formatted = formatReadme(
            parsed.readme,
            replaceSection(before, markdown),
          );
          stage("Writing", stripVTControlCharacters(parsed.readme));
          const changed = await writeReadme(parsed.readme, before, formatted);
          const profilePath = join(dirname(parsed.readme), PROFILE_FILENAME);
          stage("Writing", stripVTControlCharacters(profilePath));
          const profileChanged = await writeProfile(
            profilePath,
            createProfile(config, items, activity),
          );
          io.err(
            profileChanged
              ? `\nPages data ${colour("green", "updated")}.\n`
              : `\nPages data already ${colour("green", "up to date")}.\n`,
          );
          io.err(
            changed
              ? `\n${colour("green", "Updated")} ${items.length} repositories.\n`
              : `\nREADME already ${colour("green", "up to date")}.\n`,
          );
        } else {
          io.err(`\n${colour("green", "Preview ready")}.\n`);
          io.out(`${markdown}\n`);
        }
      } finally {
        io.err(
          `\n${colour("cyan", "Total time:")} ${colour("bold", duration(performance.now() - started))}\n\n`,
        );
      }
    });
  try {
    await program.parseAsync(argv, { from: "user" });
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode;
    }
    const message = error instanceof Error ? error.message : String(error);
    io.err(`${colour("red", "Error:")} ${stripVTControlCharacters(message)}\n`);
    return 1;
  }
};
