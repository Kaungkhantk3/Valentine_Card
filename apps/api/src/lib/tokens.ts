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

/** 32 random bytes -> 43-char base64url edit token (shown to the creator once). */
export function makeEditToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Lowercase hex SHA-256 of the token. Matches MySQL SHA2(token, 256), which
 * the migration used to backfill hashes of legacy plaintext tokens.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Constant-time comparison of two hex digests (false on length mismatch). */
export function hexDigestsEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}
