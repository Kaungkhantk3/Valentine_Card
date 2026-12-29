// ============================================
// [wp1] LINK PREVIEW HTML (GET /s/:slug)
// ============================================
// Social apps (WhatsApp, Messenger, X, iMessage, ...) do not run the SPA's
// JavaScript, so a shared link gets its preview from this tiny server-rendered
// page. It never contains user content (message, photos, background): only a
// fixed per-theme title/description and a static per-theme image.
import crypto from "node:crypto";
import { THEME_IDS, type ThemeId } from "./validation";

const PREVIEW_TEXT: Record<ThemeId, { title: string; description: string }> = {
  valentine: {
    title: "You've received a Valentine's card 💌",
    description: "Someone made a little card just for you. Tap to open it.",
  },
  christmas: {
    title: "You've received a Christmas card 🎄",
    description: "Someone sent you festive wishes. Tap to open your card.",
  },
  newyear: {
    title: "You've received a New Year card 🎆",
    description: "Someone sent you wishes for the new year. Tap to open your card.",
  },
};

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && (THEME_IDS as readonly string[]).includes(v);
}

/** Escapes text for HTML element content and double-quoted attributes. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// The redirect script is a constant (it reads the target from the page), so a
// single CSP hash allows it without 'unsafe-inline'.
const REDIRECT_SCRIPT =
  'var a=document.getElementById("go");if(a)location.replace(a.href);';
const REDIRECT_SCRIPT_HASH = `'sha256-${crypto
  .createHash("sha256")
  .update(REDIRECT_SCRIPT)
  .digest("base64")}'`;

/**
 * CSP for the preview page only: no external resources at all, just the one
 * hashed inline script. (meta refresh is not governed by CSP.)
 */
export const LINK_PREVIEW_CSP = [
  "default-src 'none'",
  `script-src ${REDIRECT_SCRIPT_HASH}`,
  "style-src 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Joins a base URL (no trailing slash needed) and an absolute path. */
function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

/**
 * Preview page for a public card: OG/Twitter tags + meta refresh + JS redirect
 * to `${webBase}/r/<slug>`. `slug` is URL-encoded and every interpolated value
 * is HTML-escaped.
 */
export function renderCardPreviewHtml(opts: {
  slug: string;
  themeId: string;
  webBase: string;
}): string {
  const theme: ThemeId = isThemeId(opts.themeId) ? opts.themeId : "valentine";
  const { title, description } = PREVIEW_TEXT[theme];
  const target = joinUrl(opts.webBase, `/r/${encodeURIComponent(opts.slug)}`);
  const image = joinUrl(opts.webBase, `/og/${theme}.png`);
  return page({
    title,
    description,
    target,
    meta: [
      ["property", "og:type", "website"],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:image", image],
      ["property", "og:image:width", "1200"],
      ["property", "og:image:height", "630"],
      ["property", "og:image:alt", title],
      ["name", "twitter:card", "summary_large_image"],
      ["name", "twitter:title", title],
      ["name", "twitter:description", description],
      ["name", "twitter:image", image],
    ],
  });
}

/** 404 page for unknown / deleted / blocked / expired cards: redirects home. */
export function renderNotFoundHtml(webBase: string): string {
  return page({
    title: "Card not found",
    description: "This card is no longer available.",
    target: joinUrl(webBase, "/"),
    meta: [],
  });
}

function page(p: {
  title: string;
  description: string;
  target: string;
  meta: [attr: "property" | "name", key: string, value: string][];
}): string {
  const e = escapeHtml;
  const metaTags = p.meta
    .map(([attr, key, value]) => `<meta ${attr}="${e(key)}" content="${e(value)}">`)
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${e(p.title)}</title>
<meta name="description" content="${e(p.description)}">
${metaTags}
<meta http-equiv="refresh" content="0; url=${e(p.target)}">
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem}</style>
</head>
<body>
<p>${e(p.description)}</p>
<p><a id="go" href="${e(p.target)}">Open</a></p>
<script>${REDIRECT_SCRIPT}</script>
</body>
</html>
`;
}
