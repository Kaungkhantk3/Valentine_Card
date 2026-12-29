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

// [wp1] Seasonal themes. Stored in Card.themeId (VARCHAR(16)).
export const THEME_IDS = ["valentine", "christmas", "newyear"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

// [wp1] Seasonal sticker ids (SVGs in apps/web/public/stickers/{xmas,ny}/<id>.svg).
// On the wire they are namespaced as "xmas-<id>" / "ny-<id>" because some
// ids (e.g. "star") exist in both sets.
export const XMAS_STICKER_IDS = [
  "tree",
  "ornament",
  "star",
  "gift",
  "candy-cane",
  "snowflake",
  "santa-hat",
  "bell",
  "wreath",
  "snowman",
  "reindeer",
  "stocking",
] as const;
export const NY_STICKER_IDS = [
  "fireworks",
  "champagne",
  "clock",
  "balloon",
  "confetti",
  "party-hat",
  "sparkler",
  "number-2027",
  "star",
  "glitter",
  "cheers",
  "countdown",
] as const;

const XMAS_STICKER_SET = new Set<string>(XMAS_STICKER_IDS);
const NY_STICKER_SET = new Set<string>(NY_STICKER_IDS);

/**
 * [wp1] stickerId is authoritative: the stored `src` is always derived here,
 * never taken from the client. Returns null for unknown ids.
 *   "cupid"     -> "/stickers/cupid.png"      (valentine, unchanged)
 *   "xmas-tree" -> "/stickers/xmas/tree.svg"
 *   "ny-clock"  -> "/stickers/ny/clock.svg"
 */
export function stickerSrcFor(stickerId: string): string | null {
  if (STICKER_ID_SET.has(stickerId)) return `/stickers/${stickerId}.png`;
  if (stickerId.startsWith("xmas-")) {
    const id = stickerId.slice("xmas-".length);
    return XMAS_STICKER_SET.has(id) ? `/stickers/xmas/${id}.svg` : null;
  }
  if (stickerId.startsWith("ny-")) {
    const id = stickerId.slice("ny-".length);
    return NY_STICKER_SET.has(id) ? `/stickers/ny/${id}.svg` : null;
  }
  return null;
}

// [wp1] replaced: src is now derived from stickerId (all themes)
// export function isAllowedSticker(stickerId: string, src: string): boolean {
//   return STICKER_ID_SET.has(stickerId) && src === `/stickers/${stickerId}.png`;
// }
/** True if stickerId is known and `src` is exactly its derived path. */
export function isAllowedSticker(stickerId: string, src: string): boolean {
  const derived = stickerSrcFor(stickerId);
  return derived !== null && src === derived;
}

// [wp1] Template ids: the 8 valentine templates (t1..t8, see
// apps/web/src/pages/create/templates.ts), "val-*", seasonal "xmas-*" / "ny-*", and
// "custom" (= user-uploaded background; requires bgUrl).
export const TEMPLATE_ID_RE =
  /^(t[1-8]|val-[a-z0-9-]{1,20}|xmas-[a-z0-9-]{1,20}|ny-[a-z0-9-]{1,20}|custom)$/;
export const CUSTOM_TEMPLATE_ID = "custom";

/** [wp1] Object prefixes a card may reference by URL. */
export type UploadPrefix = "photos" | "backgrounds";

/**
 * Photo URLs must point at an object this API uploaded:
 *   <MINIO_PUBLIC_BASE_URL>/<bucket>/<prefix>/<safe-name>
 * (prefix "photos" for /upload, "backgrounds" for /upload-background).
 * Same origin as the public base, no userinfo/query/fragment, no traversal.
 */
// [wp1] generalised with a `prefix` parameter (default "photos" keeps old callers)
// export function isAllowedPhotoUrl(
//   raw: string,
//   publicBase: string,
//   bucket: string,
// ): boolean {
export function isAllowedPhotoUrl(
  raw: string,
  publicBase: string,
  bucket: string,
  objectPrefix: UploadPrefix = "photos",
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
  // const prefix = `${basePath}/${bucket}/photos/`; // [wp1] prefix is a parameter
  const prefix = `${basePath}/${bucket}/${objectPrefix}/`;
  if (!u.pathname.startsWith(prefix)) return false;

  // Object names produced by /upload: "<timestamp>-<hex>.<ext>"
  const name = u.pathname.slice(prefix.length);
  return /^[A-Za-z0-9._-]{1,200}$/.test(name);
}

// [wp1] replaced: split into an extendable object + the cross-field rules
// (zod v4 cannot .extend() an object that already has refinements).
// export function buildCardContentSchema(isPhotoUrl: (url: string) => boolean) {
//   ... (body unchanged below, now in buildCardContentObject)
// }

/**
 * The plain card-content object (no cross-field rules), so callers can
 * `.extend()` it (e.g. with parentSlug) and then apply `withCardContentRules`.
 * `isBgUrl` defaults to "never valid" so a missing validator fails closed.
 */
export function buildCardContentObject(
  isPhotoUrl: (url: string) => boolean,
  isBgUrl: (url: string) => boolean = () => false,
) {
  const photoUrl = z
    .string()
    .min(1)
    .max(2048)
    .refine(isPhotoUrl, "Photo URL must be an uploaded image");

  const bgUrl = z
    .string()
    .min(1)
    .max(2048)
    .refine(isBgUrl, "Background URL must be an uploaded background");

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

  // [wp1] replaced: client `src` is no longer trusted; it is derived from stickerId.
  // const StickerInputSchema = z
  //   .object({
  //     stickerId: z.string().min(1).max(64),
  //     src: z.string().min(1).max(255),
  //     ...
  //   })
  //   .refine((s) => isAllowedSticker(s.stickerId, s.src), {
  //     message: "Unknown sticker",
  //     path: ["src"],
  //   });
  const StickerInputSchema = z.object({
    stickerId: z
      .string()
      .min(1)
      .max(64)
      .refine((id) => stickerSrcFor(id) !== null, "Unknown sticker"),
    // Accepted for backwards compatibility and ignored (derived server-side).
    src: z.string().max(255).optional(),
    x: coord.optional(),
    y: coord.optional(),
    scale: scale.optional(),
    rotate: rotate.optional(),
    z: zIndex.optional(),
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
    // templateId: z // [wp1] now an explicit allowlist pattern
    //   .string()
    //   .min(1)
    //   .max(50)
    //   .regex(/^[A-Za-z0-9_-]+$/),
    templateId: z.string().max(50).regex(TEMPLATE_ID_RE, "Unknown template"),
    // [wp1] Optional on the wire: create defaults to the parent's theme (for
    // replies) or "valentine"; update keeps the stored theme when omitted.
    themeId: z.enum(THEME_IDS).optional(),
    bgUrl: bgUrl.optional(),
    bgX: coord.optional(),
    bgY: coord.optional(),
    bgScale: scale.optional(),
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

/** [wp1] templateId === "custom" if and only if a bgUrl is present. */
export function checkCustomBackground(
  data: { templateId: string; bgUrl?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  const isCustom = data.templateId === CUSTOM_TEMPLATE_ID;
  const hasBg = typeof data.bgUrl === "string" && data.bgUrl.length > 0;
  if (isCustom && !hasBg) {
    ctx.addIssue({
      code: "custom",
      path: ["bgUrl"],
      message: 'bgUrl is required when templateId is "custom"',
    });
  } else if (!isCustom && hasBg) {
    ctx.addIssue({
      code: "custom",
      path: ["templateId"],
      message: 'templateId must be "custom" when bgUrl is set',
    });
  }
}

/** Applies the cross-field rules to a (possibly extended) content object. */
export function withCardContentRules<
  T extends z.ZodType<{ templateId: string; bgUrl?: string | undefined }>,
>(schema: T) {
  return schema.superRefine(checkCustomBackground);
}

export function buildCardContentSchema(
  isPhotoUrl: (url: string) => boolean,
  isBgUrl?: (url: string) => boolean,
) {
  return withCardContentRules(buildCardContentObject(isPhotoUrl, isBgUrl));
}

export type CardContentInput = z.infer<
  ReturnType<typeof buildCardContentObject>
>;
