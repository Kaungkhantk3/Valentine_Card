// [wp3] Memoised layer views. Geometry and styles match CardRenderer exactly
// (320px card) so the editor is WYSIWYG with the receiver / exported image.
// Each layer registers a handle with the TransformEngine; during gestures the
// engine writes `style.transform` directly, React only renders on commit.

import { memo, useContext, useLayoutEffect, useRef, type RefObject } from "react";
import { Plus } from "lucide-react";
import { SHAPES } from "../shapes";
import type { StickerLayer, TextLayer } from "../types";
import type { TEMPLATE_FRAME } from "../templates";
import { fontClassFor } from "../../../lib/card";
import { EngineContext } from "./engineContext";
import type { LayerHandle, TapInfo } from "./engine";
import {
  CARD_H,
  CARD_W,
  F,
  FREE_PHOTO_PX,
  STICKER_PX,
  framePhotoCss,
  htmlLayerCss,
  layerKey,
  type EditorPhoto,
  type LayerGeom,
  type LayerKey,
  type Xform,
} from "./model";

export type TapHandler = (key: LayerKey, info: TapInfo) => void;

function useLayerHandle(
  key: LayerKey,
  node: RefObject<HTMLElement | SVGElement | null>,
  xf: Xform,
  geom: LayerGeom,
  css: (t: Xform) => string,
  size: () => { w: number; h: number },
  onTap?: TapHandler,
) {
  const engine = useContext(EngineContext);
  const handle = useRef<LayerHandle | null>(null);
  useLayoutEffect(() => {
    handle.current = {
      key,
      xf,
      geom,
      node,
      css,
      size,
      onTap: onTap ? (info) => onTap(key, info) : undefined,
    };
  });
  useLayoutEffect(() => engine?.register(key, handle), [engine, key]);
}

const STICKER_GEOM: LayerGeom = {
  units: F,
  origin: { x: 0, y: 0 },
  minScale: 0.3,
  maxScale: 3,
  bound: { x: CARD_W / 2, y: CARD_H / 2 },
};
const stickerSize = () => ({ w: STICKER_PX, h: STICKER_PX });

export const StickerView = memo(function StickerView({
  s,
}: {
  s: StickerLayer;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = layerKey("sticker", s.id);
  const xf = { x: s.x, y: s.y, scale: s.scale, rotate: s.rotate };
  useLayerHandle(key, ref, xf, STICKER_GEOM, cssHtml(STICKER_GEOM), stickerSize);
  return (
    <div
      ref={ref}
      data-layer-key={key}
      className="absolute left-1/2 top-1/2 cursor-grab"
      style={{
        width: STICKER_PX,
        height: STICKER_PX,
        transform: htmlLayerCss(xf, STICKER_GEOM),
        transformOrigin: "center",
        zIndex: 20 + (s.z ?? 0),
      }}
    >
      <img
        src={s.src}
        alt=""
        draggable={false}
        className="block w-full h-full select-none pointer-events-none"
      />
    </div>
  );
});

const cssCache = new WeakMap<LayerGeom, (t: Xform) => string>();
function cssHtml(g: LayerGeom) {
  let f = cssCache.get(g);
  if (!f) {
    f = (t: Xform) => htmlLayerCss(t, g);
    cssCache.set(g, f);
  }
  return f;
}

export const TextView = memo(function TextView({
  t,
  onTap,
  hidden,
}: {
  t: TextLayer;
  onTap: TapHandler;
  hidden?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = layerKey("text", t.id);
  const xf = { x: t.x, y: t.y, scale: t.scale, rotate: t.rotate };
  const size = () => ({
    w: ref.current?.offsetWidth ?? 0,
    h: ref.current?.offsetHeight ?? 0,
  });
  useLayerHandle(key, ref, xf, STICKER_GEOM, cssHtml(STICKER_GEOM), size, onTap);
  if (!t.content.trim()) return null;
  return (
    <div
      ref={ref}
      data-layer-key={key}
      className={`${fontClassFor(t.style)} cursor-grab select-none`}
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: htmlLayerCss(xf, STICKER_GEOM),
        transformOrigin: "center",
        textAlign: "center",
        color: t.color,
        fontSize: 16,
        fontWeight: 700,
        textShadow: "0 2px 10px rgba(0,0,0,0.6)",
        zIndex: 30 + (t.z ?? 0),
        maxWidth: "280px",
        wordWrap: "break-word",
        overflowWrap: "break-word",
        padding: "0 8px",
        visibility: hidden ? "hidden" : undefined,
      }}
    >
      {t.content}
    </div>
  );
});

const FREE_GEOM: LayerGeom = {
  units: 1 / F,
  origin: { x: 0, y: 0 },
  minScale: 0.3,
  maxScale: 2.5,
  bound: { x: CARD_W / 2, y: CARD_H / 2 },
};
const freeSize = () => ({ w: FREE_PHOTO_PX, h: FREE_PHOTO_PX });

export const FreePhotoView = memo(function FreePhotoView({
  i,
  p,
  clipId,
  onTap,
}: {
  i: number;
  p: EditorPhoto;
  clipId: string;
  onTap: TapHandler;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = layerKey("photo", i);
  const xf = { x: p.x, y: p.y, scale: p.scale, rotate: p.rotate };
  useLayerHandle(key, ref, xf, FREE_GEOM, cssHtml(FREE_GEOM), freeSize, onTap);
  return (
    <div
      ref={ref}
      data-layer-key={key}
      className="absolute left-1/2 top-1/2 cursor-grab"
      style={{
        width: FREE_PHOTO_PX,
        height: FREE_PHOTO_PX,
        transform: htmlLayerCss(xf, FREE_GEOM),
        transformOrigin: "center",
        zIndex: 15,
      }}
    >
      <svg width={0} height={0} className="absolute" aria-hidden>
        <defs>
          <clipPath id={clipId}>
            <path d={SHAPES[p.shape].svgPath} transform="scale(2, 2)" />
          </clipPath>
        </defs>
      </svg>
      <img
        src={p.previewUrl}
        alt=""
        draggable={false}
        className="block w-full h-full select-none pointer-events-none"
        style={{ objectFit: "cover", clipPath: `url(#${clipId})` }}
      />
    </div>
  );
});

function frameGeom(fr: TEMPLATE_FRAME): LayerGeom {
  return {
    units: 1,
    origin: {
      x: (fr.x + fr.w / 2) / F - CARD_W / 2,
      y: (fr.y + fr.h / 2) / F - CARD_H / 2,
    },
    minScale: 0.3,
    maxScale: 2.5,
    bound: { x: fr.w / F, y: fr.h / F },
  };
}

/** Photo inside a template frame: an <image> in the 1080x1920 card SVG. */
export const FramePhotoView = memo(function FramePhotoView({
  i,
  p,
  fr,
  clipId,
  onTap,
}: {
  i: number;
  p: EditorPhoto;
  fr: TEMPLATE_FRAME;
  clipId: string;
  onTap: TapHandler;
}) {
  const ref = useRef<SVGImageElement>(null);
  const key = layerKey("photo", i);
  const xf = { x: p.x, y: p.y, scale: p.scale, rotate: p.rotate };
  const geom = frameGeom(fr);
  const size = () => ({ w: fr.w / F, h: fr.h / F });
  // the pointer hit area is FrameSlot (same data-layer-key); this registers
  // the <image> node the engine transforms
  useLayerHandle(key, ref, xf, geom, framePhotoCss, size, onTap);
  return (
    <g>
      <clipPath id={clipId}>
        <path
          d={SHAPES[p.shape].svgPath}
          transform={`translate(${fr.x}, ${fr.y}) scale(${fr.w / 100}, ${fr.h / 100})`}
        />
      </clipPath>
      <image
        ref={ref}
        href={p.previewUrl}
        x={fr.x}
        y={fr.y}
        width={fr.w}
        height={fr.h}
        preserveAspectRatio={
          p.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"
        }
        clipPath={`url(#${clipId})`}
        style={{
          transformOrigin: `${fr.x + fr.w / 2}px ${fr.y + fr.h / 2}px`,
          transform: framePhotoCss(xf),
        }}
      />
    </g>
  );
});

/** Hit area for a template frame: drag target when filled, "add" when empty. */
export const FrameSlot = memo(function FrameSlot({
  i,
  fr,
  filled,
  onPick,
  label,
}: {
  i: number;
  fr: TEMPLATE_FRAME;
  filled: boolean;
  onPick: (frameIndex: number) => void;
  label: string;
}) {
  const key = layerKey("photo", i);
  const style = {
    left: `${(fr.x / 1080) * 100}%`,
    top: `${(fr.y / 1920) * 100}%`,
    width: `${(fr.w / 1080) * 100}%`,
    height: `${(fr.h / 1920) * 100}%`,
    zIndex: 1,
  };
  if (filled) {
    return (
      <div
        data-layer-key={key}
        className="absolute cursor-grab"
        style={style}
      />
    );
  }
  return (
    <button
      type="button"
      data-no-gesture
      onClick={() => onPick(i)}
      aria-label={`${label} (frame ${i + 1})`}
      className="absolute flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-white/80 bg-white/25 text-white backdrop-blur-[1px] transition hover:bg-white/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
      style={style}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-pink-500 shadow">
        <Plus className="h-5 w-5" />
      </span>
      <span className="text-[10px] font-extrabold drop-shadow">{label}</span>
    </button>
  );
});
