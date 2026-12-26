import { describe, expect, it, vi } from "vitest";
import { enhanceContributions } from "../src/pages.ts";

// A minimal DOM fixture for the exact browser operations used by the enhancer.
class Element {
  children: Element[] = [];
  textContent = "";
  value = "";
  hidden = false;
  className = "";
  listeners = new Map<string, () => void>();
  attributes = new Map<string, string>();
  append = (...children: Element[]) => {
    this.children.push(...children);
  };
  addEventListener = (event: string, listener: () => void) => {
    this.listeners.set(event, listener);
  };
  setAttribute = (key: string, value: string) => {
    this.attributes.set(key, value);
  };
  change = (event: string, value: string) => {
    this.value = value;
    this.listeners.get(event)?.();
  };
}
const cell = (textContent: string, alt?: string) => ({
  textContent,
  querySelector: () => (alt === undefined ? null : { alt }),
});
const row = (name: string, prs: string, language?: string, alt?: string) => ({
  cells: [cell(name), cell(prs), cell(""), cell(language ?? "", alt)],
  hidden: false,
});
const tableFixture = (
  columns: string[],
  initialRows: ReturnType<typeof row>[] = [],
  hasBody = true,
) => {
  const rows = [...initialRows];
  const body = {
    rows,
    append: (item: ReturnType<typeof row>) => {
      rows.splice(rows.indexOf(item), 1);
      rows.push(item);
    },
  };
  const table = {
    querySelectorAll: () => columns.map((column) => cell(column)),
    tBodies: hasBody ? [body] : [],
    before: vi.fn<(controls: Element) => void>(),
    classList: { add: vi.fn() },
    setAttribute: vi.fn(),
  };
  const document = {
    querySelectorAll: () => [table],
    createElement: () => new Element(),
  } as unknown as Document;
  return { document, table, rows };
};

describe("Pages contribution table", () => {
  it.each([
    [["Other", "Merged PRs"], true],
    [["Repository", "Other"], true],
    [["Repository", "Merged PRs"], false],
    [["Repository", "Merged PRs"], true],
  ] as const)(
    "does not add controls to unrelated or empty tables",
    (columns, hasBody) => {
      const { document, table } = tableFixture([...columns], [], hasBody);
      enhanceContributions(document);
      expect(table.before).not.toHaveBeenCalled();
    },
  );
  it("filters by repository or language and sorts numerically, alphabetically, or by the original order", () => {
    const { document, table, rows } = tableFixture(
      ["Repository", "Merged PRs", "Stars", "Primary language"],
      [
        row("z/first", "9", "", "TypeScript"),
        row("b/second", "1,200", "", "Python"),
        row("a/third", "9", "", "TypeScript"),
        row("c/fourth", "8", "Markdown"),
      ],
    );
    enhanceContributions(document);
    expect(table.classList.add).toHaveBeenCalledWith("contribution-table");
    expect(table.setAttribute).toHaveBeenCalledWith("tabindex", "0");
    expect(table.setAttribute).toHaveBeenCalledWith(
      "aria-label",
      "Open source contributions",
    );
    const controls = table.before.mock.calls[0][0];
    const [searchLabel, sortLabel, status] = controls.children;
    const [search] = searchLabel.children;
    const [sort] = sortLabel.children;
    expect(status.attributes.get("role")).toBe("status");
    expect(status.textContent).toBe("4 of 4 repositories");
    expect(sort.children.map((option) => option.value)).toEqual([
      "default",
      "name",
      "prs",
      "language",
    ]);
    const names = () => rows.map((item) => item.cells[0].textContent);
    const visible = () =>
      rows
        .filter((item) => !item.hidden)
        .map((item) => item.cells[0].textContent);
    expect(names()).toEqual(["z/first", "b/second", "a/third", "c/fourth"]);
    sort.change("change", "prs");
    expect(names()).toEqual(["b/second", "a/third", "z/first", "c/fourth"]);
    sort.change("change", "name");
    expect(names()).toEqual(["a/third", "b/second", "c/fourth", "z/first"]);
    sort.change("change", "language");
    expect(names()).toEqual(["c/fourth", "b/second", "a/third", "z/first"]);
    search.change("input", " TYPESCRIPT ");
    expect(visible()).toEqual(["a/third", "z/first"]);
    expect(status.textContent).toBe("2 of 4 repositories");
    search.change("input", "b/second");
    expect(visible()).toEqual(["b/second"]);
    search.change("input", "missing");
    expect(status.textContent).toBe("0 of 4 repositories");
    search.change("input", "");
    sort.change("change", "default");
    expect(names()).toEqual(["z/first", "b/second", "a/third", "c/fourth"]);
    expect(visible()).toEqual(names());
  });
  it("supports an old Language heading and tables without a language column", () => {
    for (const headings of [
      ["Repository", "Merged PRs", "Stars", "Language"],
      ["Repository", "Merged PRs"],
    ]) {
      const { document, table } = tableFixture(headings, [row("a/b", "1")]);
      enhanceContributions(document);
      const [searchLabel, sortLabel, status] =
        table.before.mock.calls[0][0].children;
      expect(
        sortLabel.children[0].children.map((option) => option.value),
      ).toEqual(
        headings.length === 4
          ? ["default", "name", "prs", "language"]
          : ["default", "name", "prs"],
      );
      searchLabel.children[0].change("input", "a/b");
      expect(status.textContent).toBe("1 of 1 repositories");
    }
  });
});
