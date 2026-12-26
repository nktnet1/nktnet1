import type { styleText } from "node:util";

interface LanguageStyle {
  badge: string;
  terminal: Parameters<typeof styleText>[0];
}

// Badge colours follow GitHub Linguist for common languages. Terminal colours
// approximate the same palette using readable, theme-aware ANSI colours.
const styles = new Map<string, LanguageStyle>([
  ["c", { badge: "555555", terminal: "gray" }],
  ["c#", { badge: "7355dd", terminal: "magenta" }],
  ["c++", { badge: "f34b7d", terminal: "redBright" }],
  ["css", { badge: "663399", terminal: "magenta" }],
  ["dockerfile", { badge: "384d54", terminal: "cyan" }],
  ["go", { badge: "00add8", terminal: "cyanBright" }],
  ["html", { badge: "e34c26", terminal: "red" }],
  ["java", { badge: "b07219", terminal: "yellow" }],
  ["javascript", { badge: "f1e05a", terminal: "yellowBright" }],
  ["json", { badge: "292929", terminal: "gray" }],
  ["jupyter notebook", { badge: "da5b0b", terminal: "yellow" }],
  ["kotlin", { badge: "a97bff", terminal: "magentaBright" }],
  ["lua", { badge: "000080", terminal: "blueBright" }],
  ["markdown", { badge: "083fa1", terminal: "blue" }],
  ["mdx", { badge: "fcb32c", terminal: "yellowBright" }],
  ["objective-c", { badge: "438eff", terminal: "blueBright" }],
  ["php", { badge: "4f5d95", terminal: "magenta" }],
  ["python", { badge: "3572a5", terminal: "cyan" }],
  ["ruby", { badge: "701516", terminal: "red" }],
  ["rust", { badge: "dea584", terminal: "yellow" }],
  ["shell", { badge: "89e051", terminal: "greenBright" }],
  ["swift", { badge: "f05138", terminal: "redBright" }],
  ["typescript", { badge: "3178c6", terminal: "blueBright" }],
  ["vue", { badge: "41b883", terminal: "green" }],
  ["yaml", { badge: "cb171e", terminal: "red" }],
]);

export const languageStyle = (language: string): LanguageStyle =>
  styles.get(language.trim().toLowerCase()) ?? {
    badge: "57606a",
    terminal: "gray",
  };
