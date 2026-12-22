// [wp5] Sharing helpers: the public share link, platform intent URLs and the
// Web Share API (with files when the device supports it).
//
// Share links point at the API's /s/:slug route: it serves Open Graph tags
// (so WhatsApp / Facebook / LINE show a preview) and redirects people to the
// web app's /r/:slug. No image upload is needed for link previews.

import { API } from "./card";

export type SharePlatform =
  | "whatsapp"
  | "facebook"
  | "x"
  | "line"
  | "telegram"
  | "email";

export const SHARE_PLATFORMS: SharePlatform[] = [
  "whatsapp",
  "facebook",
  "x",
  "line",
  "telegram",
  "email",
];

export type ShareData = { url: string; text: string; title: string };

/** Web app link for the receiver flow (no preview tags). */
export function receiverUrl(slug: string): string {
  return `${window.location.origin}/r/${encodeURIComponent(slug)}`;
}

/**
 * Public share link: `${VITE_API_URL}/s/:slug` (link preview + redirect),
 * or the web app's /r/:slug when no API URL is configured.
 */
export function shareUrlFor(slug: string): string {
  const s = encodeURIComponent(slug);
  try {
    if (API) {
      const u = new URL(API, window.location.origin);
      if (u.protocol === "http:" || u.protocol === "https:") {
        return `${u.origin}${u.pathname.replace(/\/+$/, "")}/s/${s}`;
      }
    }
  } catch {
    /* fall through */
  }
  return receiverUrl(slug);
}

const enc = encodeURIComponent;

/** Intent / sharer URL for a platform. */
export function platformShareUrl(platform: SharePlatform, d: ShareData): string {
  switch (platform) {
    case "whatsapp":
      return `https://wa.me/?text=${enc(`${d.text} ${d.url}`)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${enc(d.url)}`;
    case "x":
      return `https://twitter.com/intent/tweet?text=${enc(d.text)}&url=${enc(d.url)}`;
    case "line":
      return `https://social-plugins.line.me/lineit/share?url=${enc(d.url)}&text=${enc(d.text)}`;
    case "telegram":
      return `https://t.me/share/url?url=${enc(d.url)}&text=${enc(d.text)}`;
    case "email":
      return `mailto:?subject=${enc(d.title)}&body=${enc(`${d.text}\n\n${d.url}`)}`;
  }
}

export const PLATFORM_LABEL: Record<SharePlatform, string> = {
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  x: "X",
  line: "LINE",
  telegram: "Telegram",
  email: "Email",
};

/**
 * Open a platform share URL. Call this synchronously inside the click
 * handler (no await before it) or popup blockers will stop it.
 */
export function openShareUrl(platform: SharePlatform, d: ShareData): void {
  const url = platformShareUrl(platform, d);
  if (platform === "email") {
    // mailto: in a new tab leaves an empty tab behind on desktop browsers
    window.location.href = url;
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** True when this browser can share these files via navigator.share. */
export function canShareFiles(files: File[]): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files })
    );
  } catch {
    return false;
  }
}

export function canShareLink(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

export type NativeShareResult = "shared" | "cancelled" | "failed";

function settle(p: Promise<void>): Promise<NativeShareResult> {
  return p.then(
    () => "shared" as const,
    (e: unknown) =>
      e instanceof DOMException && e.name === "AbortError" ? "cancelled" : "failed",
  );
}

/**
 * Start the native share sheet *synchronously* (must run inside the click
 * handler: Safari drops the user gesture after any await).
 *  1. the image file + link, when files are shareable
 *  2. the link only
 * Returns null when there is no native share at all (caller shows its own
 * sheet), otherwise a promise of the outcome ("failed": show the fallback).
 */
export function startNativeShare(
  d: ShareData,
  file?: File | null,
): Promise<NativeShareResult> | null {
  try {
    if (file && canShareFiles([file])) {
      return settle(navigator.share({ files: [file], title: d.title, text: d.text, url: d.url }));
    }
    if (canShareLink()) {
      return settle(navigator.share({ title: d.title, text: d.text, url: d.url }));
    }
  } catch {
    return Promise.resolve("failed");
  }
  return null;
}

/** Copy text to the clipboard (with a legacy fallback). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* try the fallback */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
