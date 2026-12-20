/**
 * Returns a URL that is safe to put into href/src (http/https only, relative
 * URLs resolved against the current origin), or undefined otherwise.
 * Blocks javascript:, data:, vbscript:, etc. coming from API data.
 */
export function safeUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  try {
    const u = new URL(raw, window.location.origin);
    return u.protocol === "http:" || u.protocol === "https:"
      ? u.href
      : undefined;
  } catch {
    return undefined;
  }
}
