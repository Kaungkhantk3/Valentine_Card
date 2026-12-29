// New Year theme. Backgrounds are generated SVGs in
// public/templates-generated/ (1080x1920, self-contained, no fonts/external refs).

import { DISPLAY_STACKS, FONT_STACKS } from "./fonts";
import { frame, seasonalStickers } from "./seasonal";
import type { Theme, ThemeTemplate } from "./types";

const templates: ThemeTemplate[] = [
  {
    id: "ny-midnight",
    name: "Midnight Glam",
    backgroundSrc: "/templates-generated/ny-midnight.svg",
    frames: [frame(170, 560, 740, 740)],
    defaultShape: "square",
    textArea: { x: 120, y: 1440, w: 840, h: 240 },
  },
  {
    id: "ny-countdown",
    name: "Countdown Clock",
    backgroundSrc: "/templates-generated/ny-countdown.svg",
    frames: [frame(220, 540, 640, 640)],
    defaultShape: "circle",
    textArea: { x: 120, y: 1450, w: 840, h: 300 },
  },
  {
    id: "ny-trio",
    name: "Party Trio",
    backgroundSrc: "/templates-generated/ny-trio.svg",
    frames: [
      frame(240, 300, 600, 600),
      frame(100, 1030, 400, 400),
      frame(580, 1030, 400, 400),
    ],
    defaultShape: "square",
    frameRotations: [0, -5, 5],
    textArea: { x: 120, y: 1550, w: 840, h: 250 },
  },
  {
    id: "ny-fireworks",
    name: "Fireworks Sky",
    backgroundSrc: "/templates-generated/ny-fireworks.svg",
    frames: [], // free placement
    textArea: { x: 100, y: 1180, w: 880, h: 320 },
  },
];

const stickers = seasonalStickers("ny", [
  ["fireworks", "Fireworks"],
  ["champagne", "Champagne"],
  ["clock", "Clock"],
  ["balloon", "Balloons"],
  ["confetti", "Confetti"],
  ["party-hat", "Party Hat"],
  ["sparkler", "Sparkler"],
  ["number-2027", "2027"],
  ["star", "Shooting Star"],
  ["glitter", "Glitter"],
  ["cheers", "Cheers"],
  ["countdown", "Countdown"],
]);

export const newyear: Theme = {
  id: "newyear",
  name: "New Year",
  emoji: "🎆",
  palette: {
    bg: "#110d36",
    primary: "#f5c451",
    accent: "#ff5fa2",
    text: "#f4f1ff",
    gradient: "linear-gradient(135deg, #e83e8c 0%, #7c4dff 100%)",
  },
  fonts: {
    display: DISPLAY_STACKS.newyear,
    body: FONT_STACKS.modern,
    handwritten: FONT_STACKS.cursive,
  },
  templates,
  defaultTemplateId: "ny-midnight",
  stickers,
  copy: {
    appName: "New Year Card Studio",
    homeTitle: "New Year Card Studio",
    homeSubtitle:
      "Ring in 2027 with a sparkling photo card. Add your photos, stickers and a countdown surprise.",
    cta: "Make a New Year Card",
    defaultMessage: "Happy New Year!",
    defaultTextColor: "#F5C451",
    defaultTextStyle: "classic",
    shareText: "I made you a New Year card 🎆 Open it here:",
    revealHint: {
      findHeart: "Find the one shining star to open your card",
      bringTogether: "Clink the two glasses together to celebrate",
      scratchCard: "Scratch the glitter to reveal your card",
      breakHeart: "Drag the key to the clock to start the new year",
    },
  },
  particles: {
    kind: "fireworks",
    colors: ["#f5c451", "#ff5fa2", "#5fd4ff", "#b38cff", "#ffffff"],
  },
  revealSkin: {
    targetEmoji: "⭐",
    labels: {
      findHeart: "Find the Shining Star",
      bringTogether: "Clink the Glasses",
      scratchCard: "Scratch the Glitter",
      breakHeart: "Unlock Midnight",
    },
  },
  revealTypes: ["findHeart", "bringTogether", "scratchCard", "breakHeart"],
  ogImage: "/og/newyear.png",
};
