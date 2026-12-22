// [wp4] Editor chrome colours per theme. The editor's `pink-*` Tailwind
// classes read --ed-pink-* (see tailwind.config.js; unset = Tailwind's pink),
// so seasonal themes re-tint the whole editor by setting these variables.
// Valentine sets nothing: its look is unchanged.

import type { CSSProperties } from "react";
import type { ThemeId } from "../../../themes";

type Ramp = Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900, string>;

// "r g b" triplets
const CHRISTMAS: Ramp = {
  50: "254 243 242",
  100: "254 228 226",
  200: "253 203 199",
  300: "250 160 154",
  400: "239 99 99",
  500: "214 40 57",
  600: "185 28 46",
  700: "155 21 38",
  800: "124 20 34",
  900: "98 18 30",
};

const NEWYEAR: Ramp = {
  50: "245 243 255",
  100: "237 233 254",
  200: "221 214 254",
  300: "196 181 253",
  400: "167 139 250",
  500: "124 77 255",
  600: "109 52 230",
  700: "91 33 182",
  800: "76 29 149",
  900: "59 22 116",
};

export type EditorSkin = {
  /** page background behind the stage */
  page: string;
  /** soft glow behind the card */
  glow: string;
  /** particle colours that read on `page` (undefined = the theme's) */
  particles?: string[];
  vars: CSSProperties;
};

function rampVars(r: Ramp): CSSProperties {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) out[`--ed-pink-${k}`] = v;
  return out as CSSProperties;
}

const SKINS: Record<ThemeId, EditorSkin> = {
  valentine: {
    page: "#FFF9FB",
    glow: "rgba(251,207,232,0.55)",
    vars: {},
  },
  christmas: {
    page: "#F5F8F3",
    glow: "rgba(22,101,52,0.16)",
    particles: ["#9cc5ad", "#e8b84a", "#f2a1a8", "#c9dfd1"],
    vars: { ...rampVars(CHRISTMAS), "--ed-panel": "rgba(247,250,246,0.95)" } as CSSProperties,
  },
  newyear: {
    page: "#F6F4FF",
    glow: "rgba(124,77,255,0.18)",
    vars: { ...rampVars(NEWYEAR), "--ed-panel": "rgba(248,246,255,0.95)" } as CSSProperties,
  },
};

export function editorSkin(themeId: ThemeId): EditorSkin {
  return SKINS[themeId] ?? SKINS.valentine;
}
