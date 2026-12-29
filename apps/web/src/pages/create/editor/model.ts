// [wp3] Editor document model + per-layer geometry.
//
// The stored/sent data semantics are NOT changed (see lib/card.ts and
// lib/renderCard.ts). The editor works in "card px": the 320 x 568.9 preview
// card that CardRenderer uses, with the origin at the card centre. Each layer
// kind converts between its stored units and card px here, in ONE place:
//   - stickers / text: x,y in 1080 units          -> card px = x / F
//   - frame photos:    x,y in preview px          -> card px = x (offset from frame centre)
//   - free photos:     x,y rendered at x * F px   -> card px = x * F (renderer quirk, kept)
// where F = 1080 / 320 = 3.375.

import {
  CUSTOM_TEMPLATE_ID,
  PREVIEW_FACTOR,
  PREVIEW_W,
  getTemplate,
} from "../../../lib/card";
// [wp4] templates now come from the theme registry (see getTpl)
// import { templates, type Template } from "../templates";
import type { Template } from "../templates";
import {
  DEFAULT_THEME_ID,
  findTemplate,
  getTheme,
  type ThemeId,
  type ThemeTemplate,
} from "../../../themes";
import type { PhotoState, StickerLayer, TextLayer, TextStyle } from "../types";
import type { RevealType } from "../../reveal/types";
import { MAX_PHOTOS } from "../constants";

export const F = PREVIEW_FACTOR;
export const CARD_W = PREVIEW_W; // 320
export const CARD_H = (PREVIEW_W * 16) / 9; // 568.9
export const STICKER_PX = 110;
export const FREE_PHOTO_PX = 200;
export const MAX_STICKERS = 20; // API limit
export const MAX_TEXT_LAYERS = 5;
export const MAIN_TEXT_ID = "msg_main";

export const REVEAL_TYPES: RevealType[] = [
  "findHeart",
  "bringTogether",
  "scratchCard",
  "breakHeart",
];

export function isRevealType(v: unknown): v is RevealType {
  return typeof v === "string" && (REVEAL_TYPES as string[]).includes(v);
}

// [wp4] replaced: photos may now be remote (reply flow: the parent card's
// already-uploaded photos are reused, never re-uploaded)
// export type EditorPhoto = PhotoState & { id: string };
/**
 * A photo in the editor. Local photos carry their (downscaled) `file`;
 * remote photos (copied from a card being replied to) carry `remoteUrl`
 * instead, and `previewUrl` is that same URL.
 */
export type EditorPhoto = Omit<PhotoState, "file"> & {
  id: string;
  file?: File;
  remoteUrl?: string;
};

/** [wp4] Placement of the user's image inside the 9:16 crop window. */
export type BgCrop = {
  /** "cover": fills the card; "fit": whole image over a blurred copy */
  mode: "cover" | "fit";
  /** >= 1, relative to the mode's base scale */
  zoom: number;
  /** offset of the image centre from the card centre, 1080x1920 units */
  x: number;
  y: number;
};

/**
 * [wp4] A user-uploaded background (templateId "custom"): the baked
 * 1080x1920 JPEG plus the original source (kept to re-crop).
 */
export type EditorBg = {
  /** id of the baked JPEG (draft blob key + upload cache key) */
  id: string;
  // file: File; // [owner] optional: an edited card's background stays remote
  file?: File;
  previewUrl: string;
  /**
   * [owner] Editing a published card: its background is already on the
   * server and is reused as is (never re-uploaded). The stored placement is
   * written back unchanged.
   */
  remoteUrl?: string;
  remotePlacement?: { x: number; y: number; scale: number };
  /** draft blob key of the original (decoded, <= 2160px) source image */
  srcId: string;
  crop: BgCrop;
  /** text colour that reads on the bottom third (sampled when baking) */
  textColor: string;
};

export type EditorDoc = {
  // [wp4] seasonal theme of the card
  themeId: ThemeId;
  templateId: string;
  photos: Record<number, EditorPhoto>;
  stickers: StickerLayer[];
  textLayers: TextLayer[];
  revealType?: RevealType;
  // [wp4] custom background, used when templateId === "custom" (kept, but
  // unused, while another template is picked so switching back restores it)
  bg?: EditorBg | null;
};

export const CUSTOM_ID = CUSTOM_TEMPLATE_ID;

/** [wp4] True when the card uses the user's own background. */
export function isCustomBg(doc: Pick<EditorDoc, "templateId" | "bg">): boolean {
  return doc.templateId === CUSTOM_ID && !!doc.bg;
}

/** [wp4] Background image src for the stage. */
export function backgroundSrc(doc: EditorDoc): string {
  if (doc.templateId === CUSTOM_ID) return doc.bg?.previewUrl ?? "";
  return getTpl(doc.templateId).backgroundSrc;
}

/** [wp4] Card text styles the editor offers ("cursive" renders like "elegant"). */
export function toEditorTextStyle(s: string | null | undefined): TextStyle {
  if (s === "cursive") return "elegant";
  return s === "handwritten" || s === "classic" || s === "elegant"
    ? s
    : "modern";
}

/**
 * [wp4] Default y (1080 units, from the card centre) of the main message on
 * a template: the centre of its clear text area, the bottom third for custom
 * backgrounds, else the centre (valentine templates: unchanged, 0).
 */
export function autoTextY(templateId: string): number {
  if (templateId === CUSTOM_ID) return 640; // centre of the bottom third
  const ta = (findTemplate(templateId) as ThemeTemplate | undefined)?.textArea;
  return ta ? Math.round(ta.y + ta.h / 2 - 960) : 0;
}

export type Xform = { x: number; y: number; scale: number; rotate: number };

export type LayerKind = "photo" | "sticker" | "text";
export type LayerKey = string; // `${kind}:${id}`

export function layerKey(kind: LayerKind, id: string | number): LayerKey {
  return `${kind}:${id}`;
}

export function parseKey(key: LayerKey): { kind: LayerKind; id: string } {
  const i = key.indexOf(":");
  return { kind: key.slice(0, i) as LayerKind, id: key.slice(i + 1) };
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

// [wp4] replaced: theme templates (xmas-*, ny-*) + "custom" (free placement)
// export function getTpl(templateId: string): Template {
//   return templates[templateId] ?? templates.t1;
// }
const CUSTOM_TPL: Template = {
  id: CUSTOM_TEMPLATE_ID,
  name: "Your background",
  backgroundSrc: "",
  frames: [],
};

export function getTpl(templateId: string): Template {
  if (templateId === CUSTOM_TEMPLATE_ID) return CUSTOM_TPL;
  return findTemplate(templateId) ?? getTemplate(templateId);
}

export function isFreePlacement(tpl: Template): boolean {
  return (tpl.frames?.length ?? 0) === 0;
}

/** Number of photo slots for a template (frames, or MAX_PHOTOS for free placement). */
export function slotCount(tpl: Template): number {
  return isFreePlacement(tpl) ? MAX_PHOTOS : (tpl.frames?.length ?? 0);
}

/** Photos that are shown (and uploaded) for the current template. */
export function visiblePhotoEntries(
  doc: EditorDoc,
): Array<[number, EditorPhoto]> {
  const n = slotCount(getTpl(doc.templateId));
  return Object.entries(doc.photos)
    .map(([k, v]) => [Number(k), v] as [number, EditorPhoto])
    .filter(([i]) => i < n)
    .sort((a, b) => a[0] - b[0]);
}

export function hiddenPhotoCount(doc: EditorDoc): number {
  return Object.keys(doc.photos).length - visiblePhotoEntries(doc).length;
}

// [wp4] the starting card now depends on the theme (valentine: unchanged —
// t1, "modern", #FF3B8E, centred)
export function createInitialDoc(
  defaultMessage: string,
  themeId: ThemeId = DEFAULT_THEME_ID,
): EditorDoc {
  // const first = Object.values(templates)[0];
  const theme = getTheme(themeId);
  const templateId = theme.defaultTemplateId;
  return {
    themeId: theme.id,
    // templateId: first?.id ?? "t1",
    templateId,
    photos: {},
    stickers: [],
    textLayers: [
      {
        id: MAIN_TEXT_ID,
        content: defaultMessage,
        // style: "modern",
        // color: "#FF3B8E",
        style: toEditorTextStyle(theme.copy.defaultTextStyle),
        color: theme.copy.defaultTextColor,
        x: 0,
        // y: 0,
        y: autoTextY(templateId),
        scale: 1,
        rotate: 0,
        z: 0,
      },
    ],
    revealType: undefined,
  };
}

/** True when the doc is the untouched starting card (nothing worth saving). */
export function isPristine(doc: EditorDoc, defaultMessage: string): boolean {
  const init = createInitialDoc(defaultMessage, doc.themeId);
  return (
    JSON.stringify({ ...doc, photos: Object.keys(doc.photos) }) ===
    JSON.stringify({ ...init, photos: [] })
  );
}

export function layerExists(doc: EditorDoc, key: LayerKey): boolean {
  const { kind, id } = parseKey(key);
  if (kind === "photo") {
    return visiblePhotoEntries(doc).some(([i]) => String(i) === id);
  }
  if (kind === "sticker") return doc.stickers.some((s) => s.id === id);
  return doc.textLayers.some((t) => t.id === id);
}

export function getXform(doc: EditorDoc, key: LayerKey): Xform | null {
  const { kind, id } = parseKey(key);
  const src =
    kind === "photo"
      ? doc.photos[Number(id)]
      : kind === "sticker"
        ? doc.stickers.find((s) => s.id === id)
        : doc.textLayers.find((t) => t.id === id);
  if (!src) return null;
  return { x: src.x, y: src.y, scale: src.scale, rotate: src.rotate };
}

/** Layers in visual (paint) order, bottom first, as the renderer stacks them. */
export function layerOrder(doc: EditorDoc): LayerKey[] {
  const photos = visiblePhotoEntries(doc).map(([i]) => layerKey("photo", i));
  const stickers = doc.stickers
    .slice()
    .sort((a, b) => a.z - b.z)
    .map((s) => layerKey("sticker", s.id));
  const texts = doc.textLayers
    .filter((t) => t.content.trim().length > 0 || t.id === MAIN_TEXT_ID)
    .slice()
    .sort((a, b) => a.z - b.z)
    .map((t) => layerKey("text", t.id));
  return [...photos, ...stickers, ...texts];
}

export function describeLayer(doc: EditorDoc, key: LayerKey): string {
  const { kind, id } = parseKey(key);
  if (kind === "photo") return `Photo ${Number(id) + 1}`;
  if (kind === "sticker") {
    const s = doc.stickers.find((x) => x.id === id);
    return `Sticker ${s?.stickerId ?? ""}`.trim();
  }
  const t = doc.textLayers.find((x) => x.id === id);
  const c = (t?.content ?? "").trim();
  return `Text "${c.length > 24 ? `${c.slice(0, 24)}…` : c}"`;
}

// ---------------------------------------------------------------------------
// Geometry (card px, origin = card centre)
// ---------------------------------------------------------------------------

export type LayerGeom = {
  /** stored units per card px */
  units: number;
  /** card-px position of the layer centre when x = y = 0 */
  origin: { x: number; y: number };
  minScale: number;
  maxScale: number;
  /** max |offset| from origin in card px (keeps layers reachable) */
  bound: { x: number; y: number };
};

export function frameCentre(tpl: Template, i: number): { x: number; y: number } {
  const fr = tpl.frames?.[i];
  if (!fr) return { x: 0, y: 0 };
  return {
    x: (fr.x + fr.w / 2) / F - CARD_W / 2,
    y: (fr.y + fr.h / 2) / F - CARD_H / 2,
  };
}

export function geomFor(doc: EditorDoc, key: LayerKey): LayerGeom {
  const { kind, id } = parseKey(key);
  const cardBound = { x: CARD_W / 2, y: CARD_H / 2 };
  if (kind === "photo") {
    const tpl = getTpl(doc.templateId);
    if (isFreePlacement(tpl)) {
      return {
        units: 1 / F,
        origin: { x: 0, y: 0 },
        minScale: 0.3,
        maxScale: 2.5,
        bound: cardBound,
      };
    }
    const fr = tpl.frames?.[Number(id)];
    return {
      units: 1,
      origin: frameCentre(tpl, Number(id)),
      minScale: 0.3,
      maxScale: 2.5,
      bound: { x: (fr?.w ?? 0) / F, y: (fr?.h ?? 0) / F },
    };
  }
  return {
    units: F,
    origin: { x: 0, y: 0 },
    minScale: 0.3,
    maxScale: 3,
    bound: cardBound,
  };
}

export function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

export function normalizeDeg(d: number): number {
  let r = ((d + 180) % 360 + 360) % 360 - 180;
  if (r === -180) r = 180;
  return r;
}

export function clampXform(t: Xform, g: LayerGeom): Xform {
  return {
    x: clamp(t.x, -g.bound.x * g.units, g.bound.x * g.units),
    y: clamp(t.y, -g.bound.y * g.units, g.bound.y * g.units),
    scale: clamp(t.scale, g.minScale, g.maxScale),
    rotate: t.rotate,
  };
}

/** CSS transform for HTML layers (stickers, text, free photos) — same as CardRenderer. */
export function htmlLayerCss(t: Xform, g: LayerGeom): string {
  return `translate(calc(-50% + ${t.x / g.units}px), calc(-50% + ${
    t.y / g.units
  }px)) rotate(${t.rotate}deg) scale(${t.scale})`;
}

/** CSS transform for frame photos (<image> in the 1080x1920 SVG). */
export function framePhotoCss(t: Xform): string {
  return `translate(${t.x * F}px, ${t.y * F}px) rotate(${t.rotate}deg) scale(${t.scale})`;
}
