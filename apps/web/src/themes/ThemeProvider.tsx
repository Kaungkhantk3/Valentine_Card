import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { ThemeContext } from "./context";
import { themeCssVars } from "./cssVars";
import { getTheme } from "./index";
import type { Theme } from "./types";

type Props = {
  /** A Theme object or a theme id (unknown ids fall back to valentine). */
  theme: Theme | string | null | undefined;
  /**
   * "wrapper" (default): render a <div> carrying the CSS variables.
   * "document": set the variables (and <meta name="theme-color">) on
   * <html> while mounted; renders no extra element.
   */
  target?: "wrapper" | "document";
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

export function ThemeProvider({
  theme,
  target = "wrapper",
  className,
  style,
  children,
}: Props) {
  const resolved = typeof theme === "object" && theme ? theme : getTheme(theme);
  const vars = useMemo(() => themeCssVars(resolved), [resolved]);

  useEffect(() => {
    if (target !== "document" || typeof document === "undefined") return;
    const root = document.documentElement;
    const prev = Object.keys(vars).map((k) => [k, root.style.getPropertyValue(k)] as const);
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    const prevTheme = root.dataset.theme;
    root.dataset.theme = resolved.id;

    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const prevColor = meta?.content;
    if (meta) meta.content = resolved.palette.bg;

    return () => {
      for (const [k, v] of prev) {
        if (v) root.style.setProperty(k, v);
        else root.style.removeProperty(k);
      }
      if (prevTheme) root.dataset.theme = prevTheme;
      else delete root.dataset.theme;
      if (meta && prevColor !== undefined) meta.content = prevColor;
    };
  }, [target, vars, resolved]);

  return (
    <ThemeContext.Provider value={resolved}>
      {target === "wrapper" ? (
        <div
          data-theme={resolved.id}
          className={className}
          style={{ ...(vars as CSSProperties), ...style }}
        >
          {children}
        </div>
      ) : (
        children
      )}
    </ThemeContext.Provider>
  );
}

export default ThemeProvider;
