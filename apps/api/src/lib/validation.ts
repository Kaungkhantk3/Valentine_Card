// ============================================
// INPUT VALIDATION (zod) for card content
// ============================================
import { z } from "zod";

// Bounds (editor works in a 1080x1920 canvas / 320px preview; the editor
// itself clamps scale to 0.3–2.5 and rotate to ±180, so these are generous).
// Note: in zod v4, z.number() already rejects NaN and ±Infinity.
const coord = z.number().min(-5000).max(5000);
const scale = z.number().min(0.05).max(20);
const rotate = z.number().min(-3600).max(3600);
const zIndex = z.number().int().min(0).max(1000);

export const SHAPES = ["circle", "heart", "triangle", "square"] as const;
export const FITS = ["cover", "contain"] as const;
export const TEXT_STYLES = [
  "handwritten",
  "cursive",
  "modern",
  "classic",
  "elegant",
] as const;
export const REVEAL_TYPES = [
  "findHeart",
  "bringTogether",
  "scratchCard",
  "breakHeart",
] as const;

// The editor only offers hex colors (see apps/web/src/pages/create/tabs/TextTab.tsx).
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "Invalid color");

// Sticker allowlist — mirrors apps/web/public/stickers/*.png and
// apps/web/src/pages/create/stickers.ts. Update both when adding stickers.
export const STICKER_IDS = [
  "arrow",
  "banner",
  "bow",
  "chocolate-box",
  "cupid",
  "flower",
  "flowers",
  "i-love-you",
  "kiss",
  "love-badge",
  "love-you",
  "rose-flower",
  "smile",
  "valentines-day",
] as const;

const STICKER_ID_SET = new Set<string>(STICKER_IDS);

export function isAllowedSticker(stickerId: string, src: string): boolean {
  return STICKER_ID_SET.has(stickerId) && src === `/stickers/${stickerId}.png`;
}

/**
 * Photo URLs must point at an object this API uploaded:
 *   <MINIO_PUBLIC_BASE_URL>/<bucket>/photos/<safe-name>
 * Same origin as the public base, no userinfo/query/fragment, no traversal.
 */
export function isAllowedPhotoUrl(
  raw: string,
  publicBase: string,
  bucket: string,
): boolean {
  if (raw.length > 2048) return false;
  let u: URL;
  let base: URL;
  try {
    u = new URL(raw);
    base = new URL(publicBase);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.origin !== base.origin) return false;
  if (u.username || u.password) return false;
  if (u.search || u.hash) return false;
  // Reject any traversal / encoded-separator tricks before normalisation matters.
  if (/\.\.|%2e|%2f|%5c|\\/i.test(raw)) return false;

  const basePath = base.pathname.replace(/\/+$/, "");
  const prefix = `${basePath}/${bucket}/photos/`;
  if (!u.pathname.startsWith(prefix)) return false;

  // Object names produced by /upload: "<timestamp>-<hex>.<ext>"
  const name = u.pathname.slice(prefix.length);
  return /^[A-Za-z0-9._-]{1,200}$/.test(name);
}

export function buildCardContentSchema(isPhotoUrl: (url: string) => boolean) {
  const photoUrl = z
    .string()
    .min(1)
    .max(2048)
    .refine(isPhotoUrl, "Photo URL must be an uploaded image");

  const PhotoInputSchema = z.object({
    frameIndex: z.number().int().min(0).max(50),
    url: photoUrl,
    x: coord.optional(),
    y: coord.optional(),
    scale: scale.optional(),
    rotate: rotate.optional(),
    shape: z.enum(SHAPES).optional(),
    fit: z.enum(FITS).optional(),
  });

  const StickerInputSchema = z
    .object({
      stickerId: z.string().min(1).max(64),
      src: z.string().min(1).max(255),
      x: coord.optional(),
      y: coord.optional(),
      scale: scale.optional(),
      rotate: rotate.optional(),
      z: zIndex.optional(),
    })
    .refine((s) => isAllowedSticker(s.stickerId, s.src), {
      message: "Unknown sticker",
      path: ["src"],
    });

  const TextLayerInputSchema = z.object({
    content: z.string().min(1).max(200),
    color,
    style: z.enum(TEXT_STYLES),
    x: coord.optional(),
    y: coord.optional(),
    scale: scale.optional(),
    rotate: rotate.optional(),
    z: zIndex.optional(),
  });

  return z.object({
    templateId: z
      .string()
      .min(1)
      .max(50)
      .regex(/^[A-Za-z0-9_-]+$/),
    message: z.string().max(120).default(""),
    textColor: color.optional(),
    textStyle: z.enum(TEXT_STYLES).optional(),
    photoUrl: photoUrl.optional(),
    photoX: coord.optional(),
    photoY: coord.optional(),
    photoScale: scale.optional(),
    photoRotate: rotate.optional(),
    shape: z.enum(SHAPES).optional(),
    revealType: z.enum(REVEAL_TYPES).optional(),
    photos: z.array(PhotoInputSchema).max(10).optional(), // Max 10 photos
    stickers: z.array(StickerInputSchema).max(20).optional(), // Max 20 stickers
    textLayers: z.array(TextLayerInputSchema).max(10).optional(), // Max 10 text layers
  });
}

export type CardContentInput = z.infer<
  ReturnType<typeof buildCardContentSchema>
>;
