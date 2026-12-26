import { run } from "./cli.ts";

process.exitCode = await run(process.argv.slice(2), process.env, fetch, {
  out: (message) => {
    process.stdout.write(message);
  },
  err: (message) => {
    process.stderr.write(message);
  },
});
