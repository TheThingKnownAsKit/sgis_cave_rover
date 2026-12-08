import { useEffect, useState } from "react";

export type Theme = "dark" | "red";
const KEY = "cave.theme";

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem(KEY) === "red" ? "red" : "dark";
    } catch {
      return "dark";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* storage unavailable: theme just won't persist */
    }
  }, [theme]);
  return { theme, setTheme };
}
