// [wp3] Editor commands built on the store. All recipes are pure.

import { useMemo } from "react";
import type { StickerLayer, TextLayer, TextStyle, FitMode } from "../types";
import type { ShapeId } from "../shapes";
import type { RevealType } from "../../reveal/types";
import { chooseFit, initialScaleForFit } from "../photo";
import { nextShape } from "../constants";
import type { EditorStore } from "./store";
import {
  F,
  MAIN_TEXT_ID,
  MAX_STICKERS,
  MAX_TEXT_LAYERS,
  clampXform,
  createInitialDoc,
  geomFor,
  getTpl,
  isFreePlacement,
  layerKey,
  normalizeDeg,
  parseKey,
  slotCount,
  uid,
  type EditorDoc,
  type EditorPhoto,
  type LayerKey,
  type Xform,
  type EditorBg,
  CUSTOM_ID,
  autoTextY,
  toEditorTextStyle,
} from "./model";
import { getTheme, type ThemeId } from "../../../themes";
import { getEditorCopy } from "./copy";

export type PreparedPhoto = {
  id: string;
  file: File;
  previewUrl: string;
  w: number;
  h: number;
};

function freeSlotOffset(i: number): { x: number; y: number } {
  // stagger free-placement photos so they don't stack (free photos render
  // at x * F card px, so 20 units ~ 67px)
  const col = (i % 3) - 1;
  const row = Math.floor(i / 3);
  return { x: col * 20, y: row * 22 - 10 };
}

function defaultPhotoXform(
  doc: EditorDoc,
  index: number,
  iw: number,
  ih: number,
): Pick<EditorPhoto, "x" | "y" | "scale" | "rotate" | "fit"> {
  const tpl = getTpl(doc.templateId);
  const fr = tpl.frames?.[index];
  const fit: FitMode = fr ? chooseFit(iw, ih, fr.w, fr.h) : "cover";
  const off = isFreePlacement(tpl) ? freeSlotOffset(index) : { x: 0, y: 0 };
  return {
    ...off,
    scale: fr ? initialScaleForFit(fit) : 1,
    rotate: tpl.frameRotations?.[index] ?? 0,
    fit,
  };
}

/** Puts photos into the preferred frame first, then the first empty slots. */
export function placePhotos(
  doc: EditorDoc,
  photos: PreparedPhoto[],
  preferred?: number,
): { doc: EditorDoc; placed: number[] } {
  const tpl = getTpl(doc.templateId);
  const n = slotCount(tpl);
  const next = { ...doc.photos };
  const placed: number[] = [];
  const order: number[] = [];
  if (preferred !== undefined && preferred < n) order.push(preferred);
  for (let i = 0; i < n; i++) if (!order.includes(i)) order.push(i);
  let qi = 0;
  for (const p of photos) {
    // the preferred slot may be replaced; others must be empty
    while (
      qi < order.length &&
      next[order[qi]] &&
      !(order[qi] === preferred && placed.length === 0)
    )
      qi++;
    if (qi >= order.length) break;
    const idx = order[qi++];
    next[idx] = {
      id: p.id,
      file: p.file,
      previewUrl: p.previewUrl,
      iw: p.w,
      ih: p.h,
      shape: (tpl.defaultShape ?? "heart") as ShapeId,
      ...defaultPhotoXform(doc, idx, p.w, p.h),
    };
    placed.push(idx);
  }
  return { doc: { ...doc, photos: next }, placed };
}

function updateLayer(
  doc: EditorDoc,
  key: LayerKey,
  patch: Partial<Xform> & Record<string, unknown>,
): EditorDoc {
  const { kind, id } = parseKey(key);
  if (kind === "photo") {
    const i = Number(id);
    const cur = doc.photos[i];
    if (!cur) return doc;
    return { ...doc, photos: { ...doc.photos, [i]: { ...cur, ...patch } } };
  }
  if (kind === "sticker") {
    return {
      ...doc,
      stickers: doc.stickers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    };
  }
  return {
    ...doc,
    textLayers: doc.textLayers.map((t) =>
      t.id === id ? { ...t, ...patch } : t,
    ),
  };
}

function renumber<T extends { z: number }>(list: T[], base: number): T[] {
  return list.map((l, i) => (l.z === base + i ? l : { ...l, z: base + i }));
}

function reorder(doc: EditorDoc, key: LayerKey, dir: 1 | -1): EditorDoc {
  const { kind, id } = parseKey(key);
  if (kind === "photo") {
    // only free-placement photos have a stacking order (by frameIndex)
    if (!isFreePlacement(getTpl(doc.templateId))) return doc;
    const idxs = Object.keys(doc.photos)
      .map(Number)
      .sort((a, b) => a - b);
    const at = idxs.indexOf(Number(id));
    const other = idxs[at + dir];
    if (at < 0 || other === undefined) return doc;
    const photos = { ...doc.photos };
    [photos[idxs[at]], photos[other]] = [photos[other], photos[idxs[at]]];
    return { ...doc, photos };
  }
  if (kind === "sticker") {
    const list = doc.stickers.slice().sort((a, b) => a.z - b.z);
    const at = list.findIndex((s) => s.id === id);
    const to = at + dir;
    if (at < 0 || to < 0 || to >= list.length) return doc;
    [list[at], list[to]] = [list[to], list[at]];
    return { ...doc, stickers: renumber(list, 1) };
  }
  const list = doc.textLayers.slice().sort((a, b) => a.z - b.z);
  const at = list.findIndex((t) => t.id === id);
  const to = at + dir;
  if (at < 0 || to < 0 || to >= list.length) return doc;
  [list[at], list[to]] = [list[to], list[at]];
  return { ...doc, textLayers: renumber(list, 0) };
}

function photoKeyById(doc: EditorDoc, id: string | undefined): LayerKey | null {
  if (!id) return null;
  const hit = Object.entries(doc.photos).find(([, p]) => p.id === id);
  return hit ? layerKey("photo", hit[0]) : null;
}

/**
 * Reorder recipe + selection that follows the moved layer (reordering free
 * photos swaps their slots, so the photo's key changes).
 */
function reorderFollowing(key: LayerKey, dir: 1 | -1) {
  let photoId: string | undefined;
  return {
    recipe: (doc: EditorDoc) => {
      const { kind, id } = parseKey(key);
      if (kind === "photo") photoId = doc.photos[Number(id)]?.id;
      return reorder(doc, key, dir);
    },
    select: (doc: EditorDoc): LayerKey | null =>
      parseKey(key).kind === "photo" ? photoKeyById(doc, photoId) : key,
  };
}

export function canReorder(
  doc: EditorDoc,
  key: LayerKey,
  dir: 1 | -1,
): boolean {
  return reorder(doc, key, dir) !== doc;
}

export function canDuplicate(doc: EditorDoc, key: LayerKey): boolean {
  const { kind } = parseKey(key);
  if (kind === "sticker") return doc.stickers.length < MAX_STICKERS;
  if (kind === "text") return doc.textLayers.length < MAX_TEXT_LAYERS;
  return false; // photos are bound to slots
}

/**
 * [wp4] Switch template (pure). Old offsets are meaningless in new frames:
 * each photo is reset to the new template's defaults (photos beyond the slot
 * count are parked, not deleted, so switching back keeps them). A main
 * message still at the old template's default height follows the new
 * template's clear text area.
 */
export function retemplate(doc: EditorDoc, templateId: string): EditorDoc {
  if (doc.templateId === templateId) return doc;
  const next: EditorDoc = { ...doc, templateId };
  const tpl = getTpl(templateId);
  const photos: EditorDoc["photos"] = {};
  for (const [k, p] of Object.entries(doc.photos)) {
    const i = Number(k);
    photos[i] = { ...p, ...defaultPhotoXform(next, i, p.iw, p.ih) };
    photos[i].shape = (tpl.defaultShape ?? p.shape) as ShapeId;
  }
  const oldY = autoTextY(doc.templateId);
  const newY = autoTextY(templateId);
  const textLayers =
    oldY === newY
      ? doc.textLayers
      : doc.textLayers.map((t) =>
          t.id === MAIN_TEXT_ID && t.x === 0 && t.y === oldY
            ? { ...t, y: newY }
            : t,
        );
  return { ...next, photos, textLayers };
}

/**
 * [wp4] Switch theme (pure). Picks the new theme's default template (a
 * custom background stays), and swaps the main message's text / colour /
 * style only where they are still the old theme's defaults. Stickers are all
 * kept: the API accepts every theme's sticker ids on any card.
 */
export function switchTheme(doc: EditorDoc, themeId: ThemeId): EditorDoc {
  if (doc.themeId === themeId) return doc;
  const from = getTheme(doc.themeId);
  const to = getTheme(themeId);
  const fromMsg = getEditorCopy(from.id).defaultMessage;
  const toMsg = getEditorCopy(to.id).defaultMessage;
  let next: EditorDoc = { ...doc, themeId: to.id };
  if (doc.templateId !== CUSTOM_ID) {
    next = retemplate(next, to.defaultTemplateId);
  }
  next = {
    ...next,
    textLayers: next.textLayers.map((t) => {
      if (t.id !== MAIN_TEXT_ID) return t;
      const fromStyle = toEditorTextStyle(from.copy.defaultTextStyle);
      return {
        ...t,
        content: t.content === fromMsg ? toMsg : t.content,
        color:
          t.color.toLowerCase() === from.copy.defaultTextColor.toLowerCase()
            ? to.copy.defaultTextColor
            : t.color,
        style:
          t.style === fromStyle
            ? toEditorTextStyle(to.copy.defaultTextStyle)
            : t.style,
      };
    }),
  };
  return next;
}

export function useEditorActions(store: EditorStore) {
  const { apply, select, undo, redo, load } = store;
  return useMemo(() => {
    const actions = {
      undo,
      redo,
      select,
      load,

      // [wp4] keeps the theme
      reset(defaultMessage: string, themeId?: ThemeId) {
        // apply(() => createInitialDoc(defaultMessage), { select: null });
        apply((doc) => createInitialDoc(defaultMessage, themeId ?? doc.themeId), {
          select: null,
        });
      },

      setTheme(themeId: ThemeId) {
        apply((doc) => switchTheme(doc, themeId), { select: null });
      },

      /**
       * [wp4] Use (or update) the user's own background: templateId
       * "custom", free placement. The main message moves to the bottom third
       * (if still at its default spot) and takes the sampled readable colour
       * (if its colour is still a default one).
       */
      setCustomBg(bg: EditorBg) {
        apply(
          (doc) => {
            const prev = doc.bg;
            const next = retemplate(doc, CUSTOM_ID);
            const themeColor = getTheme(doc.themeId).copy.defaultTextColor;
            const auto = (c: string) =>
              c.toLowerCase() === themeColor.toLowerCase() ||
              (!!prev && c.toLowerCase() === prev.textColor.toLowerCase());
            return {
              ...next,
              bg,
              textLayers: next.textLayers.map((t) =>
                t.id === MAIN_TEXT_ID && auto(t.color)
                  ? { ...t, color: bg.textColor }
                  : t,
              ),
            };
          },
          { select: null },
        );
      },

      // [wp4] replaced by retemplate() (same photo handling + text area)
      setTemplate(templateId: string) {
        apply((doc) => retemplate(doc, templateId), { select: null });
      },

      /* [wp4] replaced:
      setTemplate(templateId: string) {
        apply(
          (doc) => {
            if (doc.templateId === templateId) return doc;
            const next: EditorDoc = { ...doc, templateId };
            // old offsets are meaningless in new frames: reset each photo to
            // the new template's defaults (photos beyond the slot count are
            // parked, not deleted, so switching back keeps them)
            const photos: EditorDoc["photos"] = {};
            for (const [k, p] of Object.entries(doc.photos)) {
              const i = Number(k);
              photos[i] = { ...p, ...defaultPhotoXform(next, i, p.iw, p.ih) };
              const tpl = getTpl(templateId);
              photos[i].shape = (tpl.defaultShape ?? p.shape) as ShapeId;
            }
            return { ...next, photos };
          },
          { select: null },
        );
      },
      */

      addPhotos(photos: PreparedPhoto[], preferred?: number) {
        const firstId = photos[0]?.id;
        apply((doc) => placePhotos(doc, photos, preferred).doc, {
          select: (doc) => photoKeyById(doc, firstId),
        });
      },

      removePhoto(i: number) {
        apply((doc) => {
          if (!doc.photos[i]) return doc;
          const photos = { ...doc.photos };
          delete photos[i];
          return { ...doc, photos };
        });
      },

      updatePhoto(i: number, patch: Partial<EditorPhoto>, mergeKey?: string) {
        apply((doc) => updateLayer(doc, layerKey("photo", i), patch), {
          mergeKey,
        });
      },

      setPhotoShape(i: number, shape?: ShapeId) {
        apply((doc) => {
          const p = doc.photos[i];
          if (!p) return doc;
          return updateLayer(doc, layerKey("photo", i), {
            shape: shape ?? nextShape(p.shape),
          });
        });
      },

      togglePhotoFit(i: number) {
        apply((doc) => {
          const p = doc.photos[i];
          if (!p) return doc;
          const fit: FitMode = p.fit === "cover" ? "contain" : "cover";
          const scale =
            fit === "contain" ? Math.min(p.scale, 0.95) : Math.max(p.scale, 1);
          return updateLayer(doc, layerKey("photo", i), { fit, scale });
        });
      },

      addSticker(def: { id: string; src: string }) {
        const id = uid("st");
        apply(
          (doc) => {
            if (doc.stickers.length >= MAX_STICKERS) return doc;
            const z =
              doc.stickers.reduce((m, s) => Math.max(m, s.z), 0) + 1;
            // fan new stickers out a little so they don't stack exactly
            const k = doc.stickers.length % 5;
            const s: StickerLayer = {
              id,
              stickerId: def.id,
              src: def.src,
              x: (k - 2) * 60,
              y: -200 + k * 40,
              scale: 1,
              rotate: 0,
              z,
            };
            return { ...doc, stickers: [...doc.stickers, s] };
          },
          { select: layerKey("sticker", id) },
        );
      },

      addText(style: TextStyle, color: string, content = "") {
        const id = uid("txt");
        apply(
          (doc) => {
            if (doc.textLayers.length >= MAX_TEXT_LAYERS) return doc;
            const z =
              doc.textLayers.reduce((m, t) => Math.max(m, t.z), 0) + 1;
            const t: TextLayer = {
              id,
              content,
              style,
              color,
              x: 0,
              // stack above the main message, in 1080 units
              y: -260 - (doc.textLayers.length - 1) * 200,
              scale: 1,
              rotate: 0,
              z,
            };
            return { ...doc, textLayers: [...doc.textLayers, t] };
          },
          { select: layerKey("text", id) },
        );
        return id;
      },

      updateText(id: string, patch: Partial<TextLayer>, mergeKey?: string) {
        apply((doc) => updateLayer(doc, layerKey("text", id), patch), {
          mergeKey,
        });
      },

      setTransform(key: LayerKey, t: Xform, mergeKey?: string) {
        apply(
          (doc) => {
            const c = clampXform(
              { ...t, rotate: normalizeDeg(t.rotate) },
              geomFor(doc, key),
            );
            // tidy floats (no visible change): 0.001 units / 0.0001 scale
            const r3 = (n: number) => Math.round(n * 1000) / 1000;
            return updateLayer(doc, key, {
              x: r3(c.x),
              y: r3(c.y),
              scale: Math.round(c.scale * 10000) / 10000,
              rotate: Math.round(c.rotate * 100) / 100,
            });
          },
          { mergeKey },
        );
      },

      remove(key: LayerKey) {
        const { kind, id } = parseKey(key);
        if (kind === "photo") return actions.removePhoto(Number(id));
        if (kind === "text" && id === MAIN_TEXT_ID) {
          // the main message can't be removed (it is the card's `message`)
          return actions.updateText(id, { content: "" });
        }
        apply(
          (doc) =>
            kind === "sticker"
              ? { ...doc, stickers: doc.stickers.filter((s) => s.id !== id) }
              : {
                  ...doc,
                  textLayers: doc.textLayers.filter((t) => t.id !== id),
                },
          { select: null },
        );
      },

      duplicate(key: LayerKey) {
        const { kind, id } = parseKey(key);
        if (kind === "photo") return;
        const nid = uid(kind === "sticker" ? "st" : "txt");
        const off = 14 * F; // 14 card px
        apply(
          (doc) => {
            if (!canDuplicate(doc, key)) return doc;
            if (kind === "sticker") {
              const s = doc.stickers.find((x) => x.id === id);
              if (!s) return doc;
              const z = doc.stickers.reduce((m, x) => Math.max(m, x.z), 0) + 1;
              return {
                ...doc,
                stickers: [
                  ...doc.stickers,
                  { ...s, id: nid, x: s.x + off, y: s.y + off, z },
                ],
              };
            }
            const t = doc.textLayers.find((x) => x.id === id);
            if (!t) return doc;
            const z = doc.textLayers.reduce((m, x) => Math.max(m, x.z), 0) + 1;
            return {
              ...doc,
              textLayers: [
                ...doc.textLayers,
                { ...t, id: nid, x: t.x + off, y: t.y + off, z },
              ],
            };
          },
          { select: layerKey(kind, nid) },
        );
      },

      bringForward(key: LayerKey) {
        const r = reorderFollowing(key, 1);
        apply(r.recipe, { select: r.select });
      },
      sendBackward(key: LayerKey) {
        const r = reorderFollowing(key, -1);
        apply(r.recipe, { select: r.select });
      },

      setRevealType(revealType: RevealType | undefined) {
        apply((doc) =>
          doc.revealType === revealType ? doc : { ...doc, revealType },
        );
      },
    };
    return actions;
  }, [apply, select, undo, redo, load]);
}

export type EditorActions = ReturnType<typeof useEditorActions>;
