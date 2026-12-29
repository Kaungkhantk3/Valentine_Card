// [owner] Owner-only card API: load (fresh, uncached), update and delete a
// card with its edit token (`Authorization: Bearer <token>`).
//
// API status codes: 401 missing/invalid token, 403 token of another card,
// 404 unknown card, 409 card deleted/blocked. A soft-deleted card still
// answers GET /manage with 200 and `status: "DELETED"`; that is reported as
// "gone" here too.

import { API, isAbortError, type Card } from "./card";

export type OwnerErrorKind =
  | "unauthorized" // 401/403: this device can't manage the card
  | "notFound" // 404
  | "gone" // 409 / status DELETED or BLOCKED
  | "invalid" // 400: content rejected
  | "rateLimited" // 429
  | "network"
  | "server";

export class OwnerError extends Error {
  readonly kind: OwnerErrorKind;
  readonly status?: number;

  constructor(kind: OwnerErrorKind, message: string, status?: number) {
    super(message);
    this.name = "OwnerError";
    this.kind = kind;
    this.status = status;
  }
}

/** A card as GET /cards/:slug/manage returns it. */
export type ManagedCard = Card & {
  status?: string;
  expiresAt?: string | null;
  updatedAt?: string;
  parent?: { slug: string } | null;
};

const MESSAGES: Record<OwnerErrorKind, string> = {
  unauthorized:
    "This device can't change this card. Open the private manage link you saved when you made it.",
  notFound: "This card doesn't exist anymore.",
  gone: "This card has been deleted.",
  invalid: "Some of the card's content was rejected. Please check it and try again.",
  rateLimited: "Too many changes in a short time. Please wait a few minutes and try again.",
  network: "Couldn't reach the server. Please check your connection and try again.",
  server: "Something went wrong. Please try again.",
};

export function ownerErrorMessage(kind: OwnerErrorKind): string {
  return MESSAGES[kind];
}

function kindForStatus(status: number): OwnerErrorKind {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404) return "notFound";
  if (status === 409 || status === 410) return "gone";
  if (status === 400) return "invalid";
  if (status === 429) return "rateLimited";
  return "server";
}

async function ownerFetch(
  slug: string,
  token: string,
  init: RequestInit & { path?: string } = {},
): Promise<Response> {
  const { path = "", headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API}/cards/${encodeURIComponent(slug)}${path}`, {
      ...rest,
      cache: "no-store",
      headers: { ...(headers ?? {}), Authorization: `Bearer ${token}` },
    });
  } catch (e) {
    if (isAbortError(e)) throw e;
    throw new OwnerError("network", MESSAGES.network);
  }
  if (!res.ok) {
    const kind = kindForStatus(res.status);
    let msg = MESSAGES[kind];
    if (kind === "invalid") {
      // 400: the API's `error` is a string or the flattened zod object
      try {
        const j = (await res.json()) as { error?: unknown } | null;
        if (typeof j?.error === "string" && j.error && j.error !== "Validation error") {
          msg = j.error;
        }
      } catch {
        /* keep the generic message */
      }
    }
    throw new OwnerError(kind, msg, res.status);
  }
  return res;
}

function isDeletedStatus(status: unknown): boolean {
  return status === "DELETED" || status === "BLOCKED";
}

/** Fresh owner copy of the card (never cached). Throws OwnerError. */
export async function getManagedCard(
  slug: string,
  token: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<ManagedCard> {
  const res = await ownerFetch(slug, token, { signal, path: "/manage" });
  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    if (isAbortError(e)) throw e;
    throw new OwnerError("server", MESSAGES.server, res.status);
  }
  if (!json || typeof json !== "object" || typeof (json as Card).slug !== "string") {
    throw new OwnerError("server", MESSAGES.server, res.status);
  }
  const card = json as ManagedCard;
  if (isDeletedStatus(card.status)) {
    throw new OwnerError("gone", MESSAGES.gone, 409);
  }
  return card;
}

/** Card content for PUT (the create body without parentSlug). */
export type UpdateCardInput = {
  templateId: string;
  message: string;
  textColor: string;
  textStyle: string;
  photos: unknown[];
  stickers: unknown[];
  textLayers: unknown[];
  revealType?: string;
  themeId?: string;
  bgUrl?: string;
  bgX?: number;
  bgY?: number;
  bgScale?: number;
};

/** Replaces the card's content. The parent link is kept by the API. */
export async function updateCard(
  slug: string,
  token: string,
  input: UpdateCardInput,
): Promise<ManagedCard> {
  const res = await ownerFetch(slug, token, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  try {
    return (await res.json()) as ManagedCard;
  } catch {
    return { slug } as ManagedCard;
  }
}

/** Soft-deletes the card (204). Throws OwnerError. */
export async function deleteCard(slug: string, token: string): Promise<void> {
  await ownerFetch(slug, token, { method: "DELETE" });
}
