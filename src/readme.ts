import { randomUUID } from "node:crypto";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import * as v from "valibot";
import { ConfigSchema } from "./schemas.ts";

export const START = "<!-- contributions:start -->";
export const END = "<!-- contributions:end -->";

const MarkedReadmeSchema = v.pipe(
  v.string(),
  v.check((text) => {
    const lines = text.split(/\r?\n/);
    return (
      lines.filter((line) => line === START).length === 1 &&
      lines.filter((line) => line === END).length === 1 &&
      lines.indexOf(START) < lines.indexOf(END) &&
      text.split(START).length === 2 &&
      text.split(END).length === 2
    );
  }, "README must contain exactly one ordered pair of contributions markers on separate lines"),
);

export const readConfig = async (path: string) => {
  const data: unknown = JSON.parse(await readFile(path, "utf8"));
  return v.parse(ConfigSchema, data);
};
export const readReadme = async (path: string) =>
  v.parse(MarkedReadmeSchema, await readFile(path, "utf8"));

export const replaceSection = (readme: string, content: string) => {
  const text = v.parse(MarkedReadmeSchema, readme);
  const start = text.indexOf(START) + START.length;
  const end = text.indexOf(END);
  const newline = text.slice(start, start + 2) === "\r\n" ? "\r\n" : "\n";
  return `${text.slice(0, start)}${newline}${content.replace(/\r?\n/g, newline)}${newline}${text.slice(end)}`;
};

export const writeReadme = async (
  path: string,
  before: string,
  after: string,
) => {
  if (before === after) {
    return false;
  }
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const mode = (await stat(path)).mode & 0o777;
    await writeFile(temporary, after, { flag: "wx", mode });
    if ((await readFile(path, "utf8")) !== before) {
      throw new Error(
        "README changed during generation; retry to preserve concurrent edits.",
      );
    }
    await rename(temporary, path);
    return true;
  } finally {
    await rm(temporary, { force: true });
  }
};
