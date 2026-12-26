import { stripVTControlCharacters, styleText } from "node:util";
import { Command, CommanderError } from "commander";
import * as v from "valibot";
import { collect, render } from "./contributions.ts";
import { createClient } from "./github.ts";
import {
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
  const report = (message: string) =>
    io.err(`${styleText("green", message)}\n`);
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
    report("Configuration and README are valid.");
  });
  paths(
    program
      .command("generate")
      .description(
        "Preview generated Markdown, or update the README with --write.",
      ),
  )
    .option("--write", "Replace only the marked README section", false)
    .action(async (options: unknown) => {
      const parsed = v.parse(OptionsSchema, options);
      const config = await readConfig(parsed.config);
      const before = await readReadme(parsed.readme);
      const credentials = v.parse(EnvSchema, env);
      const items = await collect(
        config,
        createClient(fetcher, credentials.GH_TOKEN ?? credentials.GITHUB_TOKEN),
      );
      const markdown = render(config, items);
      if (parsed.write) {
        const changed = await writeReadme(
          parsed.readme,
          before,
          replaceSection(before, markdown),
        );
        report(
          changed
            ? `Updated ${items.length} repositories.`
            : "README already up to date.",
        );
      } else {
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
