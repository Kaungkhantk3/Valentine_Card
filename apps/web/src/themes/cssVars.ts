import type { CSSProperties } from "react";
import type { Theme } from "./types";

/** CSS custom properties for a theme (consumed by index.css / tailwind `theme-*`). */
export function themeCssVars(theme: Theme): Record<string, string> {
  return {
    "--c-bg": theme.palette.bg,
    "--c-primary": theme.palette.primary,
    "--c-accent": theme.palette.accent,
    "--c-text": theme.palette.text,
    "--c-gradient": theme.palette.gradient,
    "--font-display": theme.fonts.display,
    "--font-body": theme.fonts.body,
    "--font-handwritten": theme.fonts.handwritten ?? theme.fonts.display,
  };
}

export function themeStyle(theme: Theme): CSSProperties {
  return themeCssVars(theme) as CSSProperties;
}
