import { describe, expect, it } from "vitest";
import { languageStyle } from "../src/languages.ts";

describe("language palette", () => {
  it.each([
    ["TypeScript", "3178c6", "blueBright"],
    [" javascript ", "f1e05a", "yellowBright"],
    ["C++", "f34b7d", "redBright"],
    ["KOTLIN", "a97bff", "magentaBright"],
    ["Markdown", "083fa1", "blue"],
    ["Rust", "dea584", "yellow"],
    ["unrecognised", "57606a", "gray"],
    ["constructor", "57606a", "gray"],
    ["__proto__", "57606a", "gray"],
    ["none", "57606a", "gray"],
  ])(
    "looks up %s safely and case-insensitively",
    (language, badge, terminal) => {
      expect(languageStyle(language)).toEqual({ badge, terminal });
    },
  );
});
