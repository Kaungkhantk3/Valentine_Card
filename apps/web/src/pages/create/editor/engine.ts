// [wp3] Generic transform engine for photos, stickers and text layers.
//
// One controller per stage. Pointer events are handled on the stage element
// (pointer capture on the stage), so a second finger can land anywhere on the
// card. While a gesture runs, transforms are written straight to the layer's
// DOM node (and the selection box / snap guides) in requestAnimationFrame;
// React state is committed ONCE on the last pointerup. No React render
// happens during a move.
//
//  - 1 pointer: drag            - 2 pointers: pinch-scale + rotate + pan
//  - corner handle: scale + rotate about the layer centre (Instagram-style)
//  - wheel: scale (shift/alt: rotate), committed after a short idle
//  - snap to the centre lines (6 screen px), rotation snaps to 0/90/180/270

import { type RefObject } from "react";
import {
  CARD_H,
  CARD_W,
  clampXform,
  type LayerGeom,
  type LayerKey,
  type Xform,
} from "./model";

export const SNAP_PX = 6;
const ROT_SNAP_DEG = 4;
const TAP_SLOP_PX = 4;
const DOUBLE_TAP_MS = 300;
const WHEEL_COMMIT_MS = 300;

type Pt = { x: number; y: number };

export type TapInfo = { wasSelected: boolean; double: boolean };

export type LayerHandle = {
  key: LayerKey;
  xf: Xform; // committed transform
  geom: LayerGeom;
  /** node that receives the transform */
  node: RefObject<HTMLElement | SVGElement | null>;
  css: (t: Xform) => string;
  /** unscaled size of the layer box in card px */
  size: () => { w: number; h: number };
  onTap?: (info: TapInfo) => void;
};

export type EngineHost = {
  scale: number; // card px -> screen px
  selection: LayerKey | null;
  card: HTMLElement | null;
  stage: HTMLElement | null;
  box: HTMLElement | null;
  guideV: HTMLElement | null;
  guideH: HTMLElement | null;
  select: (key: LayerKey | null) => void;
  commit: (key: LayerKey, t: Xform, mergeKey?: string) => void;
};

type Gesture = {
  key: LayerKey;
  mode: "drag" | "handle";
  pointers: Map<number, Pt>;
  base: Xform;
  cur: Xform;
  start: Pt;
  baseDist: number;
  baseAng: number;
  pivot: Pt;
  moved: boolean;
  travel: number;
  wasSelected: boolean;
  snapX: boolean;
  snapY: boolean;
};

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (a: Pt, b: Pt) => Math.atan2(b.y - a.y, b.x - a.x);
const deg = (r: number) => (r * 180) / Math.PI;

function sameXf(a: Xform, b: Xform): boolean {
  return (
    Math.abs(a.x - b.x) < 1e-6 &&
    Math.abs(a.y - b.y) < 1e-6 &&
    Math.abs(a.scale - b.scale) < 1e-6 &&
    Math.abs(a.rotate - b.rotate) < 1e-6
  );
}

export class TransformEngine {
  host: EngineHost | null = null;
  private layers = new Map<LayerKey, RefObject<LayerHandle | null>>();
  private g: Gesture | null = null;
  private raf = 0;
  private lastTap = { key: "", at: 0 };
  private wheel: { key: LayerKey; t: Xform; timer: number } | null = null;
  /** dev/test hook: counts DOM writes per gesture frame */
  frames = 0;

  setHost(host: EngineHost): void {
    this.host = host;
  }

  register(key: LayerKey, h: RefObject<LayerHandle | null>): () => void {
    this.layers.set(key, h);
    return () => {
      if (this.layers.get(key) === h) this.layers.delete(key);
    };
  }

  handle(key: LayerKey | null): LayerHandle | null {
    return key ? (this.layers.get(key)?.current ?? null) : null;
  }

  get active(): boolean {
    return !!this.g;
  }

  // ----- selection box ---------------------------------------------------

  /** Position the selection box for `key` at transform `t` (card px space). */
  writeBox(key: LayerKey | null, t?: Xform): void {
    const box = this.host?.box;
    if (!box) return;
    const h = this.handle(key);
    if (!h) {
      box.style.display = "none";
      return;
    }
    const xf = t ?? h.xf;
    const { w, h: hh } = h.size();
    const cx = h.geom.origin.x + xf.x / h.geom.units;
    const cy = h.geom.origin.y + xf.y / h.geom.units;
    box.style.display = "block";
    box.style.width = `${w * xf.scale}px`;
    box.style.height = `${hh * xf.scale}px`;
    box.style.transform = `translate(calc(-50% + ${cx}px), calc(-50% + ${cy}px)) rotate(${xf.rotate}deg)`;
    // keep the handle on the corner that is most inside the card, so it is
    // always reachable (not while it is being dragged)
    const handle = box.querySelector<HTMLElement>("[data-xf-handle]");
    if (handle && this.g?.mode !== "handle") {
      const r = (xf.rotate * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      const hw = (w * xf.scale) / 2;
      const hh2 = (hh * xf.scale) / 2;
      let best: [number, number] = [1, 1];
      let bestScore = -Infinity;
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const px = cx + sx * hw * cos - sy * hh2 * sin;
        const py = cy + sx * hw * sin + sy * hh2 * cos;
        const score = Math.min(CARD_W / 2 - Math.abs(px), CARD_H / 2 - Math.abs(py));
        // prefer bottom-right when it is comfortably inside
        const bias = sx === 1 && sy === 1 ? 12 : 0;
        if (score + bias > bestScore) {
          bestScore = score + bias;
          best = [sx, sy];
        }
      }
      handle.style.left = best[0] > 0 ? "100%" : "0%";
      handle.style.top = best[1] > 0 ? "100%" : "0%";
    }
  }

  /** Screen-space bounding rect of the selected layer, relative to the stage. */
  selectionRect(
    key: LayerKey | null,
  ): { x: number; y: number; w: number; h: number } | null {
    const h = this.handle(key);
    const k = this.host?.scale ?? 1;
    if (!h) return null;
    const { w, h: hh } = h.size();
    const sw = w * h.xf.scale;
    const sh = hh * h.xf.scale;
    const r = (h.xf.rotate * Math.PI) / 180;
    const bw = Math.abs(sw * Math.cos(r)) + Math.abs(sh * Math.sin(r));
    const bh = Math.abs(sw * Math.sin(r)) + Math.abs(sh * Math.cos(r));
    const cx = CARD_W / 2 + h.geom.origin.x + h.xf.x / h.geom.units;
    const cy = CARD_H / 2 + h.geom.origin.y + h.xf.y / h.geom.units;
    return {
      x: (cx - bw / 2) * k,
      y: (cy - bh / 2) * k,
      w: bw * k,
      h: bh * k,
    };
  }

  // ----- pointer handling ------------------------------------------------

  onPointerDown = (e: React.PointerEvent<HTMLElement>): void => {
    const host = this.host;
    if (!host?.stage) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as Element;
    if (target.closest("[data-no-gesture]")) return;

    // extra finger joins the running gesture (pinch can start anywhere)
    if (this.g) {
      if (this.g.mode === "drag" && this.g.pointers.size < 2) {
        this.capture(e);
        this.g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.rebase();
      }
      return;
    }

    this.flushWheel();
    const handleEl = target.closest("[data-xf-handle]");
    const layerEl = target.closest<HTMLElement>("[data-layer-key]");
    let key: LayerKey | null = null;
    let mode: Gesture["mode"] = "drag";
    if (handleEl && host.selection) {
      key = host.selection;
      mode = "handle";
    } else if (layerEl?.dataset.layerKey) {
      key = layerEl.dataset.layerKey;
    }
    const h = this.handle(key);
    if (!key || !h) {
      if (target.closest("[data-card-surface]")) host.select(null);
      return;
    }
    e.preventDefault();
    const wasSelected = host.selection === key;
    if (!wasSelected) host.select(key);
    this.capture(e);

    const p = { x: e.clientX, y: e.clientY };
    this.g = {
      key,
      mode,
      pointers: new Map([[e.pointerId, p]]),
      base: { ...h.xf },
      cur: { ...h.xf },
      start: p,
      baseDist: 1,
      baseAng: 0,
      pivot: p,
      moved: false,
      travel: 0,
      wasSelected,
      snapX: false,
      snapY: false,
    };
    this.rebase();
    host.stage.dataset.gesturing = "true";
  };

  onPointerMove = (e: React.PointerEvent<HTMLElement>): void => {
    const g = this.g;
    if (!g || !g.pointers.has(e.pointerId)) return;
    const prev = g.pointers.get(e.pointerId)!;
    g.travel += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.travel > TAP_SLOP_PX) g.moved = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  };

  onPointerUp = (e: React.PointerEvent<HTMLElement>): void => {
    const g = this.g;
    if (!g || !g.pointers.has(e.pointerId)) return;
    g.cur = this.compute();
    g.pointers.delete(e.pointerId);
    if (g.pointers.size > 0) {
      this.rebase();
      return;
    }
    this.end(e.type === "pointercancel");
  };

  private capture(e: React.PointerEvent<HTMLElement>) {
    try {
      this.host?.stage?.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  }

  /** New baseline whenever the pointer count changes (no jumps). */
  private rebase() {
    const g = this.g;
    const host = this.host;
    if (!g || !host) return;
    g.base = { ...g.cur };
    const pts = [...g.pointers.values()];
    if (g.mode === "handle") {
      const h = this.handle(g.key);
      const rect = host.card?.getBoundingClientRect();
      if (h && rect) {
        const k = host.scale;
        g.pivot = {
          x:
            rect.left +
            (CARD_W / 2 + h.geom.origin.x + g.base.x / h.geom.units) * k,
          y:
            rect.top +
            (CARD_H / 2 + h.geom.origin.y + g.base.y / h.geom.units) * k,
        };
      }
      g.baseDist = dist(pts[0], g.pivot) || 1;
      g.baseAng = ang(g.pivot, pts[0]);
      return;
    }
    if (pts.length >= 2) {
      g.start = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      g.baseDist = dist(pts[0], pts[1]) || 1;
      g.baseAng = ang(pts[0], pts[1]);
      g.moved = true;
    } else if (pts.length === 1) {
      g.start = pts[0];
    }
  }

  private compute(): Xform {
    const g = this.g!;
    const host = this.host!;
    const h = this.handle(g.key);
    if (!h) return g.cur;
    const k = host.scale || 1;
    const u = h.geom.units;
    const pts = [...g.pointers.values()];
    const t: Xform = { ...g.base };
    let rotating = false;

    if (g.mode === "handle") {
      const p = pts[0];
      t.scale = g.base.scale * (dist(p, g.pivot) / g.baseDist);
      t.rotate = g.base.rotate + deg(ang(g.pivot, p) - g.baseAng);
      rotating = true;
    } else if (pts.length >= 2) {
      const mid = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      t.x = g.base.x + ((mid.x - g.start.x) / k) * u;
      t.y = g.base.y + ((mid.y - g.start.y) / k) * u;
      t.scale = g.base.scale * (dist(pts[0], pts[1]) / g.baseDist);
      t.rotate = g.base.rotate + deg(ang(pts[0], pts[1]) - g.baseAng);
      rotating = true;
    } else if (pts.length === 1) {
      t.x = g.base.x + ((pts[0].x - g.start.x) / k) * u;
      t.y = g.base.y + ((pts[0].y - g.start.y) / k) * u;
    }

    if (rotating) {
      const near = Math.round(t.rotate / 90) * 90;
      if (Math.abs(t.rotate - near) < ROT_SNAP_DEG) t.rotate = near;
    }

    const c = clampXform(t, h.geom);
    // snap the layer centre to the centre lines through its origin
    g.snapX = g.mode === "drag" && Math.abs((c.x / u) * k) < SNAP_PX;
    g.snapY = g.mode === "drag" && Math.abs((c.y / u) * k) < SNAP_PX;
    if (g.snapX) c.x = 0;
    if (g.snapY) c.y = 0;
    return c;
  }

  private frame = () => {
    this.raf = 0;
    const g = this.g;
    if (!g) return;
    g.cur = this.compute();
    this.write(g.key, g.cur);
    this.writeGuides(g);
    this.frames++;
  };

  private write(key: LayerKey, t: Xform) {
    const h = this.handle(key);
    const node = h?.node.current;
    if (!h || !node) return;
    node.style.transform = h.css(t);
    if (this.host?.selection === key) this.writeBox(key, t);
  }

  private writeGuides(g: Gesture | null) {
    const host = this.host;
    if (!host) return;
    const h = g ? this.handle(g.key) : null;
    const show = (el: HTMLElement | null, on: boolean, prop: "left" | "top", v: number) => {
      if (!el) return;
      el.style.display = on ? "block" : "none";
      if (on) el.style[prop] = `${v}px`;
    };
    show(
      host.guideV,
      !!g?.snapX && !!h && g.moved,
      "left",
      CARD_W / 2 + (h?.geom.origin.x ?? 0),
    );
    show(
      host.guideH,
      !!g?.snapY && !!h && g.moved,
      "top",
      CARD_H / 2 + (h?.geom.origin.y ?? 0),
    );
  }

  private end(cancelled: boolean) {
    const g = this.g;
    const host = this.host;
    this.g = null;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.writeGuides(null);
    if (host?.stage) delete host.stage.dataset.gesturing;
    if (!g || !host) return;
    const h = this.handle(g.key);
    if (!h) return;

    if (g.moved && !cancelled) {
      this.write(g.key, g.cur);
      if (!sameXf(g.cur, h.xf)) host.commit(g.key, g.cur);
      return;
    }
    // restore the committed transform (cancel / tap)
    this.write(g.key, h.xf);
    if (cancelled || g.mode === "handle") return;

    const now = performance.now();
    const double =
      this.lastTap.key === g.key && now - this.lastTap.at < DOUBLE_TAP_MS;
    this.lastTap = double ? { key: "", at: 0 } : { key: g.key, at: now };
    h.onTap?.({ wasSelected: g.wasSelected, double });
  }

  // ----- wheel (desktop) -------------------------------------------------

  onWheel = (e: WheelEvent): void => {
    const host = this.host;
    if (!host || this.g) return;
    const layerEl = (e.target as Element).closest<HTMLElement>(
      "[data-layer-key]",
    );
    const key = host.selection ?? layerEl?.dataset.layerKey ?? null;
    const h = this.handle(key);
    if (!key || !h) return;
    e.preventDefault();
    if (host.selection !== key) host.select(key);
    const base = this.wheel?.key === key ? this.wheel.t : h.xf;
    const d = e.deltaY || e.deltaX;
    const unit = e.deltaMode === 1 ? 16 : 1;
    const t = { ...base };
    if (e.shiftKey || e.altKey) t.rotate = base.rotate + d * unit * 0.15;
    else t.scale = base.scale * Math.exp(-d * unit * 0.0015);
    const c = clampXform(t, h.geom);
    this.write(key, c);
    if (this.wheel) window.clearTimeout(this.wheel.timer);
    this.wheel = {
      key,
      t: c,
      timer: window.setTimeout(() => this.flushWheel(), WHEEL_COMMIT_MS),
    };
  };

  flushWheel(): void {
    const w = this.wheel;
    if (!w) return;
    window.clearTimeout(w.timer);
    this.wheel = null;
    this.host?.commit(w.key, w.t, `wheel:${w.key}`);
  }

  dispose(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.wheel) window.clearTimeout(this.wheel.timer);
    this.g = null;
    this.wheel = null;
  }
}
