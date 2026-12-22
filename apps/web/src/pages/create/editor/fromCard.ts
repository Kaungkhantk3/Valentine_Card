// [wp4] Reply flow: build an editor doc from a published (public) card.
// Photos stay REMOTE (their URLs are reused, nothing is re-uploaded); a
// custom background is not copied (the server never copies bgUrl), so such a
// reply starts on the theme's first template.

import {
  getPhotoForFrame,
  stickerSrc,
  type Card,
  type CardPhoto,
} from "../../../lib/card";
import { safeUrl } from "../../../lib/safeUrl";
import { findTemplate, themeForCard } from "../../../themes";
import { SHAPE_ORDER } from "../constants";
import type { ShapeId } from "../shapes";
import type { StickerLayer, TextLayer } from "../types";
import { retemplate } from "./actions";
import {
  CUSTOM_ID,
  MAIN_TEXT_ID,
  MAX_STICKERS,
  MAX_TEXT_LAYERS,
  autoTextY,
  isRevealType,
  toEditorTextStyle,
  uid,
  type EditorDoc,
  type EditorPhoto,
} from "./model";

const num = (v: unknown, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : d;

function cardPhotos(card: Card): CardPhoto[] {
  if (card.photos?.length) return card.photos;
  const legacy = getPhotoForFrame(card, 0);
  return legacy ? [legacy] : [];
}

export function docFromCard(card: Card): EditorDoc {
  const theme = themeForCard(card);
  const custom = card.templateId === CUSTOM_ID;
  // custom parents: keep their free-placement offsets for now, then
  // retemplate onto the theme's first template (resets photo placement)
  const templateId = custom
    ? CUSTOM_ID
    : findTemplate(card.templateId)
      ? card.templateId
      : theme.defaultTemplateId;

  const photos: Record<number, EditorPhoto> = {};
  for (const p of cardPhotos(card)) {
    const url = safeUrl(p.url);
    if (!url || !Number.isInteger(p.frameIndex) || p.frameIndex < 0) continue;
    if (photos[p.frameIndex]) continue;
    photos[p.frameIndex] = {
      id: uid("ph"),
      remoteUrl: url,
      previewUrl: url,
      x: num(p.x, 0),
      y: num(p.y, 0),
      scale: num(p.scale, 1),
      rotate: num(p.rotate, 0),
      shape: (SHAPE_ORDER as string[]).includes(p.shape) ? (p.shape as ShapeId) : "heart",
      fit: p.fit === "contain" ? "contain" : "cover",
      // natural size is unknown for remote photos; only used to choose fit
      iw: 1000,
      ih: 1000,
    };
  }

  const stickers: StickerLayer[] = [];
  for (const s of (card.stickers ?? []).slice().sort((a, b) => a.z - b.z)) {
    const src = stickerSrc(s);
    if (!src || stickers.length >= MAX_STICKERS) continue;
    stickers.push({
      id: uid("st"),
      stickerId: s.stickerId,
      src,
      x: num(s.x, 0),
      y: num(s.y, 0),
      scale: num(s.scale, 1),
      rotate: num(s.rotate, 0),
      z: stickers.length + 1,
    });
  }

  const message = card.message ?? "";
  const layers = (card.textLayers ?? []).slice().sort((a, b) => a.z - b.z);
  const mainAt = layers.findIndex((t) => t.content === message);
  const textLayers: TextLayer[] = [];
  layers.forEach((t, i) => {
    if (textLayers.length >= MAX_TEXT_LAYERS) return;
    textLayers.push({
      id: i === mainAt ? MAIN_TEXT_ID : uid("txt"),
      content: t.content ?? "",
      style: toEditorTextStyle(t.style),
      color: typeof t.color === "string" ? t.color : theme.copy.defaultTextColor,
      x: num(t.x, 0),
      y: num(t.y, 0),
      scale: num(t.scale, 1),
      rotate: num(t.rotate, 0),
      z: 0,
    });
  });
  if (mainAt < 0 || mainAt >= textLayers.length) {
    // legacy cards: the message is not a text layer
    if (textLayers.length >= MAX_TEXT_LAYERS) textLayers.pop();
    textLayers.unshift({
      id: MAIN_TEXT_ID,
      content: message,
      style: toEditorTextStyle(card.textStyle ?? theme.copy.defaultTextStyle),
      color: card.textColor ?? theme.copy.defaultTextColor,
      x: 0,
      y: autoTextY(custom ? theme.defaultTemplateId : templateId),
      scale: 1,
      rotate: 0,
      z: 0,
    });
  }
  textLayers.forEach((t, i) => (t.z = i));

  const doc: EditorDoc = {
    themeId: theme.id,
    templateId,
    photos,
    stickers,
    textLayers,
    revealType: isRevealType(card.revealType) ? card.revealType : undefined,
    bg: null,
  };
  return custom ? retemplate(doc, theme.defaultTemplateId) : doc;
}
