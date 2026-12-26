import { dirname, join } from "node:path";
import { stripVTControlCharacters, styleText } from "node:util";
import { Command, CommanderError } from "commander";
import * as v from "valibot";
import { cacheClient } from "./cache.ts";
import { collect, render } from "./contributions.ts";
import { createClient } from "./github.ts";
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

export const run = async (
  argv: string[],
  env: NodeJS.ProcessEnv,
  fetcher: typeof fetch,
  io: Output,
): Promise<number> => {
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
    io.err(`\n${styleText("cyan", label)} ${detail}\n`);
  const timing = (elapsedMs: number) =>
    styleText("gray", `(${duration(elapsedMs)})`);
  const step = (label: string, detail: string) =>
    io.err(`  ${styleText("gray", label)} ${detail}`);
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
    io.err(`Configuration and README are ${styleText("green", "valid")}.\n`);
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
      "Replace the marked section and format the README",
      false,
    )
    .option(
      "--refresh",
      "Bypass the local cache and refresh its entries",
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
        stage("Searching", `merged pull requests for ${config.username}`);
        const token = credentials.GH_TOKEN ?? credentials.GITHUB_TOKEN;
        const client = createClient(
          fetcher,
          token,
          (page, pages, fetched, total, elapsedMs) => {
            step(
              `[${page}/${pages}]`,
              `${fetched}/${total} merged PRs fetched ${timing(elapsedMs)}\n`,
            );
          },
        );
        const cached = cacheClient(client, {
          directory: join(
            dirname(parsed.config),
            ".cache",
            "github-contributions",
          ),
          ttlSeconds: config.cacheTtlSeconds,
          refresh: parsed.refresh,
          token,
          onHit: (kind, ageMs) => {
            const hit = `${styleText("gray", "[cache]")} ${styleText("gray", `(${duration(ageMs)} old)`)}`;
            if (kind === "search") {
              io.err(`  ${hit} merged PR search\n`);
            } else {
              io.err(` ${hit}`);
            }
          },
          onWarning: () =>
            io.err(
              `\n  ${styleText("yellow", "Warning:")} could not write local cache\n`,
            ),
        });
        const items = await collect(config, cached, (progress) => {
          switch (progress.kind) {
            case "skipped":
              step(
                "[skip]",
                `${progress.name} | PRs: ${count.format(progress.mergedPRs)} | ${styleText("yellow", "Excluded")} (${progress.reason}, metadata skipped)\n`,
              );
              break;
            case "started":
              if (progress.current === 1) {
                stage(
                  "Fetching",
                  `metadata for ${progress.total} repositories`,
                );
              }
              step(`[${progress.current}/${progress.total}]`, progress.name);
              break;
            case "failed":
              io.err(
                ` ${timing(progress.elapsedMs)} | ${styleText("red", "Failed")}\n`,
              );
              break;
            case "completed": {
              const { decision, deprioritized } = progress;
              const status = decision.included
                ? styleText("green", "Included")
                : styleText("yellow", "Excluded");
              const priority =
                decision.included && deprioritized
                  ? ` | ${styleText("yellow", "Low priority")}`
                  : "";
              const alias =
                progress.canonicalName !== progress.name
                  ? ` -> ${progress.canonicalName}`
                  : "";
              const language =
                progress.language === null
                  ? "none"
                  : stripVTControlCharacters(progress.language)
                      .replace(/\s+/g, " ")
                      .trim();
              io.err(
                `${alias} ${timing(progress.elapsedMs)} | stars: ${count.format(progress.stars)} | PRs: ${count.format(progress.mergedPRs)} | score: ${progress.score.toFixed(2)} | lang: ${language} | ${status} (${decision.reason})${priority}\n`,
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
          `${items.length} matching repositories, ${totalPRs} merged PRs`,
        );
        const markdown = render(config, items);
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
          io.err(
            changed
              ? `\n${styleText("green", "Updated")} ${items.length} repositories.\n`
              : `\nREADME already ${styleText("green", "up to date")}.\n`,
          );
        } else {
          io.err(`\n${styleText("green", "Preview ready")}.\n`);
          io.out(`${markdown}\n`);
        }
      } finally {
        io.err(
          `\n${styleText("cyan", "Total time:")} ${duration(performance.now() - started)}\n\n`,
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
    io.err(
      `${styleText("red", "Error:")} ${stripVTControlCharacters(message)}\n`,
    );
    return 1;
  }
};
