// [wp5] Share + download actions for a card (view-only page and owner page).
//
// Share: native share sheet with the PNG + link when the device can share
// files, else the link only, else our own sheet (download, copy link,
// WhatsApp / Facebook / X / LINE / Telegram / email). Everything that opens
// a window runs synchronously inside the click handler; the PNG is rendered
// ahead of time (useCardImage) so the File is ready when Share is tapped.

import { useRef, useState, type CSSProperties } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Facebook,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCcw,
  Send,
  Share2,
} from "lucide-react";
import Dialog from "./Dialog";
import { surfaceFor } from "./themeSurface";
import type { Theme } from "../themes";
import type { Card } from "../lib/card";
import type { Template } from "../pages/create/templates";
import { downloadBlob } from "../lib/renderCard";
import { useCardImage } from "../lib/useCardImage";
import {
  PLATFORM_LABEL,
  SHARE_PLATFORMS,
  copyText,
  openShareUrl,
  shareUrlFor,
  startNativeShare,
  type ShareData,
  type SharePlatform,
} from "../lib/share";

type ShareActionsProps = {
  card: Card;
  template: Template;
  theme: Theme;
  /** Owner page wording ("Share your card") vs visitor ("Share this card"). */
  owner?: boolean;
};

const PLATFORM_STYLE: Record<SharePlatform, CSSProperties> = {
  whatsapp: { background: "#25D366", color: "#fff" },
  facebook: { background: "#1877F2", color: "#fff" },
  x: { background: "#000", color: "#fff", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.25)" },
  line: { background: "#06C755", color: "#fff" },
  telegram: { background: "#229ED9", color: "#fff" },
  email: { background: "#64748b", color: "#fff" },
};

function XLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function PlatformIcon({ p }: { p: SharePlatform }) {
  switch (p) {
    case "whatsapp":
      return <MessageCircle size={20} aria-hidden="true" />;
    case "facebook":
      return <Facebook size={20} aria-hidden="true" />;
    case "x":
      return <XLogo />;
    case "line":
      return (
        <span aria-hidden="true" className="text-[11px] font-black tracking-tight">
          LINE
        </span>
      );
    case "telegram":
      return <Send size={18} aria-hidden="true" />;
    case "email":
      return <Mail size={20} aria-hidden="true" />;
  }
}

export default function ShareActions({ card, template, theme, owner = false }: ShareActionsProps) {
  const surface = surfaceFor(theme);
  const image = useCardImage(card, template);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Built synchronously (no await) so click handlers can use it directly.
  const share: ShareData = {
    url: shareUrlFor(card.slug),
    text: theme.copy.shareText,
    title: theme.copy.appName,
  };

  function handleShare() {
    // Synchronous: navigator.share must be called inside the gesture.
    const native = startNativeShare(share, image.file);
    if (!native) {
      setSheetOpen(true);
      image.ensure().catch(() => undefined);
      return;
    }
    native.then((r) => {
      if (r === "failed") setSheetOpen(true);
    });
  }

  function handleDownload() {
    if (image.blob) {
      downloadBlob(image.blob, image.filename);
      return;
    }
    if (downloading) return;
    setDownloading(true);
    // A failed pre-render is retried; the error (if any) shows via image.error.
    const job = image.status === "error" ? image.retry() : image.ensure();
    job
      .then((blob) => downloadBlob(blob, image.filename))
      .catch(() => undefined)
      .finally(() => setDownloading(false));
  }

  async function handleCopy() {
    const ok = await copyText(share.url);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    setCopied(ok);
    if (ok) copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  const busy = downloading;
  const errorText = image.status === "error" ? image.error : null;

  const btnBase =
    "w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl font-bold transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 disabled:cursor-wait";

  return (
    <>
      <button
        type="button"
        onClick={handleShare}
        data-testid="share-button"
        className={`${btnBase} text-lg hover:brightness-110`}
        style={surface.primary}
      >
        <Share2 size={20} aria-hidden="true" />
        {owner ? "Share your card" : "Share this card"}
      </button>

      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        aria-busy={busy}
        data-testid="download-button"
        className={`${btnBase} hover:brightness-105`}
        style={surface.secondary}
      >
        {busy ? (
          <Loader2 size={20} className="animate-spin" aria-hidden="true" />
        ) : (
          <Download size={20} aria-hidden="true" />
        )}
        {busy ? "Preparing image..." : "Download image"}
      </button>

      {errorText && !sheetOpen && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold"
          style={{
            background: surface.dark ? "rgba(255,90,90,0.14)" : "#fff1f2",
            color: surface.dark ? "#ffd4d4" : "#be123c",
          }}
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{errorText}</span>
          <button
            type="button"
            onClick={() => {
              image.retry().catch(() => undefined);
            }}
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            <RefreshCcw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setSheetOpen(true);
          image.ensure().catch(() => undefined);
        }}
        data-testid="more-share-options"
        className="mx-auto text-sm font-semibold underline underline-offset-4 opacity-80 hover:opacity-100"
        style={{ color: surface.text }}
      >
        More ways to share
      </button>

      <Dialog
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        variant="sheet"
        title={owner ? "Share your card" : "Share this card"}
        description="Send the link, or download the picture and post it anywhere."
        panelStyle={surface.sheet}
        dataTheme={theme.id}
        testId="share-sheet"
      >
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={handleDownload}
            disabled={busy}
            aria-busy={busy}
            data-testid="sheet-download"
            className={`${btnBase} py-3.5`}
            style={surface.primary}
          >
            {busy || image.status === "rendering" ? (
              <Loader2 size={20} className="animate-spin" aria-hidden="true" />
            ) : (
              <Download size={20} aria-hidden="true" />
            )}
            {busy ? "Preparing image..." : "Download image"}
          </button>

          {errorText && (
            <div role="alert" className="flex items-start gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
              style={{
                background: surface.dark ? "rgba(255,90,90,0.14)" : "#fff1f2",
                color: surface.dark ? "#ffd4d4" : "#be123c",
              }}
            >
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{errorText}</span>
              <button
                type="button"
                onClick={() => {
                  image.retry().catch(() => undefined);
                }}
                className="underline underline-offset-2"
              >
                Retry
              </button>
            </div>
          )}

          <div>
            <label htmlFor="share-link-input" className="mb-1.5 block text-xs font-bold uppercase tracking-wider opacity-70">
              Card link
            </label>
            <div className="flex items-center gap-2">
              <input
                id="share-link-input"
                type="text"
                value={share.url}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-xl px-3 py-3 text-sm"
                style={{
                  background: surface.dark ? "rgba(0,0,0,0.25)" : "#fdf2f8",
                  color: "inherit",
                  border: surface.dark ? "1px solid rgba(255,255,255,0.18)" : "2px solid #fbcfe8",
                }}
              />
              <button
                type="button"
                onClick={handleCopy}
                data-testid="copy-link"
                aria-live="polite"
                className="flex min-w-[96px] items-center justify-center gap-1.5 rounded-xl px-3 py-3 text-sm font-bold text-white transition"
                style={copied ? { background: "#16a34a" } : surface.primary}
              >
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider opacity-70">Share to</p>
            <ul className="grid grid-cols-3 gap-2.5">
              {SHARE_PLATFORMS.map((p) => (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => openShareUrl(p, share)}
                    data-platform={p}
                    className="flex w-full flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-xs font-bold transition hover:brightness-110 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={PLATFORM_STYLE[p]}
                  >
                    <span className="grid h-6 place-items-center">
                      <PlatformIcon p={p} />
                    </span>
                    {PLATFORM_LABEL[p]}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-center text-xs opacity-70">
            Instagram or TikTok? Download the image, then add it to your story.
          </p>
        </div>
      </Dialog>
    </>
  );
}
