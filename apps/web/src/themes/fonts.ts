// Self-hosted font families (files come from @fontsource, imported in
// src/index.css so they are available on every page) and helpers for the
// canvas renderer, which must wait for a face to load before drawing text.

import type { CardTextStyle } from "../lib/card";
import type { Theme } from "./types";

export const FONT_FAMILIES = {
  pacifico: '"Pacifico"',
  dancing: '"Dancing Script"',
  poppins: '"Poppins"',
  playfair: '"Playfair Display"',
  christmas: '"Mountains of Christmas"',
} as const;

/**
 * CSS font-family stack per card text style. Same stacks as the .font-*
 * classes in src/index.css — use these for canvas `ctx.font`.
 */
export const FONT_STACKS: Record<CardTextStyle, string> = {
  handwritten: `${FONT_FAMILIES.pacifico}, cursive`,
  cursive: `${FONT_FAMILIES.dancing}, cursive`,
  elegant: `${FONT_FAMILIES.dancing}, cursive`,
  modern: `${FONT_FAMILIES.poppins}, ui-sans-serif, system-ui, sans-serif`,
  classic: `${FONT_FAMILIES.playfair}, ui-serif, Georgia, serif`,
};

/** Display stacks used by seasonal themes. */
export const DISPLAY_STACKS = {
  christmas: `${FONT_FAMILIES.christmas}, ${FONT_STACKS.handwritten}`,
  newyear: `${FONT_FAMILIES.playfair}, ui-serif, Georgia, serif`,
} as const;

export function fontStackFor(style: string | undefined | null): string {
  return FONT_STACKS[(style ?? "modern") as CardTextStyle] ?? FONT_STACKS.modern;
}

async function loadStacks(stacks: string[], weights: number[]): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const jobs: Promise<unknown>[] = [];
  for (const stack of new Set(stacks)) {
    for (const w of weights) {
      jobs.push(document.fonts.load(`${w} 48px ${stack}`).catch(() => undefined));
    }
  }
  await Promise.all(jobs);
}

/**
 * Load the theme's display/body/handwritten faces (and optionally the faces
 * for the given text styles) so canvas text draws with the real font.
 * Never rejects.
 */
export async function ensureThemeFonts(
  theme: Theme,
  styles: Array<string | undefined | null> = [],
): Promise<void> {
  const stacks = [theme.fonts.display, theme.fonts.body];
  if (theme.fonts.handwritten) stacks.push(theme.fonts.handwritten);
  for (const s of styles) stacks.push(fontStackFor(s));
  await loadStacks(stacks, [400, 700]);
}

/** Load the faces for a set of card text styles (canvas renderer helper). */
export async function ensureTextStyleFonts(
  styles: Array<string | undefined | null>,
  weight = 700,
): Promise<void> {
  await loadStacks(styles.map(fontStackFor), [weight]);
}
