import * as v from "valibot";

export const themeKey = "github-contributions:theme";
export const ThemeSchema = v.picklist(["system", "light", "dark"]);
export type Theme = v.InferOutput<typeof ThemeSchema>;

export const readTheme = (view: Pick<Window, "localStorage">): Theme => {
  try {
    const saved = v.safeParse(ThemeSchema, view.localStorage.getItem(themeKey));
    return saved.success ? saved.output : "system";
  } catch {
    return "system";
  }
};

export const applyTheme = (theme: Theme, root: HTMLElement) => {
  root.dataset.theme = theme;
};

export const saveTheme = (view: Pick<Window, "localStorage">, theme: Theme) => {
  try {
    view.localStorage.setItem(themeKey, theme);
  } catch {
    // Privacy settings may block persistence, but the selected theme still works.
  }
};
