// Christmas theme. Backgrounds are generated SVGs in
// public/templates-generated/ (1080x1920, self-contained, no fonts/external refs).

import { DISPLAY_STACKS, FONT_STACKS } from "./fonts";
import { frame, seasonalStickers } from "./seasonal";
import type { Theme, ThemeTemplate } from "./types";

const templates: ThemeTemplate[] = [
  {
    id: "xmas-cozy",
    name: "Cozy Frame",
    backgroundSrc: "/templates-generated/xmas-cozy.svg",
    frames: [frame(170, 470, 740, 740)],
    defaultShape: "square",
    textArea: { x: 120, y: 1370, w: 840, h: 300 },
  },
  {
    id: "xmas-polaroids",
    name: "Polaroid Lights",
    backgroundSrc: "/templates-generated/xmas-polaroids.svg",
    frames: [frame(110, 400, 500, 500), frame(470, 1000, 500, 500)],
    defaultShape: "square",
    frameRotations: [-6, 5],
    textArea: { x: 80, y: 1690, w: 920, h: 200 },
  },
  {
    id: "xmas-bauble",
    name: "Ornament",
    backgroundSrc: "/templates-generated/xmas-bauble.svg",
    frames: [frame(220, 540, 640, 640)],
    defaultShape: "circle",
    textArea: { x: 120, y: 1400, w: 840, h: 330 },
  },
  {
    id: "xmas-snowy-night",
    name: "Snowy Night",
    backgroundSrc: "/templates-generated/xmas-snowy-night.svg",
    frames: [], // free placement
    textArea: { x: 100, y: 700, w: 880, h: 500 },
  },
];

const stickers = seasonalStickers("xmas", [
  ["tree", "Tree"],
  ["ornament", "Ornament"],
  ["star", "Star"],
  ["gift", "Gift"],
  ["candy-cane", "Candy Cane"],
  ["snowflake", "Snowflake"],
  ["santa-hat", "Santa Hat"],
  ["bell", "Bell"],
  ["wreath", "Wreath"],
  ["snowman", "Snowman"],
  ["reindeer", "Reindeer"],
  ["stocking", "Stocking"],
]);

export const christmas: Theme = {
  id: "christmas",
  name: "Christmas",
  emoji: "🎄",
  palette: {
    bg: "#0c3d2b",
    // gold reads on the deep green; red is the CTA gradient
    primary: "#e8b84a",
    accent: "#e0243a",
    text: "#fdf8ee",
    gradient: "linear-gradient(135deg, #e0243a 0%, #a50f24 100%)",
  },
  fonts: {
    display: DISPLAY_STACKS.christmas,
    body: FONT_STACKS.modern,
    handwritten: FONT_STACKS.handwritten,
  },
  templates,
  defaultTemplateId: "xmas-cozy",
  stickers,
  copy: {
    appName: "Christmas Card Studio",
    homeTitle: "Christmas Card Studio",
    homeSubtitle:
      "Make a festive photo card in seconds. Add stickers, a message and a little surprise to unwrap.",
    cta: "Make a Christmas Card",
    defaultMessage: "Merry Christmas!",
    defaultTextColor: "#FFF4D6",
    defaultTextStyle: "handwritten",
    shareText: "I made you a Christmas card 🎄 Unwrap it here:",
    revealHint: {
      findHeart: "Find the one golden ornament to open your card",
      bringTogether: "Bring the two presents together to unwrap it",
      scratchCard: "Scratch away the frost to see your card",
      breakHeart: "Drag the key to the gift box to open it",
    },
  },
  particles: {
    kind: "snow",
    colors: ["#ffffff", "#e6f4ff", "#fdf3d0"],
  },
  revealSkin: {
    targetEmoji: "🎁",
    labels: {
      findHeart: "Find the Golden Ornament",
      bringTogether: "Bring the Gifts Together",
      scratchCard: "Scratch the Frost",
      breakHeart: "Unlock the Gift",
    },
  },
  revealTypes: ["findHeart", "bringTogether", "scratchCard", "breakHeart"],
  ogImage: "/og/christmas.png",
};
