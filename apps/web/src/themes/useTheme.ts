import { useContext } from "react";
import { ThemeContext } from "./context";
import type { Theme } from "./types";

/** The nearest ThemeProvider's theme (valentine if none). */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
