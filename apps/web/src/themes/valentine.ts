// Valentine theme: wraps the ORIGINAL editor exports by reference so the
// existing valentine experience is unchanged (checked by scripts/check-themes.ts).

import { templates } from "../pages/create/templates";
import { STICKERS } from "../pages/create/stickers";
import { FONT_STACKS } from "./fonts";
import type { Theme } from "./types";

export const valentine: Theme = {
  id: "valentine",
  name: "Valentine's Day",
  emoji: "💘",
  palette: {
    bg: "#fff5f8",
    primary: "#ec4899",
    accent: "#fb7185",
    text: "#334155",
    gradient: "linear-gradient(135deg, #db2777 0%, #fb7185 100%)",
  },
  fonts: {
    display: FONT_STACKS.handwritten,
    body: FONT_STACKS.modern,
    handwritten: FONT_STACKS.handwritten,
  },
  // Same Template objects, in templates.ts order (t1..t8, then val-*).
  templates: Object.values(templates),
  defaultTemplateId: "t1",
  stickers: STICKERS,
  copy: {
    appName: "Valentine Card Studio",
    homeTitle: "Valentine Card Studio",
    homeSubtitle:
      "Create stunning, personalized love letters & cards in seconds. Simple. Elegant. Eternal.",
    cta: "Start Designing",
    defaultMessage: "Happy Valentine's Day!",
    defaultTextColor: "#FF3B8E",
    defaultTextStyle: "modern",
    shareText: "I made you a Valentine's card 💌 Open it here:",
    revealHint: {
      findHeart: "Tap to find the one true heart among many",
      bringTogether: "Drag two hearts together to unlock the magic",
      scratchCard: "Scratch the screen to uncover your card",
      breakHeart: "Drag the key to the heart and reveal",
    },
  },
  particles: {
    kind: "hearts",
    colors: ["#f472b6", "#fb7185", "#f9a8d4", "#ef4444"],
  },
  revealSkin: {
    targetEmoji: "❤️",
    labels: {
      findHeart: "Find the Real Heart",
      bringTogether: "Bring Together",
      scratchCard: "Scratch to Reveal",
      breakHeart: "Unlock the Heart Lock",
    },
  },
  revealTypes: ["findHeart", "bringTogether", "scratchCard", "breakHeart"],
  ogImage: "/og/valentine.png",
};
