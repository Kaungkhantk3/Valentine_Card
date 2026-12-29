// [wp4] Custom background: decode (EXIF-aware, never more than 2160px on the
// long edge), draw with a crop (cover or "fit over a blurred copy"), bake a
// 1080x1920 JPEG and sample the bottom third for a readable text colour.

import type { BgCrop } from "../model";

export const OUT_W = 1080;
export const OUT_H = 1920;
export const SRC_MAX_EDGE = 2160;
export const MAX_ZOOM = 5;
export const MAX_BYTES = 2.5 * 1024 * 1024;
export const ACCEPT = "image/jpeg,image/png,image/webp";

export type BgSource = {
  image: CanvasImageSource;
  w: number;
  h: number;
  /** small copy used for the blurred backdrop */
  tiny: HTMLCanvasElement;
  close: () => void;
};

export class BgDecodeError extends Error {
  constructor(heic: boolean) {
    super(
      heic
        ? "This photo is in HEIC format, which this browser can't open. Please choose a JPG or PNG."
        : "Couldn't open that image. Please choose a JPG, PNG or WebP picture.",
    );
    this.name = "BgDecodeError";
  }
}

function isHeic(file: Blob & { name?: string }): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name ?? "");
}

/** Natural (EXIF-oriented) size without a full-size bitmap. */
function probeSize(blob: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode"));
    };
    img.src = url;
  });
}

function makeTiny(image: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  // ~1/24 of the card: upscaling it again is a cheap, cross-browser blur
  const c = document.createElement("canvas");
  const k = Math.max(45 / w, 80 / h);
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, c.width, c.height);
  }
  return c;
}

/**
 * Decode a picked file (or a stored source blob). The long edge is capped at
 * SRC_MAX_EDGE *during* decode (createImageBitmap resize); EXIF orientation
 * is applied.
 */
export async function decodeBackground(file: Blob & { name?: string }): Promise<BgSource> {
  let size: { w: number; h: number };
  try {
    size = await probeSize(file);
  } catch {
    throw new BgDecodeError(isHeic(file));
  }
  if (!size.w || !size.h) throw new BgDecodeError(isHeic(file));
  const k = Math.min(1, SRC_MAX_EDGE / Math.max(size.w, size.h));
  const w = Math.max(1, Math.round(size.w * k));
  const h = Math.max(1, Math.round(size.h * k));
  let image: CanvasImageSource | null = null;
  let close = () => {};
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, {
        imageOrientation: "from-image",
        resizeWidth: w,
        resizeHeight: h,
        resizeQuality: "high",
      });
      image = bmp;
      close = () => bmp.close();
    } catch {
      image = null;
    }
  }
  if (!image) {
    // fallback (older Safari): <img> (oriented) drawn once at the capped size
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")?.drawImage(img, 0, 0, w, h);
      image = c;
    } catch {
      throw new BgDecodeError(isHeic(file));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { image, w, h, tiny: makeTiny(image, w, h), close };
}

export function baseScale(src: Pick<BgSource, "w" | "h">, mode: BgCrop["mode"]): number {
  const sx = OUT_W / src.w;
  const sy = OUT_H / src.h;
  return mode === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
}

export function defaultCrop(mode: BgCrop["mode"] = "cover"): BgCrop {
  return { mode, zoom: 1, x: 0, y: 0 };
}

/** Keep zoom in range and the image covering the window (or centred when smaller). */
export function clampCrop(src: Pick<BgSource, "w" | "h">, c: BgCrop): BgCrop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom));
  const s = baseScale(src, c.mode) * zoom;
  const mx = Math.max(0, (src.w * s - OUT_W) / 2);
  const my = Math.max(0, (src.h * s - OUT_H) / 2);
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    mode: c.mode,
    zoom: Math.round(zoom * 1000) / 1000,
    x: r(Math.min(mx, Math.max(-mx, c.x))),
    y: r(Math.min(my, Math.max(-my, c.y))),
  };
}

/** Draw the background in 1080x1920 card units (caller sets the transform). */
export function drawBackground(ctx: CanvasRenderingContext2D, src: BgSource, c: BgCrop): void {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#111";
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  if (c.mode === "fit") {
    // blurred backdrop: the tiny copy, cover-scaled (+10% to hide soft edges)
    const t = src.tiny;
    const k = Math.max(OUT_W / t.width, OUT_H / t.height) * 1.1;
    const bw = t.width * k;
    const bh = t.height * k;
    ctx.drawImage(t, (OUT_W - bw) / 2, (OUT_H - bh) / 2, bw, bh);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(0, 0, OUT_W, OUT_H);
  }
  const s = baseScale(src, c.mode) * c.zoom;
  const w = src.w * s;
  const h = src.h * s;
  ctx.drawImage(src.image, OUT_W / 2 + c.x - w / 2, OUT_H / 2 + c.y - h / 2, w, h);
  ctx.restore();
}

function toBlob(canvas: HTMLCanvasElement, q: number): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, "image/jpeg", q));
}

/** Mean relative luminance (0..1) of the bottom third of the card. */
function bottomThirdLuminance(canvas: HTMLCanvasElement): number {
  const s = document.createElement("canvas");
  s.width = 36;
  s.height = 21;
  const ctx = s.getContext("2d", { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.drawImage(canvas, 0, (OUT_H * 2) / 3, OUT_W, OUT_H / 3, 0, 0, s.width, s.height);
  const d = ctx.getImageData(0, 0, s.width, s.height).data;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
  }
  return sum / (d.length / 4);
}

/** White on dark / mid backgrounds, near-black on light ones. */
export function textColorFor(luminance: number): string {
  // contrast vs white == contrast vs #111827 at L ~ 0.18
  return luminance > 0.2 ? "#111827" : "#FFFFFF";
}

export type BakedBg = { file: File; textColor: string; luminance: number };

/** Render the 1080x1920 JPEG (quality stepped down to stay under MAX_BYTES). */
export async function bakeBackground(src: BgSource, crop: BgCrop): Promise<BakedBg> {
  const canvas = document.createElement("canvas");
  canvas.width = OUT_W;
  canvas.height = OUT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't prepare the image.");
  drawBackground(ctx, src, crop);
  const luminance = bottomThirdLuminance(canvas);
  let q = 0.85;
  let blob = await toBlob(canvas, q);
  while (blob && blob.size > MAX_BYTES && q > 0.45) {
    q -= 0.1;
    blob = await toBlob(canvas, q);
  }
  // free the backing store early (iOS keeps canvas memory around)
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Your browser couldn't prepare the image.");
  return {
    file: new File([blob], "background.jpg", { type: "image/jpeg" }),
    textColor: textColorFor(luminance),
    luminance,
  };
}

/** Re-encode the decoded source for the draft store (so reload can re-crop). */
export async function sourceBlob(src: BgSource): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = src.w;
  c.height = src.h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(src.image, 0, 0);
  const b = await toBlob(c, 0.9);
  c.width = c.height = 0;
  return b;
}
