import { stripVTControlCharacters, styleText } from "node:util";
import { Command, CommanderError } from "commander";
import * as v from "valibot";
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
  const step = (label: string, detail: string) =>
    io.err(`  ${styleText("gray", label)} ${detail}\n`);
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
    .action(async (options: unknown) => {
      const parsed = v.parse(OptionsSchema, options);
      stage("Reading", "configuration and README");
      const [config, before] = await Promise.all([
        readConfig(parsed.config),
        readReadme(parsed.readme),
      ]);
      const credentials = v.parse(EnvSchema, env);
      stage("Searching", `merged pull requests for ${config.username}`);
      const items = await collect(
        config,
        createClient(
          fetcher,
          credentials.GH_TOKEN ?? credentials.GITHUB_TOKEN,
          (page, pages, fetched, total) =>
            step(
              `[${page}/${pages}]`,
              `${fetched}/${total} merged PRs fetched`,
            ),
        ),
        (current, total, name) => {
          if (current === 1) {
            stage("Fetching", `metadata for ${total} repositories`);
          }
          step(`[${current}/${total}]`, name);
        },
      );
      stage("Rendering", `${items.length} matching repositories`);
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
            ? `\n${styleText("green", "Updated")} ${items.length} repositories.\n\n`
            : `\nREADME already ${styleText("green", "up to date")}.\n\n`,
        );
      } else {
        io.err(`\n${styleText("green", "Preview ready")}.\n\n`);
        io.out(`${markdown}\n`);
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
