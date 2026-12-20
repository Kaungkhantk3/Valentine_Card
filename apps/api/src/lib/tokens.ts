import crypto from "crypto";

/** 16 random bytes -> 22-char base64url slug (fits Card.slug VARCHAR(32)). */
export function makeSlug(): string {
  return crypto.randomBytes(16).toString("base64url");
}

// Legacy-compatible format: tokens issued before hashing were 128 hex chars;
// new tokens are 43-char base64url. Both match this pattern.
const BEARER_RE = /^Bearer ([A-Za-z0-9_-]{16,256})$/;

/** Extracts the token from an `Authorization: Bearer <token>` header value. */
export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = BEARER_RE.exec(header.trim());
  return m?.[1] ?? null;
}
