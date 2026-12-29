// [wp4] Full-screen 9:16 crop window for a user background: drag to pan,
// pinch / wheel / slider to zoom, optional "fit with blurred backdrop",
// keyboard (arrows pan, +/- zoom, 0 reset), cancel / use.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, RotateCcw, X } from "lucide-react";
import type { BgCrop } from "../model";
import {
  MAX_ZOOM,
  OUT_H,
  OUT_W,
  bakeBackground,
  clampCrop,
  defaultCrop,
  drawBackground,
  type BakedBg,
  type BgSource,
} from "./bake";

type Props = {
  source: BgSource;
  initial?: BgCrop;
  onCancel: () => void;
  onUse: (baked: BakedBg, crop: BgCrop) => void;
};

const KEY_STEP = 20; // card units (1080 space)

export default function BackgroundCropper({ source, initial, onCancel, onUse }: Props) {
  const [crop, setCrop] = useState<BgCrop>(() => clampCrop(source, initial ?? defaultCrop()));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  // window size: largest 9:16 box that fits the area
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => {
      const k = Math.min(el.clientWidth / 9, el.clientHeight / 16);
      setBox({ w: Math.floor(9 * k), h: Math.floor(16 * k) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // draw (one frame per change)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !box.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const id = requestAnimationFrame(() => {
      const W = Math.round(box.w * dpr);
      const H = Math.round(box.h * dpr);
      if (c.width !== W) c.width = W;
      if (c.height !== H) c.height = H;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(W / OUT_W, 0, 0, H / OUT_H, 0, 0);
      drawBackground(ctx, source, crop);
    });
    return () => cancelAnimationFrame(id);
  }, [crop, box, source]);

  const update = useCallback(
    (fn: (c: BgCrop) => BgCrop) => setCrop((c) => clampCrop(source, fn(c))),
    [source],
  );

  /** zoom by factor about a point given in card units from the centre */
  const zoomAbout = useCallback(
    (f: number, px = 0, py = 0) =>
      update((c) => {
        const z = Math.min(MAX_ZOOM, Math.max(1, c.zoom * f));
        const r = z / c.zoom;
        return { ...c, zoom: z, x: px + (c.x - px) * r, y: py + (c.y - py) * r };
      }),
    [update],
  );

  // ----- pointers (pan + pinch) -----------------------------------------
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const toCard = (clientX: number, clientY: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width - 0.5) * OUT_W,
      y: ((clientY - r.top) / r.height - 0.5) * OUT_H,
    };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, toCard(e.clientX, e.clientY));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const m = pts.current;
    const prev = m.get(e.pointerId);
    if (!prev) return;
    const cur = toCard(e.clientX, e.clientY);
    if (m.size === 1) {
      update((c) => ({ ...c, x: c.x + cur.x - prev.x, y: c.y + cur.y - prev.y }));
    } else if (m.size === 2) {
      const other = [...m.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
      const d1 = Math.hypot(cur.x - other.x, cur.y - other.y);
      const mid0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 };
      const mid1 = { x: (cur.x + other.x) / 2, y: (cur.y + other.y) / 2 };
      update((c) => {
        const z = Math.min(MAX_ZOOM, Math.max(1, c.zoom * (d0 > 0 ? d1 / d0 : 1)));
        const r = z / c.zoom;
        return {
          ...c,
          zoom: z,
          x: mid1.x + (c.x - mid0.x) * r,
          y: mid1.y + (c.y - mid0.y) * r,
        };
      });
    }
    m.set(e.pointerId, cur);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
  };

  // non-passive wheel (zoom about the cursor)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toCard(e.clientX, e.clientY);
      zoomAbout(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [zoomAbout]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? KEY_STEP * 5 : KEY_STEP;
    const k = e.key;
    let handled = true;
    if (k === "ArrowLeft") update((c) => ({ ...c, x: c.x - step }));
    else if (k === "ArrowRight") update((c) => ({ ...c, x: c.x + step }));
    else if (k === "ArrowUp") update((c) => ({ ...c, y: c.y - step }));
    else if (k === "ArrowDown") update((c) => ({ ...c, y: c.y + step }));
    else if (k === "+" || k === "=") zoomAbout(1.1);
    else if (k === "-" || k === "_") zoomAbout(1 / 1.1);
    else if (k === "0") update((c) => defaultCrop(c.mode));
    else handled = false;
    if (handled) e.preventDefault();
  };

  // Escape cancels; lock page scroll while open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onCancel]);

  const use = async () => {
    setBusy(true);
    setErr("");
    try {
      const baked = await bakeBackground(source, crop);
      onUse(baked, crop);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  };

  const fit = crop.mode === "fit";
  const btn =
    "flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-extrabold transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bgcrop-title"
      className="fixed inset-0 z-[75] flex flex-col bg-slate-950 text-white motion-safe:animate-[wp3FadeIn_150ms_ease-out]"
    >
      <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <button type="button" onClick={onCancel} className={`${btn} bg-white/10 hover:bg-white/20`}>
          <X className="h-4 w-4" /> Cancel
        </button>
        <h2 id="bgcrop-title" className="min-w-0 flex-1 truncate text-center text-sm font-black">
          Position your background
        </h2>
        <button
          type="button"
          onClick={use}
          disabled={busy || !box.w}
          className={`${btn} bg-pink-500 text-white shadow-lg shadow-black/30 hover:bg-pink-600`}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
          Use
        </button>
      </div>

      <div ref={areaRef} className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-2">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          role="img"
          aria-label="Background crop. Drag to move, pinch or scroll to zoom. Arrow keys move, plus and minus zoom, 0 resets."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className="touch-none cursor-grab rounded-2xl shadow-2xl outline-none ring-1 ring-white/25 focus-visible:ring-4 focus-visible:ring-pink-400 active:cursor-grabbing"
          style={{ width: box.w, height: box.h }}
        />
        {/* rule-of-thirds guide */}
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-2xl"
          style={{
            width: box.w,
            height: box.h,
            backgroundImage:
              "linear-gradient(to right, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.22) calc(33.33% - 0.5px), rgba(255,255,255,0.22) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), rgba(255,255,255,0.22) calc(66.66% - 0.5px), rgba(255,255,255,0.22) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)), linear-gradient(to bottom, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.22) calc(33.33% - 0.5px), rgba(255,255,255,0.22) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), rgba(255,255,255,0.22) calc(66.66% - 0.5px), rgba(255,255,255,0.22) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px))",
          }}
        />
      </div>

      <div className="shrink-0 space-y-3 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-2">
        {err && (
          <p role="alert" className="rounded-xl bg-rose-500/20 px-3 py-2 text-center text-xs font-bold text-rose-100">
            {err}
          </p>
        )}
        <label className="mx-auto flex max-w-md items-center gap-3">
          <span className="w-12 text-xs font-extrabold text-white/70">Zoom</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => update((c) => ({ ...c, zoom: Number(e.target.value) }))}
            className="flex-1 accent-pink-500"
            aria-label="Zoom"
          />
        </label>
        <div className="mx-auto flex max-w-md items-center justify-between gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={fit}
            onClick={() => update((c) => ({ ...defaultCrop(c.mode === "fit" ? "cover" : "fit") }))}
            className={`${btn} ${fit ? "bg-white text-slate-900" : "bg-white/10 hover:bg-white/20"}`}
          >
            <span
              aria-hidden
              className={`relative h-5 w-9 rounded-full transition ${fit ? "bg-pink-500" : "bg-white/30"}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${fit ? "left-[18px]" : "left-0.5"}`}
              />
            </span>
            Fit whole photo
          </button>
          <button
            type="button"
            onClick={() => update((c) => defaultCrop(c.mode))}
            className={`${btn} bg-white/10 hover:bg-white/20`}
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
        </div>
        <p className="text-center text-[11px] font-semibold text-white/50">
          Drag to move · pinch or scroll to zoom
        </p>
      </div>
    </div>
  );
}
