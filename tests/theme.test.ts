import { describe, expect, it, vi } from "vitest";
import { applyTheme, readTheme, saveTheme, themeKey } from "../src/theme.ts";

const view = (value: string | null) => ({
  localStorage: {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0,
    removeItem: vi.fn(),
  },
});
describe("Theme preference", () => {
  it("applies the selected theme to the root dataset", () => {
    const root = { dataset: {} } as HTMLElement;
    applyTheme("dark", root);
    expect(root.dataset.theme).toBe("dark");
    applyTheme("system", root);
    expect(root.dataset.theme).toBe("system");
  });
  it.each([null, "invalid"])(
    "uses system for missing or invalid values",
    (value) => {
      expect(readTheme(view(value))).toBe("system");
    },
  );
  it.each(["system", "light", "dark"] as const)(
    "restores and saves %s",
    (theme) => {
      const window = view(theme);
      expect(readTheme(window)).toBe(theme);
      saveTheme(window, theme);
      expect(window.localStorage.setItem).toHaveBeenCalledWith(themeKey, theme);
    },
  );
  it("works with blocked storage", () => {
    const blocked = {
      get localStorage(): Storage {
        throw new Error("blocked");
      },
    };
    expect(readTheme(blocked)).toBe("system");
    expect(() => saveTheme(blocked, "dark")).not.toThrow();
  });
});
