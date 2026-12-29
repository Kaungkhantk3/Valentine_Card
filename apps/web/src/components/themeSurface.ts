// [wp5] Page-level look per theme for the public surfaces (receiver, view
// page, owner page, home). Valentine keeps the original pink look; the
// seasonal themes are dark, so text colours flip.

import type { CSSProperties } from "react";
import type { Theme, ThemeId } from "../themes";

export type Surface = {
  dark: boolean;
  /** Full-page background. */
  page: CSSProperties;
  heading: string;
  text: string;
  muted: string;
  /** Frosted panels (cards, sheets). */
  panel: CSSProperties;
  /** Solid dialog / sheet background. */
  sheet: CSSProperties;
  /** Secondary (outline) button. */
  secondary: CSSProperties;
  /** Primary CTA background (theme gradient). */
  primary: CSSProperties;
  /** Glow behind the card stage. */
  glow: string;
};

const SURFACES: Record<ThemeId, Surface> = {
  valentine: {
    dark: false,
    page: {
      background: "linear-gradient(135deg, #fce7f3 0%, #fdf2f8 50%, #f3e8ff 100%)",
      color: "#334155",
    },
    heading: "#db2777",
    text: "#334155",
    muted: "#64748b",
    panel: {
      background: "rgba(255,255,255,0.8)",
      border: "1px solid #ffffff",
      color: "#334155",
    },
    sheet: { background: "#ffffff", color: "#334155" },
    secondary: {
      background: "#ffffff",
      color: "#db2777",
      border: "2px solid #f472b6",
    },
    primary: {
      backgroundImage: "linear-gradient(135deg, #ec4899 0%, #db2777 100%)",
      color: "#ffffff",
      boxShadow: "0 10px 28px rgba(219,39,119,0.35)",
    },
    glow: "rgba(244,114,182,0.45)",
  },
  christmas: {
    dark: true,
    page: {
      background:
        "radial-gradient(120% 70% at 50% -10%, #1f7a52 0%, #0c3d2b 52%, #05241a 100%)",
      color: "#fdf8ee",
    },
    heading: "#f6d27a",
    text: "#fdf8ee",
    muted: "rgba(253,248,238,0.78)",
    panel: {
      background: "rgba(255,255,255,0.08)",
      border: "1px solid rgba(246,210,122,0.28)",
      color: "#fdf8ee",
      backdropFilter: "blur(10px)",
    },
    sheet: {
      background: "linear-gradient(180deg, #124d36 0%, #0b3627 100%)",
      color: "#fdf8ee",
      border: "1px solid rgba(246,210,122,0.25)",
    },
    secondary: {
      background: "rgba(255,255,255,0.06)",
      color: "#fdf8ee",
      border: "2px solid rgba(232,184,74,0.75)",
    },
    primary: {
      backgroundImage: "linear-gradient(135deg, #e0243a 0%, #a50f24 100%)",
      color: "#ffffff",
      boxShadow: "0 10px 28px rgba(224,36,58,0.4), inset 0 0 0 1px rgba(255,255,255,0.15)",
    },
    glow: "rgba(232,184,74,0.35)",
  },
  newyear: {
    dark: true,
    page: {
      background:
        "radial-gradient(120% 70% at 50% -10%, #3a2a8f 0%, #16104a 50%, #07051c 100%)",
      color: "#f4f1ff",
    },
    heading: "#f5c451",
    text: "#f4f1ff",
    muted: "rgba(244,241,255,0.78)",
    panel: {
      background: "rgba(255,255,255,0.07)",
      border: "1px solid rgba(245,196,81,0.28)",
      color: "#f4f1ff",
      backdropFilter: "blur(10px)",
    },
    sheet: {
      background: "linear-gradient(180deg, #221a5e 0%, #140f3d 100%)",
      color: "#f4f1ff",
      border: "1px solid rgba(245,196,81,0.25)",
    },
    secondary: {
      background: "rgba(255,255,255,0.06)",
      color: "#f4f1ff",
      border: "2px solid rgba(245,196,81,0.75)",
    },
    primary: {
      backgroundImage: "linear-gradient(135deg, #e83e8c 0%, #7c4dff 100%)",
      color: "#ffffff",
      boxShadow: "0 10px 28px rgba(124,77,255,0.45), inset 0 0 0 1px rgba(255,255,255,0.15)",
    },
    glow: "rgba(245,196,81,0.3)",
  },
};

export function surfaceFor(theme: Pick<Theme, "id">): Surface {
  return SURFACES[theme.id] ?? SURFACES.valentine;
}

/** "A Christmas card for you 🎄" etc. */
export function cardForYouTitle(theme: Theme): string {
  if (theme.id === "valentine") return "A Valentine for you 💕";
  return `A ${theme.name} card for you ${theme.emoji}`;
}
