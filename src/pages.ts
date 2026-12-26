// Browser-only progressive enhancement. The generated Markdown stays useful
// without JavaScript, and no API calls are needed to browse the table.
const themeStorageKey = "github-contributions:theme";
const parseTheme = (value: string | null) =>
  value === "light" || value === "dark" ? value : "system";

export const enhanceTheme = (document: Document) => {
  const label = document.createElement("label");
  label.className = "profile-theme";
  label.textContent = "Theme";
  const select = document.createElement("select");
  for (const [value, text] of [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    select.append(option);
  }
  label.append(select);
  const apply = (theme: ReturnType<typeof parseTheme>) => {
    document.documentElement.setAttribute("data-theme", theme);
    select.value = theme;
  };
  let saved: string | null = null;
  try {
    saved = document.defaultView?.localStorage.getItem(themeStorageKey) ?? null;
  } catch {
    // Storage may be blocked by browser privacy settings.
  }
  apply(parseTheme(saved));
  select.addEventListener("change", () => {
    const theme = parseTheme(select.value);
    apply(theme);
    try {
      document.defaultView?.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // The selected theme still applies for the current page.
    }
  });
  (document.querySelector(".markdown-body") ?? document.body).prepend(label);
};

export const enhanceContributions = (document: Document) => {
  const headings = (table: HTMLTableElement) =>
    Array.from(table.querySelectorAll("thead th"), (cell) =>
      cell.textContent.trim(),
    );
  const table = Array.from(document.querySelectorAll("table")).find((item) => {
    const headers = headings(item);
    return headers[0] === "Repository" && headers[1] === "Merged PRs";
  });
  if (!table) {
    return;
  }
  const body = table.tBodies[0];
  if (!body || body.rows.length === 0) {
    return;
  }
  const languageIndex = headings(table).findIndex((label) =>
    ["Primary language", "Language"].includes(label),
  );
  const rows = Array.from(body.rows).map((row, index) => {
    const repository = row.cells[0].textContent.trim();
    const prs = Number(row.cells[1].textContent.replaceAll(",", ""));
    const cell = row.cells[languageIndex];
    const language =
      cell?.querySelector("img")?.alt ?? cell?.textContent.trim() ?? "";
    return { row, index, repository, prs, language };
  });
  const controls = document.createElement("div");
  controls.className = "contribution-controls";
  const searchLabel = document.createElement("label");
  searchLabel.textContent = "Search";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Repository or language";
  searchLabel.append(search);
  const sortLabel = document.createElement("label");
  sortLabel.textContent = "Sort";
  const sort = document.createElement("select");
  const options = [
    ["default", "Default order"],
    ["name", "Repository (A-Z)"],
    ["prs", "Merged PRs (most first)"],
  ];
  if (languageIndex >= 0) {
    options.push(["language", "Primary language (A-Z)"]);
  }
  for (const [value, label] of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    sort.append(option);
  }
  sortLabel.append(sort);
  const status = document.createElement("output");
  status.setAttribute("role", "status");
  controls.append(searchLabel, sortLabel, status);
  table.before(controls);
  table.classList.add("contribution-table");
  table.setAttribute("tabindex", "0");
  table.setAttribute("aria-label", "Open source contributions");
  const apply = () => {
    const query = search.value.trim().toLowerCase();
    const ordered = [...rows].sort((a, b) => {
      const byName = () =>
        a.repository.localeCompare(b.repository, "en", { sensitivity: "base" });
      switch (sort.value) {
        case "name":
          return byName();
        case "prs":
          return b.prs - a.prs || byName();
        case "language":
          return (
            a.language.localeCompare(b.language, "en", {
              sensitivity: "base",
            }) || byName()
          );
        default:
          return a.index - b.index;
      }
    });
    let visible = 0;
    for (const item of ordered) {
      const matches = `${item.repository} ${item.language}`
        .toLowerCase()
        .includes(query);
      item.row.hidden = !matches;
      visible += Number(matches);
      body.append(item.row);
    }
    status.textContent = `${visible} of ${rows.length} repositories`;
  };
  search.addEventListener("input", apply);
  sort.addEventListener("change", apply);
  apply();
};
