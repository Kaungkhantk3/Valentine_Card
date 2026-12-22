// [wp5] Pre-renders the card PNG (1080x1920) once the page is idle and
// caches it, so "Share" can hand a File to navigator.share synchronously
// inside the click handler, and "Download" is instant.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Template } from "../pages/create/templates";
import type { Card } from "./card";
import { RenderError, cardImageFilename, renderCardToCanvas } from "./renderCard";

export type CardImageStatus = "idle" | "rendering" | "ready" | "error";

export type CardImage = {
  status: CardImageStatus;
  blob: Blob | null;
  file: File | null;
  filename: string;
  error: string | null;
  /** Start (or join) the render. Resolves with the PNG blob. */
  ensure: () => Promise<Blob>;
  /** Drop a failed result and render again. */
  retry: () => Promise<Blob>;
};

function messageFor(e: unknown): string {
  if (e instanceof RenderError) {
    if (e.kind === "tainted") {
      return "Your browser blocked exporting one of the photos (the image server doesn't allow it). Try again, or take a screenshot instead.";
    }
    if (e.kind === "image") {
      return "Couldn't load all the card images. Check your connection and try again.";
    }
    return e.message;
  }
  return "Couldn't create the image. Please try again.";
}

type Result = { blob: Blob; file: File } | { error: string };

export function useCardImage(
  card: Card,
  template: Template | undefined,
  { auto = true }: { auto?: boolean } = {},
): CardImage {
  const filename = cardImageFilename(card);
  const [result, setResult] = useState<Result | null>(null);
  const [rendering, setRendering] = useState(false);
  const jobRef = useRef<Promise<Blob> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const ensure = useCallback((): Promise<Blob> => {
    if (jobRef.current) return jobRef.current;
    setRendering(true);
    const job = renderCardToCanvas(card, { template }).then(
      (blob) => {
        if (mounted.current) {
          const file = new File([blob], filename, { type: blob.type || "image/png" });
          setResult({ blob, file });
          setRendering(false);
        }
        return blob;
      },
      (e: unknown) => {
        jobRef.current = null;
        if (mounted.current) {
          setResult({ error: messageFor(e) });
          setRendering(false);
        }
        throw e;
      },
    );
    jobRef.current = job;
    return job;
  }, [card, template, filename]);

  const retry = useCallback(() => {
    jobRef.current = null;
    setResult(null);
    return ensure();
  }, [ensure]);

  // Render once the main thread is idle (after the page has painted).
  useEffect(() => {
    if (!auto) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const run = () => {
      ensure().catch(() => undefined);
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(run, 400);
    return () => clearTimeout(t);
  }, [auto, ensure]);

  const status: CardImageStatus = rendering
    ? "rendering"
    : result
      ? "error" in result
        ? "error"
        : "ready"
      : "idle";

  return {
    status,
    blob: result && "blob" in result ? result.blob : null,
    file: result && "file" in result ? result.file : null,
    filename,
    error: result && "error" in result ? result.error : null,
    ensure,
    retry,
  };
}
