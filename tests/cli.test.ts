import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/cli.ts";
import { END, START } from "../src/readme.ts";

let directory: string;
let configPath: string;
let readmePath: string;
const original = `# Profile\n${START}\nold\n${END}\n`;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "contributions-cli-"));
  configPath = join(directory, "contributions.json");
  readmePath = join(directory, "README.md");
  await writeFile(configPath, JSON.stringify({ username: "nktnet1" }));
  await writeFile(readmePath, original);
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const output = () => ({
  out: vi.fn<(message: string) => void>(),
  err: vi.fn<(message: string) => void>(),
});
const args = (command: string, ...flags: string[]) => [
  command,
  "--config",
  configPath,
  "--readme",
  readmePath,
  ...flags,
];
const response = () =>
  Response.json({
    total_count: 1,
    incomplete_results: false,
    items: [
      {
        repository_url: "https://api.github.com/repos/other/example",
        number: 7,
      },
    ],
  });
const metadata = () =>
  Response.json({
    full_name: "other/example",
    private: false,
    visibility: "public",
    description: "Example",
    stargazers_count: 10,
  });
const fetchFixture = () =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(metadata());

describe("CLI", () => {
  it("prints help and rejects invalid arguments", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    expect(await run(["--help"], {}, fetcher, io)).toBe(0);
    expect(io.out.mock.calls.flat().join("")).toContain("generate");
    expect(await run(["--unknown"], {}, fetcher, io)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("validates offline", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    expect(await run(args("validate"), {}, fetcher, io)).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect(io.err.mock.calls.flat().join("")).toContain("valid");
  });
  it("previews without editing and uses the configured token", async () => {
    const fetcher = fetchFixture();
    const io = output();
    expect(
      await run(
        args("generate"),
        { GH_TOKEN: "primary", GITHUB_TOKEN: "secondary" },
        fetcher,
        io,
      ),
    ).toBe(0);
    expect(io.out.mock.calls.flat().join("")).toContain("other/example");
    expect(await readFile(readmePath, "utf8")).toBe(original);
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization"),
    ).toBe("Bearer primary");
  });
  it("writes only with explicit permission and is idempotent", async () => {
    const io = output();
    const fetcher = fetchFixture();
    expect(
      await run(
        args("generate", "--write"),
        { GITHUB_TOKEN: "fallback" },
        fetcher,
        io,
      ),
    ).toBe(0);
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization"),
    ).toBe("Bearer fallback");
    const after = await readFile(readmePath, "utf8");
    expect(after).toContain("# Profile\n");
    expect(after).toContain("other/example");
    expect(after).not.toContain("\nold\n");
    expect(await run(args("generate", "--write"), {}, fetchFixture(), io)).toBe(
      0,
    );
    expect(await readFile(readmePath, "utf8")).toBe(after);
    expect(io.err.mock.calls.flat().join("")).toContain("already up to date");
  });
  it("does not write after a GitHub failure", async () => {
    const io = output();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("forbidden", { status: 403 }));
    expect(await run(args("generate", "--write"), {}, fetcher, io)).toBe(1);
    expect(io.err.mock.calls.flat().join("")).toContain("HTTP 403");
    expect(await readFile(readmePath, "utf8")).toBe(original);
  });
  it("rejects invalid configuration and markers before requesting GitHub", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const io = output();
    await writeFile(configPath, "{}");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    await writeFile(configPath, JSON.stringify({ username: "nktnet1" }));
    await writeFile(readmePath, "invalid");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("handles non-Error fetch rejections", async () => {
    const io = output();
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce("offline");
    expect(await run(args("generate"), {}, fetcher, io)).toBe(1);
    expect(io.err.mock.calls.flat().join("")).toContain("offline");
  });
});
