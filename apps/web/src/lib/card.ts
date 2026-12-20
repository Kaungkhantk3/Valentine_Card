// Shared card types + public API client for the web app.
// Mirrors the public GET /cards/:slug response (apps/api publicCardSelect):
// no editToken, no card id / child cardId; child ids are kept.

import { templates, type Template } from "../pages/create/templates";

/** Single source for the API base URL. */
export const API = import.meta.env.VITE_API_URL as string;

/** Width (px) of the on-screen card preview; export space is 1080x1920. */
export const PREVIEW_W = 320;
export const EXPORT_W = 1080;
export const EXPORT_H = 1920;
/** 1080 / 320 = 3.375 */
export const PREVIEW_FACTOR = EXPORT_W / PREVIEW_W;

export type Shape = "circle" | "heart" | "triangle" | "square";
export type FitMode = "cover" | "contain";
export type CardTextStyle =
  | "handwritten"
  | "cursive"
  | "modern"
  | "classic"
  | "elegant";

/** Photo offsets x/y are stored in PREVIEW pixels (320-wide card). */
export type CardPhoto = {
  id: number;
  frameIndex: number;
  url: string;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  shape: Shape;
  fit?: FitMode;
};

/** Sticker x/y are stored in 1080x1920 units, relative to the card center. */
export type CardSticker = {
  id: number;
  src: string;
  stickerId: string;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  z: number;
};

/** Text x/y are stored in 1080x1920 units, relative to the card center. */
export type CardTextLayer = {
  id: number;
  content: string;
  color: string;
  style: CardTextStyle;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  z: number;
};

export type Card = {
  slug: string;
  templateId: string;
  // [themes] seasonal theme + custom background (templateId "custom")
  themeId?: string | null; // "valentine" | "christmas" | "newyear" (see themes/)
  bgUrl?: string | null;
  bgX?: number | null;
  bgY?: number | null;
  bgScale?: number | null;
  // legacy single-photo fields (pre multi-photo cards)
  photoUrl: string;
  message: string;
  textColor?: string;
  textStyle?: CardTextStyle;
  photoX: number;
  photoY: number;
  photoScale: number;
  photoRotate: number;
  shape?: Shape;
  revealType?: string | null;
  photos?: CardPhoto[];
  stickers?: CardSticker[];
  textLayers?: CardTextLayer[];
  createdAt: string;
};

export const fontClass: Record<CardTextStyle, string> = {
  handwritten: "font-handwritten",
  cursive: "font-cursive",
  modern: "font-modern",
  classic: "font-classic",
  elegant: "font-cursive",
};

/** Tailwind font class for a text style (unknown styles fall back to modern). */
export function fontClassFor(style: string | undefined | null): string {
  return fontClass[(style ?? "modern") as CardTextStyle] ?? fontClass.modern;
}

export function getTemplate(templateId: string | undefined | null): Template {
  return (templateId && templates[templateId]) || templates.t1;
}

/** Photo for a template frame; legacy cards only have frame 0 via photoUrl. */
export function getPhotoForFrame(
  card: Card,
  frameIndex: number,
): CardPhoto | null {
  const fromRel = card.photos?.find((p) => p.frameIndex === frameIndex);
  if (fromRel) return fromRel;

  if (frameIndex !== 0 || !card.photoUrl) return null;

  return {
    id: -1,
    frameIndex: 0,
    url: card.photoUrl,
    x: card.photoX ?? 0,
    y: card.photoY ?? 0,
    scale: card.photoScale ?? 1,
    rotate: card.photoRotate ?? 0,
    shape: card.shape ?? "heart",
    fit: "cover",
  };
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

export type CardErrorKind = "notFound" | "gone" | "network" | "server";

export class CardError extends Error {
  readonly kind: CardErrorKind;
  readonly status?: number;

  constructor(kind: CardErrorKind, message: string, status?: number) {
    super(message);
    this.name = "CardError";
    this.kind = kind;
    this.status = status;
  }
}

export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

/**
 * Fetch the public card. Throws CardError:
 *  - notFound (404): unknown, deleted or expired card
 *  - gone (410): reserved in case the API distinguishes removed cards
 *  - server (other non-2xx / bad JSON), network (fetch failed)
 * Aborts are re-thrown as the original AbortError (check isAbortError).
 */
export async function getCard(
  slug: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<Card> {
  let res: Response;
  try {
    res = await fetch(`${API}/cards/${encodeURIComponent(slug)}`, { signal });
  } catch (e) {
    if (isAbortError(e)) throw e;
    throw new CardError("network", "Couldn't reach the server.");
  }

  if (res.status === 404) {
    throw new CardError("notFound", "Card not found", 404);
  }
  if (res.status === 410) {
    throw new CardError("gone", "This card is no longer available", 410);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    if (isAbortError(e)) throw e;
    throw new CardError("server", "Unexpected server response", res.status);
  }

  if (!res.ok) {
    const msg =
      (json as { error?: unknown } | null)?.error &&
      typeof (json as { error?: unknown }).error === "string"
        ? (json as { error: string }).error
        : "Something went wrong";
    throw new CardError("server", msg, res.status);
  }

  if (
    !json ||
    typeof json !== "object" ||
    typeof (json as Card).slug !== "string"
  ) {
    throw new CardError("server", "Unexpected server response", res.status);
  }
  return json as Card;
}
