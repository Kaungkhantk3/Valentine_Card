// [wp4] Link to the editor in "reply" mode: /create?replyTo=<slug>.
// The editor loads the public card, copies its content and sends parentSlug.

/** Editor URL for replying to the card `slug` (path only, same origin). */
export function replyUrl(slug: string): string {
  return `/create?replyTo=${encodeURIComponent(slug)}`;
}
