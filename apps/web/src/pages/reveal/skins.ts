// [wp5] Seasonal skins for the reveal games. Only the look and the words
// change; every game's logic (targets, distances, thresholds, timers) is
// the same. Valentine has NO skin: components render their original markup
// when `skin` is undefined, so the valentine experience is unchanged.

import type { Theme } from "../../themes";
import type { RevealType } from "./types";

export type RevealSkin = {
  themeId: Theme["id"];
  /** Heading colour on the theme's (dark) page background. */
  title: string;
  /** Body text colour. */
  text: string;
  muted: string;
  accent: string;
  /** Display font (CSS font-family). */
  font: string;
  /** Frosted panel behind the games. */
  panel: string;
  panelBorder: string;
  labels: Record<RevealType, string>;
  hints: Record<RevealType, string>;
  find: { item: string; found: string; winFilter?: string };
  bring: {
    left: string;
    right: string;
    float: string;
    success: string;
    near: string;
    far: string;
    done: string;
    line: string;
  };
  scratch: {
    cover: [string, string, string];
    sparkle: string;
    reveal: string;
    revealImage: string;
    revealText: string;
  };
  lock: {
    target: string;
    inside: string;
    unlockedImage: string;
    unlockedText: string;
    hint: string;
    glow: string;
  };
};

function base(theme: Theme) {
  return {
    themeId: theme.id,
    labels: {
      findHeart: theme.revealSkin.labels?.findHeart ?? "Find it",
      bringTogether: theme.revealSkin.labels?.bringTogether ?? "Bring Together",
      scratchCard: theme.revealSkin.labels?.scratchCard ?? "Scratch to Reveal",
      breakHeart: theme.revealSkin.labels?.breakHeart ?? "Unlock",
    },
    hints: theme.copy.revealHint,
    font: theme.fonts.display,
  };
}

/** Skin for a theme, or undefined for valentine (original look). */
export function revealSkinFor(theme: Theme): RevealSkin | undefined {
  if (theme.id === "christmas") {
    return {
      ...base(theme),
      title: "#f6d27a",
      text: "#fdf8ee",
      muted: "rgba(253,248,238,0.78)",
      accent: "#e0243a",
      panel: "rgba(255,255,255,0.08)",
      panelBorder: "rgba(246,210,122,0.3)",
      find: {
        item: "/stickers/xmas/ornament.svg",
        found: "You found the golden one! ✨",
        winFilter: "sepia(1) saturate(3.5) hue-rotate(-8deg) brightness(1.15)",
      },
      bring: {
        left: "/stickers/xmas/gift.svg",
        right: "/stickers/xmas/gift.svg",
        float: "/stickers/xmas/snowflake.svg",
        success: "/stickers/xmas/tree.svg",
        near: "Almost there! 🎁",
        far: "Keep going...",
        done: "Unwrapped! 🎄",
        line: "rgba(246,210,122,0.6)",
      },
      scratch: {
        cover: ["#dcefff", "#ffffff", "#cfe6fb"],
        sparkle: "rgba(170,210,255,0.9)",
        reveal: "linear-gradient(140deg, #e0243a 0%, #a50f24 45%, #0c3d2b 100%)",
        revealImage: "/stickers/xmas/tree.svg",
        revealText: "MERRY CHRISTMAS",
      },
      lock: {
        target: "/stickers/xmas/gift.svg",
        inside: "/stickers/xmas/star.svg",
        unlockedImage: "/stickers/xmas/tree.svg",
        unlockedText: "Unwrapped!",
        hint: "👆 Drag the key to the gift",
        glow: "rgba(232,184,74,0.55)",
      },
    };
  }
  if (theme.id === "newyear") {
    return {
      ...base(theme),
      title: "#f5c451",
      text: "#f4f1ff",
      muted: "rgba(244,241,255,0.78)",
      accent: "#ff5fa2",
      panel: "rgba(255,255,255,0.07)",
      panelBorder: "rgba(245,196,81,0.3)",
      find: {
        item: "/stickers/xmas/star.svg",
        found: "You found the shining star! ✨",
        winFilter: "brightness(1.25) drop-shadow(0 0 12px rgba(245,196,81,0.9))",
      },
      bring: {
        left: "/stickers/ny/champagne.svg",
        right: "/stickers/ny/cheers.svg",
        float: "/stickers/ny/glitter.svg",
        success: "/stickers/ny/fireworks.svg",
        near: "Almost there! 🥂",
        far: "Keep going...",
        done: "Cheers to the new year! 🎆",
        line: "rgba(245,196,81,0.6)",
      },
      scratch: {
        cover: ["#f7d77c", "#fff1c4", "#e6b84a"],
        sparkle: "rgba(255,255,255,0.95)",
        reveal: "linear-gradient(140deg, #e83e8c 0%, #7c4dff 60%, #110d36 100%)",
        revealImage: "/stickers/ny/number-2027.svg",
        revealText: "HAPPY NEW YEAR",
      },
      lock: {
        target: "/stickers/ny/clock.svg",
        inside: "/stickers/ny/sparkler.svg",
        unlockedImage: "/stickers/ny/fireworks.svg",
        unlockedText: "Happy New Year!",
        hint: "👆 Drag the key to the clock",
        glow: "rgba(245,196,81,0.5)",
      },
    };
  }
  return undefined;
}
