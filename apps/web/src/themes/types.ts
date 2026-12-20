// Theme model shared by every seasonal skin (valentine / christmas / newyear).
// Templates and stickers reuse the editor's own types so a theme's lists can
// be passed straight to the existing editor + renderers.

import type { Template } from "../pages/create/templates";
import type { StickerDef } from "../pages/create/stickers";
import type { RevealType } from "../pages/reveal/types";
import type { CardTextStyle } from "../lib/card";

/** Mirrors THEME_IDS in apps/api/src/lib/validation.ts. */
export const THEME_IDS = ["valentine", "christmas", "newyear"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type ParticleKind = "hearts" | "snow" | "confetti" | "fireworks";

/** Rectangle in 1080x1920 export space. */
export type TemplateRect = { x: number; y: number; w: number; h: number };

/**
 * A theme template: the editor's Template plus optional hints.
 * `textArea` is the region of the background that is left clear for text
 * (editors may place the default message there).
 */
export type ThemeTemplate = Template & {
  textArea?: TemplateRect;
};

export type ThemePalette = {
  /** Page background (solid). */
  bg: string;
  primary: string;
  accent: string;
  /** Body text on `bg`. */
  text: string;
  /** CSS gradient for hero areas / buttons. */
  gradient: string;
};

/** CSS font-family stacks (self-hosted via @fontsource, see fonts.ts). */
export type ThemeFonts = {
  display: string;
  body: string;
  handwritten?: string;
};

export type ThemeCopy = {
  appName: string;
  homeTitle: string;
  homeSubtitle: string;
  cta: string;
  defaultMessage: string;
  /** Default colour / style for the first text layer on this theme. */
  defaultTextColor: string;
  defaultTextStyle: CardTextStyle;
  /** Text passed to navigator.share / social intents. */
  shareText: string;
  /** Hint shown to the receiver for each reveal mechanism. */
  revealHint: Record<RevealType, string>;
};

export type RevealSkin = {
  /** Emoji used for the reveal target (e.g. the "real heart"). */
  targetEmoji?: string;
  /** Override the reveal names shown in the selector. */
  labels?: Partial<Record<RevealType, string>>;
};

export type Theme = {
  id: ThemeId;
  name: string;
  emoji: string;
  palette: ThemePalette;
  fonts: ThemeFonts;
  templates: ThemeTemplate[];
  defaultTemplateId: string;
  stickers: StickerDef[];
  copy: ThemeCopy;
  particles: { kind: ParticleKind; colors: string[] };
  revealSkin: RevealSkin;
  revealTypes: RevealType[];
  /** Same-origin 1200x630 social preview image. */
  ogImage: string;
};
