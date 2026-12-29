// Draws a card onto a 1080x1920 canvas and returns a PNG blob.
//
// Geometry mirrors the on-screen card (ReceiverPage / CardRenderer, 320px wide):
//  - frame photos: SVG in 1080x1920 user space, offset p.x/p.y * 3.375
//    (photo offsets are stored in preview px), rotate/scale about the frame
//    center, clipped by the shape path scaled into the frame box
//  - free-placement photos (templates without frames, e.g. t7/t8): a 200px
//    box at the card center, offset p.x/p.y * 3.375 *preview* px (that is how
//    the editor and receiver render them), clipped by the shape scaled x2
//  - stickers / text layers: x/y are already in 1080x1920 units relative to
//    the center, so they are NOT multiplied by the preview factor
//  - [wp5] custom backgrounds (templateId "custom"): cover-fit, then
//    bgScale about the centre and (bgX, bgY) in 1080 units (customBackground)
//  - paint order follows the DOM stacking: background, frame photos and the
//    legacy message (z auto), free photos (z 15), stickers (20 + z),
//    text layers (30 + z)

import { SHAPES } from "../pages/create/shapes";
import type { Template } from "../pages/create/templates";
import { safeUrl } from "./safeUrl";
import {
  EXPORT_H,
  EXPORT_W,
  PREVIEW_FACTOR,
  customBackground,
  getPhotoForFrame,
  // getTemplate, // [wp5] resolveCardTemplate covers theme + custom templates
  resolveCardTemplate,
  stickerSrc,
  type Card,
  type CardPhoto,
  type CardSticker,
  type CardTextLayer,
  // type CardTextStyle, // [wp5] font stacks now come from themes/fonts
} from "./card";
import {
  ensureTextStyleFonts,
  ensureThemeFonts,
  fontStackFor,
  themeForCard,
} from "../themes";

export type RenderErrorKind = "image" | "tainted" | "unsupported";

export class RenderError extends Error {
  readonly kind: RenderErrorKind;
  constructor(kind: RenderErrorKind, message: string) {
    super(message);
    this.name = "RenderError";
    this.kind = kind;
  }
}

export type RenderOptions = {
  /** Override the template (defaults to the card's templateId). */
  template?: Template;
  /** PNG by default. */
  type?: "image/png" | "image/jpeg";
  quality?: number;
};

// --- constants matching the DOM preview (all in preview px) ----------------
const STICKER_PREVIEW_PX = 110;
const FREE_PHOTO_PREVIEW_PX = 200;
const TEXT_FONT_PREVIEW_PX = 16;
const TEXT_FONT_WEIGHT = 700;
// Text layers are `left:50%` + shrink-to-fit, so they wrap at half the card
// width (160px) minus 8px padding each side; maxWidth 280px never applies.
const TEXT_LAYER_WRAP_PREVIEW_PX = 160 - 16;
// Legacy message box: left/right 16px, bottom 28px.
const MESSAGE_SIDE_PREVIEW_PX = 16;
const MESSAGE_BOTTOM_PREVIEW_PX = 28;
// text-shadow: 0 2px 10px rgba(0,0,0,0.6)
const SHADOW_OFFSET_Y_PREVIEW_PX = 2;
const SHADOW_BLUR_PREVIEW_PX = 10;
const SHADOW_COLOR = "rgba(0,0,0,0.6)";

const F = PREVIEW_FACTOR;

// [wp5] replaced: placeholder families ("YourHandwrittenFont") that never
// loaded, so canvas text fell back to a default face. Real stacks below.
// const FONT_STACK: Record<CardTextStyle, string> = {
//   handwritten: '"YourHandwrittenFont", Pacifico',
//   cursive: '"YourCursiveFont", cursive',
//   elegant: '"YourCursiveFont", cursive',
//   modern: "ui-sans-serif, system-ui",
//   classic: "ui-serif, Georgia, serif",
// };
//
// function fontStack(style: string | undefined | null): string {
//   return FONT_STACK[(style ?? "modern") as CardTextStyle] ?? FONT_STACK.modern;
// }
/** Same stacks as the .font-* classes in index.css (themes/fonts FONT_STACKS). */
const fontStack = fontStackFor;

// --- image loading ----------------------------------------------------------

function loadImageOnce(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`load failed: ${src}`));
    img.src = src;
  });
}

/**
 * Loads with CORS. If a cross-origin image fails (e.g. the browser cached a
 * non-CORS copy from an <img> on the page), retry once bypassing that cache entry.
 */
async function loadImage(
  rawUrl: string,
  cache: Map<string, Promise<HTMLImageElement>>,
): Promise<HTMLImageElement> {
  const src = safeUrl(rawUrl);
  if (!src) throw new RenderError("image", "A card image has an invalid URL.");

  let p = cache.get(src);
  if (!p) {
    p = loadImageOnce(src).catch(async () => {
      const u = new URL(src);
      if (u.origin === window.location.origin) throw new Error("load failed");
      u.searchParams.set("cors", "1");
      return loadImageOnce(u.href);
    });
    p = p.catch(() => {
      throw new RenderError(
        "image",
        "Couldn't load one of the card images (network error, or the image server doesn't allow downloads). Please try again.",
      );
    });
    cache.set(src, p);
  }
  return p;
}

// --- drawing helpers ------------------------------------------------------

function shapePath(shape: string | undefined): Path2D | null {
  const def = SHAPES[shape as keyof typeof SHAPES] ?? SHAPES.heart;
  try {
    return new Path2D(def.svgPath);
  } catch {
    return null; // very old browsers: fall back to canvasPath
  }
}

/** Clip to a SHAPES path (100x100 space) placed into the box (x, y, w, h). */
function clipShape(
  ctx: CanvasRenderingContext2D,
  shape: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const m = ctx.getTransform();
  ctx.translate(x, y);
  ctx.scale(w / 100, h / 100);
  const path = shapePath(shape);
  if (path) {
    ctx.clip(path);
  } else {
    (SHAPES[shape as keyof typeof SHAPES] ?? SHAPES.heart).canvasPath(ctx, 100);
    ctx.clip();
  }
  ctx.setTransform(m);
}

function clipRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.clip();
}

/** Draw img into the box like object-fit / preserveAspectRatio (centered). */
function drawFitted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: "cover" | "contain",
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = fit === "contain" ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function n(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function rad(deg: unknown): number {
  return (n(deg, 0) * Math.PI) / 180;
}

/** Word-wrap like `overflow-wrap: break-word` (breaks long words by character). */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";

  const pushLongWord = (word: string) => {
    let chunk = "";
    for (const ch of Array.from(word)) {
      if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    return chunk;
  };

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
      continue;
    }
    if (line) lines.push(line);
    line = ctx.measureText(w).width > maxWidth ? pushLongWord(w) : w;
  }
  if (line) lines.push(line);
  return lines;
}

// Tailwind preflight sets `line-height: 1.5` on <html>; the card text inherits it.
const LINE_HEIGHT = 1.5;

/**
 * CSS line box: height = 1.5em, glyphs centered by half-leading.
 * Returns the line height and the baseline offset from the line top.
 */
function lineMetrics(ctx: CanvasRenderingContext2D, fontPx: number) {
  const m = ctx.measureText("Hg");
  const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? fontPx * 0.9;
  const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? fontPx * 0.3;
  const lh = fontPx * LINE_HEIGHT;
  return { ascent: (lh - (ascent + descent)) / 2 + ascent, lh };
}

/** CSS text-shadow follows the element transform; canvas shadows don't. */
function setTextShadow(
  ctx: CanvasRenderingContext2D,
  rotateRad: number,
  scale: number,
) {
  const d = SHADOW_OFFSET_Y_PREVIEW_PX * F * scale;
  ctx.shadowColor = SHADOW_COLOR;
  ctx.shadowBlur = SHADOW_BLUR_PREVIEW_PX * F * scale;
  ctx.shadowOffsetX = -Math.sin(rotateRad) * d;
  ctx.shadowOffsetY = Math.cos(rotateRad) * d;
}

// [wp5] replaced by the theme font helpers (same idea, real families).
// async function ensureFonts(styles: Array<string | undefined | null>) {
//   if (typeof document === "undefined" || !document.fonts) return;
//   const px = TEXT_FONT_PREVIEW_PX * F;
//   await Promise.all(
//     Array.from(new Set(styles)).map((s) =>
//       document.fonts
//         .load(`${TEXT_FONT_WEIGHT} ${px}px ${fontStack(s)}`)
//         .catch(() => undefined),
//     ),
//   );
//   await document.fonts.ready;
// }
/**
 * Wait until every face the text needs is loaded: canvas draws with
 * whatever is available *now*, so text drawn before the @font-face finished
 * downloading came out in a fallback font. Never rejects.
 */
async function ensureFonts(card: Card, styles: Array<string | undefined | null>) {
  await Promise.all([
    ensureTextStyleFonts(styles, TEXT_FONT_WEIGHT),
    ensureThemeFonts(themeForCard(card), styles),
  ]);
  if (typeof document !== "undefined" && document.fonts) {
    await document.fonts.ready.catch(() => undefined);
  }
}

// --- layers -------------------------------------------------------------

type Layer = { z: number; order: number; draw: () => Promise<void> | void };

/**
 * Render the card at 1080x1920 and return the encoded image.
 * Throws RenderError ("image" | "tainted" | "unsupported").
 */
export async function renderCardToCanvas(
  card: Card,
  opts: RenderOptions = {},
): Promise<Blob> {
  const canvas = await renderCardCanvas(card, opts);
  const type = opts.type ?? "image/png";

  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(
        (b) =>
          b
            ? resolve(b)
            : reject(new RenderError("unsupported", "Couldn't create the image.")),
        type,
        opts.quality,
      );
    } catch (e) {
      reject(
        e instanceof DOMException && e.name === "SecurityError"
          ? new RenderError(
              "tainted",
              "Couldn't create the image: a photo's server doesn't allow it to be exported (CORS).",
            )
          : e,
      );
    }
  });
}

/** Same as renderCardToCanvas but returns the canvas (for tests / previews). */
export async function renderCardCanvas(
  card: Card,
  opts: RenderOptions = {},
): Promise<HTMLCanvasElement> {
  // const tpl = opts.template ?? getTemplate(card.templateId); // [wp5]
  const tpl = opts.template ?? resolveCardTemplate(card);
  const customBg = customBackground(card);
  const W = EXPORT_W;
  const H = EXPORT_H;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new RenderError("unsupported", "Canvas isn't supported on this device.");

  const cache = new Map<string, Promise<HTMLImageElement>>();
  const textLayers = card.textLayers ?? [];
  const useLegacyMessage = textLayers.length === 0 && !!card.message?.trim();

  // Start every download in parallel; layers await their own image.
  // const bgP = loadImage(tpl.backgroundSrc, cache); // [wp5]
  const bgP = loadImage(customBg?.src ?? tpl.backgroundSrc, cache);
  const frames = tpl.frames ?? [];
  const framePhotos = frames.map((_, i) => {
    const p = getPhotoForFrame(card, i);
    return p && safeUrl(p.url) ? p : null;
  });
  const freePhotos =
    frames.length === 0
      ? (card.photos ?? [])
          .filter((p) => safeUrl(p.url))
          .slice()
          .sort((a, b) => (a.frameIndex ?? 0) - (b.frameIndex ?? 0))
      : [];
  // const stickers = (card.stickers ?? []).filter((s) => safeUrl(s.src)); // [wp5]
  const stickers = (card.stickers ?? [])
    .map((s) => ({ s, src: stickerSrc(s) }))
    .filter((x): x is { s: CardSticker; src: string } => !!x.src);
  [...framePhotos, ...freePhotos].forEach((p) => p && loadImage(p.url, cache).catch(() => {}));
  // stickers.forEach((s) => loadImage(s.src, cache).catch(() => {}));
  stickers.forEach(({ src }) => loadImage(src, cache).catch(() => {}));
  const fontsP = ensureFonts(
    card,
    useLegacyMessage ? [card.textStyle] : textLayers.map((t) => t.style),
  );

  const layers: Layer[] = [];
  let order = 0;
  const add = (z: number, draw: Layer["draw"]) => layers.push({ z, order: order++, draw });

  // Background (object-fit: cover)
  // add(0, async () => {
  //   const bg = await bgP;
  //   ctx.save();
  //   drawFitted(ctx, bg, 0, 0, W, H, "cover");
  //   ctx.restore();
  // });
  // [wp5] white card base (the DOM stage is bg-white) + custom placement
  add(0, async () => {
    const bg = await bgP;
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    if (customBg) {
      ctx.translate(W / 2 + customBg.x, H / 2 + customBg.y);
      ctx.scale(customBg.scale, customBg.scale);
      ctx.translate(-W / 2, -H / 2);
    }
    drawFitted(ctx, bg, 0, 0, W, H, "cover");
    ctx.restore();
  });

  // Frame photos (z auto)
  frames.forEach((fr, i) => {
    const p = framePhotos[i];
    if (!p) return;
    add(0, async () => {
      const img = await loadImage(p.url, cache);
      drawFramePhoto(ctx, img, fr, p);
    });
  });

  // Legacy single message (only when there are no text layers)
  if (useLegacyMessage) {
    add(0, async () => {
      await fontsP;
      drawLegacyMessage(ctx, card);
    });
  }

  // Free-placement photos (z 15)
  freePhotos.forEach((p) => {
    add(15, async () => {
      const img = await loadImage(p.url, cache);
      drawFreePhoto(ctx, img, p);
    });
  });

  // Stickers (20 + z)
  stickers.forEach(({ s, src }) => {
    add(20 + n(s.z, 0), async () => {
      // const img = await loadImage(s.src, cache); // [wp5]
      const img = await loadImage(src, cache);
      drawSticker(ctx, img, s);
    });
  });

  // Text layers (30 + z)
  textLayers.forEach((t) => {
    if (!t.content?.trim()) return;
    add(30 + n(t.z, 0), async () => {
      await fontsP;
      drawTextLayer(ctx, t);
    });
  });

  layers.sort((a, b) => a.z - b.z || a.order - b.order);
  for (const l of layers) await l.draw();

  return canvas;
}

function drawFramePhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  fr: NonNullable<Template["frames"]>[number],
  p: CardPhoto,
) {
  const fit = p.fit === "contain" ? "contain" : "cover";
  const cx = fr.x + fr.w / 2;
  const cy = fr.y + fr.h / 2;

  ctx.save();
  if (fr.kind === "rect") {
    // static rounded-rect clip, photo transformed inside it
    clipRoundedRect(ctx, fr.x, fr.y, fr.w, fr.h, fr.r ?? 0);
  }
  // translate(p.x*F, p.y*F) rotate() scale() about the frame center
  ctx.translate(cx + n(p.x, 0) * F, cy + n(p.y, 0) * F);
  ctx.rotate(rad(p.rotate));
  ctx.scale(n(p.scale, 1), n(p.scale, 1));
  ctx.translate(-cx, -cy);
  if (fr.kind === "path") {
    // clip-path moves with the <image>, as in the SVG preview
    clipShape(ctx, p.shape, fr.x, fr.y, fr.w, fr.h);
  } else {
    ctx.beginPath();
    ctx.rect(fr.x, fr.y, fr.w, fr.h);
    ctx.clip();
  }
  drawFitted(ctx, img, fr.x, fr.y, fr.w, fr.h, fit);
  ctx.restore();
}

function drawFreePhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  p: CardPhoto,
) {
  const size = FREE_PHOTO_PREVIEW_PX * F;
  ctx.save();
  // DOM: translate(calc(-50% + p.x*F px)) in the 320px card -> *F again here
  ctx.translate(EXPORT_W / 2 + n(p.x, 0) * F * F, EXPORT_H / 2 + n(p.y, 0) * F * F);
  ctx.rotate(rad(p.rotate));
  ctx.scale(n(p.scale, 1), n(p.scale, 1));
  ctx.translate(-size / 2, -size / 2);
  clipShape(ctx, p.shape, 0, 0, size, size);
  drawFitted(ctx, img, 0, 0, size, size, "cover");
  ctx.restore();
}

function drawSticker(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  s: CardSticker,
) {
  const w = STICKER_PREVIEW_PX * F;
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const h = (w * ih) / iw; // editor: width 110px, height auto
  ctx.save();
  ctx.translate(EXPORT_W / 2 + n(s.x, 0), EXPORT_H / 2 + n(s.y, 0));
  ctx.rotate(rad(s.rotate));
  ctx.scale(n(s.scale, 1), n(s.scale, 1));
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawTextLayer(ctx: CanvasRenderingContext2D, t: CardTextLayer) {
  const fontPx = TEXT_FONT_PREVIEW_PX * F;
  const scale = n(t.scale, 1);
  const r = rad(t.rotate);

  ctx.save();
  ctx.font = `${TEXT_FONT_WEIGHT} ${fontPx}px ${fontStack(t.style)}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.color || "#ffffff";

  const lines = wrapText(ctx, t.content, TEXT_LAYER_WRAP_PREVIEW_PX * F);
  const { ascent, lh } = lineMetrics(ctx, fontPx);

  ctx.translate(EXPORT_W / 2 + n(t.x, 0), EXPORT_H / 2 + n(t.y, 0));
  ctx.rotate(r);
  ctx.scale(scale, scale);
  setTextShadow(ctx, r, scale);

  const top = -(lines.length * lh) / 2;
  lines.forEach((line, i) => ctx.fillText(line, 0, top + ascent + i * lh));
  ctx.restore();
}

function drawLegacyMessage(ctx: CanvasRenderingContext2D, card: Card) {
  const fontPx = TEXT_FONT_PREVIEW_PX * F;
  ctx.save();
  ctx.font = `${TEXT_FONT_WEIGHT} ${fontPx}px ${fontStack(card.textStyle)}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = card.textColor || "#ffffff";
  setTextShadow(ctx, 0, 1);

  const side = MESSAGE_SIDE_PREVIEW_PX * F;
  const lines = wrapText(ctx, card.message, EXPORT_W - side * 2);
  const { ascent, lh } = lineMetrics(ctx, fontPx);
  const bottom = EXPORT_H - MESSAGE_BOTTOM_PREVIEW_PX * F;
  const top = bottom - lines.length * lh;
  lines.forEach((line, i) => ctx.fillText(line, EXPORT_W / 2, top + ascent + i * lh));
  ctx.restore();
}

// --- download helper -----------------------------------------------------

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // revoke after the click has been handled (Safari needs a tick)
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** [wp5] `<theme>-card-<slug>.png`, e.g. `christmas-card-abc123.png`. */
export function cardImageFilename(card: Pick<Card, "slug" | "themeId" | "templateId">): string {
  const safeSlug = String(card.slug ?? "card").replace(/[^a-zA-Z0-9_-]/g, "") || "card";
  return `${themeForCard(card).id}-card-${safeSlug}.png`;
}

// /** Render and download the card as `valentine-<slug>.png`. */
// export async function downloadCardImage(card: Card, opts: RenderOptions = {}) {
//   const blob = await renderCardToCanvas(card, opts);
//   downloadBlob(blob, `valentine-${card.slug}.png`);
//   return blob;
// }
/** Render and download the card as `<theme>-card-<slug>.png`. */
export async function downloadCardImage(card: Card, opts: RenderOptions = {}) {
  const blob = await renderCardToCanvas(card, opts);
  downloadBlob(blob, cardImageFilename(card));
  return blob;
}
