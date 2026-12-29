// Theme registry. Pure data + helpers (no React) so it can also be imported
// from node scripts (scripts/check-themes.ts).
//
// React pieces live in their own modules:
//   import { ThemeProvider } from "../themes/ThemeProvider";
//   import { useTheme } from "../themes/useTheme";
//   import { ParticleLayer } from "../themes/ParticleLayer";

import { valentine } from "./valentine";
import { christmas } from "./christmas";
import { newyear } from "./newyear";
import { THEME_IDS, type Theme, type ThemeId, type ThemeTemplate } from "./types";
import type { StickerDef } from "../pages/create/stickers";

export * from "./types";
export {
  FONT_FAMILIES,
  FONT_STACKS,
  DISPLAY_STACKS,
  fontStackFor,
  ensureThemeFonts,
  ensureTextStyleFonts,
} from "./fonts";

export const THEMES: Record<ThemeId, Theme> = { valentine, christmas, newyear };
export const THEME_LIST: Theme[] = THEME_IDS.map((id) => THEMES[id]);
export const DEFAULT_THEME_ID: ThemeId = "valentine";

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && (THEME_IDS as readonly string[]).includes(v);
}

/** Theme by id; unknown / missing ids fall back to valentine. */
export function getTheme(id: string | null | undefined): Theme {
  return isThemeId(id) ? THEMES[id] : THEMES[DEFAULT_THEME_ID];
}

/**
 * Theme implied by a templateId: "xmas-*" -> christmas, "ny-*" -> newyear,
 * everything else (t1..t8, "val-*", "custom", unknown) -> valentine.
 * Prefer the card's own themeId when present (custom backgrounds can be any theme).
 */
export function themeFromTemplateId(templateId: string | null | undefined): Theme {
  if (templateId?.startsWith("xmas-")) return christmas;
  if (templateId?.startsWith("ny-")) return newyear;
  return valentine;
}

/** Resolve a card's theme: explicit themeId wins, else infer from templateId. */
export function themeForCard(card: {
  themeId?: string | null;
  templateId?: string | null;
}): Theme {
  return isThemeId(card.themeId) ? THEMES[card.themeId] : themeFromTemplateId(card.templateId);
}

const TEMPLATE_INDEX = new Map<string, ThemeTemplate>();
const STICKER_INDEX = new Map<string, StickerDef>();
for (const t of THEME_LIST) {
  for (const tpl of t.templates) TEMPLATE_INDEX.set(tpl.id, tpl);
  for (const s of t.stickers) STICKER_INDEX.set(s.id, s);
}

/** Look up a template across all themes (undefined for "custom" / unknown). */
export function findTemplate(templateId: string | null | undefined): ThemeTemplate | undefined {
  return templateId ? TEMPLATE_INDEX.get(templateId) : undefined;
}

/** Look up a sticker across all themes by its (namespaced) id. */
export function findSticker(stickerId: string | null | undefined): StickerDef | undefined {
  return stickerId ? STICKER_INDEX.get(stickerId) : undefined;
}
