import { createContext } from "react";
import { valentine } from "./valentine";
import type { Theme } from "./types";

/** Current theme; defaults to valentine when no ThemeProvider is mounted. */
export const ThemeContext = createContext<Theme>(valentine);
