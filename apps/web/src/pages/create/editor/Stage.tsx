// [wp3] Editor stage: the 320px card (scaled to fit), the layers, selection
// box with a single scale/rotate handle, snap guides, docked layer toolbar,
// keyboard shortcuts and an aria-live announcement of the selected layer.

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BringToFront,
  Copy,
  Expand,
  ImagePlus,
  Pencil,
  RotateCw,
  SendToBack,
  Shapes,
  Shrink,
  Trash2,
} from "lucide-react";
import type { EditorActions } from "./actions";
import { canDuplicate, canReorder } from "./actions";
import { TransformEngine, type TapInfo } from "./engine";
import { EngineContext } from "./engineContext";
import {
  FramePhotoView,
  FrameSlot,
  FreePhotoView,
  StickerView,
  TextView,
} from "./layers";
import {
  CARD_H,
  CARD_W,
  MAIN_TEXT_ID,
  backgroundSrc,
  describeLayer,
  geomFor,
  getTpl,
  getXform,
  isFreePlacement,
  layerKey,
  layerOrder,
  parseKey,
  visiblePhotoEntries,
  type EditorDoc,
  type LayerKey,
  type Xform,
} from "./model";
import type { EditorCopy } from "./copy";

type StageProps = {
  doc: EditorDoc;
  selection: LayerKey | null;
  actions: EditorActions;
  copy: EditorCopy;
  editingTextId: string | null;
  onEditText: (id: string) => void;
  onPickPhoto: (frameIndex?: number) => void;
  /** max card scale (desktop keeps the card a sensible size) */
  maxScale?: number;
};

// Space kept free next to the card for the layer toolbar, so it never covers
// the card. It is reserved even with nothing selected: otherwise the card would
// change size every time a layer is tapped.
const DOCK = 58; // one line of 40px buttons + padding + gap to the card
const DOCK_WIDE = 100; // two columns, when the stage is too short for one
const TOOLBAR_LENGTH = 228; // the longest toolbar (5 buttons)

type StageFit = {
  /** card scale */
  k: number;
  /** where the toolbar goes: left of the card or above it */
  dock: "side" | "top";
  /** side dock only: wrap the buttons into two columns */
  wide: boolean;
  /** card offset from the centre that makes room for the toolbar */
  dx: number;
  dy: number;
};

/** Pick the toolbar side that leaves the larger card. */
function fitStage(w: number, h: number, maxScale: number): StageFit {
  const wide = h < TOOLBAR_LENGTH;
  const rail = wide ? DOCK_WIDE : DOCK;
  const side = Math.min((w - rail) / CARD_W, h / CARD_H, maxScale);
  const top = Math.min(w / CARD_W, (h - DOCK) / CARD_H, maxScale);
  const dock = side >= top ? "side" : "top";
  const k = Math.max(side, top, 0.05);
  // stay centred when the free space around the card is already enough
  return {
    k,
    dock,
    wide,
    dx: dock === "side" ? Math.max(0, rail - (w - CARD_W * k) / 2) : 0,
    dy: dock === "top" ? Math.max(0, DOCK - (h - CARD_H * k) / 2) : 0,
  };
}

function useStageFit(
  ref: React.RefObject<HTMLElement | null>,
  maxScale: number,
): StageFit {
  const [size, setSize] = useState({ w: CARD_W + 2 * DOCK, h: CARD_H });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      setSize((cur) => (cur.w === w && cur.h === h ? cur : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return useMemo(
    () => fitStage(size.w, size.h, maxScale),
    [size, maxScale],
  );
}

function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)
  );
}

export default function Stage({
  doc,
  selection,
  actions,
  copy,
  editingTextId,
  onEditText,
  onPickPhoto,
  maxScale = 1.25,
}: StageProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const guideVRef = useRef<HTMLDivElement>(null);
  const guideHRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const { k, dock, wide, dx, dy } = useStageFit(areaRef, maxScale);
  const [engine] = useState(() => new TransformEngine());
  const uidRaw = useId();
  const uid = uidRaw.replace(/[^a-zA-Z0-9_-]/g, "");

  const tpl = getTpl(doc.templateId);
  const free = isFreePlacement(tpl);
  const photos = visiblePhotoEntries(doc);

  // latest values for stable callbacks
  const live = useRef({ doc, selection, actions, onEditText });
  useLayoutEffect(() => {
    live.current = { doc, selection, actions, onEditText };
  });

  // engine host (refs + callbacks), updated after every render
  useLayoutEffect(() => {
    engine.setHost({
      scale: k,
      selection,
      card: cardRef.current,
      stage: stageRef.current,
      box: boxRef.current,
      guideV: guideVRef.current,
      guideH: guideHRef.current,
      select: (key) => live.current.actions.select(key),
      commit: (key, t, mergeKey) =>
        live.current.actions.setTransform(key, t, mergeKey),
    });
  });

  useEffect(() => () => engine.dispose(), [engine]);

  // non-passive wheel listener (desktop zoom/rotate)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    el.addEventListener("wheel", engine.onWheel, { passive: false });
    return () => el.removeEventListener("wheel", engine.onWheel);
  }, [engine]);

  const onTap = useCallback((key: LayerKey, info: TapInfo) => {
    const { kind, id } = parseKey(key);
    const { actions: a, onEditText: edit } = live.current;
    if (kind === "photo" && info.double) a.togglePhotoFit(Number(id));
    if (kind === "text" && (info.wasSelected || info.double)) edit(id);
  }, []);

  // selection box placement after each committed render
  useLayoutEffect(() => {
    engine.writeBox(selection);
    if (handleRef.current) {
      handleRef.current.style.transform = `translate(-50%, -50%) scale(${1 / k})`;
    }
    if (boxRef.current) {
      boxRef.current.style.borderWidth = `${1.5 / k}px`;
    }
  });

  // ----- keyboard ---------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const { doc: d, selection: sel, actions: a, onEditText: edit } =
        live.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;
      if (mod && (key === "z" || key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) a.redo();
        else a.undo();
        return;
      }
      if (mod && (key === "y" || key === "Y")) {
        e.preventDefault();
        a.redo();
        return;
      }
      const inStage = stageRef.current?.contains(document.activeElement);
      if (key === "Tab" && inStage && !mod && !e.altKey) {
        const order = layerOrder(d);
        if (order.length === 0) return;
        const at = sel ? order.indexOf(sel) : -1;
        const next = at + (e.shiftKey ? -1 : 1);
        if (next < 0 || next >= order.length) {
          a.select(null);
          return; // let focus leave the stage
        }
        e.preventDefault();
        a.select(order[next]);
        return;
      }
      if (!sel) return;
      if (key === "Escape") {
        e.preventDefault();
        a.select(null);
        return;
      }
      if (key === "Delete" || key === "Backspace") {
        e.preventDefault();
        a.remove(sel);
        return;
      }
      if (key === "Enter" && parseKey(sel).kind === "text") {
        e.preventDefault();
        edit(parseKey(sel).id);
        return;
      }
      const dirs: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const dir = dirs[key];
      if (!dir) return;
      e.preventDefault();
      const xf = getXform(d, sel);
      if (!xf) return;
      const step = e.shiftKey ? 10 : 1; // card px
      const u = geomFor(d, sel).units;
      const t: Xform = {
        ...xf,
        x: xf.x + dir[0] * step * u,
        y: xf.y + dir[1] * step * u,
      };
      a.setTransform(sel, t, `nudge:${sel}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ----- render -------------------------------------------------------------
  const selKind = selection ? parseKey(selection).kind : null;
  const selId = selection ? parseKey(selection).id : null;
  const selPhoto =
    selKind === "photo" ? (doc.photos[Number(selId)] ?? null) : null;
  const announce = selection
    ? `Selected ${describeLayer(doc, selection)}. Arrow keys move, Delete removes, Escape deselects.`
    : "";

  const sortedStickers = useMemo(
    () => doc.stickers.slice().sort((a, b) => a.z - b.z),
    [doc.stickers],
  );
  const sortedText = useMemo(
    () => doc.textLayers.slice().sort((a, b) => a.z - b.z),
    [doc.textLayers],
  );

  const toolBtn =
    "flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition hover:bg-pink-50 active:scale-90 disabled:opacity-30 disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500";

  return (
    <EngineContext.Provider value={engine}>
      <div
        ref={areaRef}
        className="relative flex h-full w-full items-center justify-center"
      >
        <div
          ref={stageRef}
          role="group"
          aria-roledescription="card editor"
          aria-label={`${copy.appName} preview. Tab cycles layers.`}
          tabIndex={0}
          className="group/stage relative shrink-0 touch-none select-none rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-pink-300/70"
          style={{ width: CARD_W * k, height: CARD_H * k, left: dx, top: dy }}
          onPointerDown={engine.onPointerDown}
          onPointerMove={engine.onPointerMove}
          onPointerUp={engine.onPointerUp}
          onPointerCancel={engine.onPointerUp}
        >
          <div
            className="absolute left-0 top-0"
            style={{
              width: CARD_W,
              height: CARD_H,
              transform: `scale(${k})`,
              transformOrigin: "0 0",
            }}
          >
            {/* the card (clipped like the exported image) */}
            <div
              ref={cardRef}
              data-card-surface
              className="absolute inset-0 isolate overflow-hidden rounded-2xl bg-[#111] shadow-2xl shadow-pink-300/40 ring-1 ring-black/5"
            >
              {/* [wp4] theme template or the user's own (baked) background */}
              <img
                // src={tpl.backgroundSrc}
                src={backgroundSrc(doc) || undefined}
                alt=""
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />

              {!free && (
                <svg
                  viewBox="0 0 1080 1920"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {photos.map(([i, p]) => {
                    const fr = tpl.frames?.[i];
                    if (!fr) return null;
                    return (
                      <FramePhotoView
                        key={p.id}
                        i={i}
                        p={p}
                        fr={fr}
                        clipId={`${uid}-fc-${i}`}
                        onTap={onTap}
                      />
                    );
                  })}
                </svg>
              )}

              {!free &&
                (tpl.frames ?? []).map((fr, i) => (
                  <FrameSlot
                    key={`slot-${i}`}
                    i={i}
                    fr={fr}
                    filled={!!doc.photos[i]}
                    onPick={onPickPhoto}
                    label={copy.addPhotoToFrame}
                  />
                ))}

              {free &&
                photos.map(([i, p]) => (
                  <FreePhotoView
                    key={p.id}
                    i={i}
                    p={p}
                    clipId={`${uid}-pc-${i}`}
                    onTap={onTap}
                  />
                ))}

              {sortedStickers.map((s) => (
                <StickerView key={s.id} s={s} />
              ))}

              {sortedText.map((t) => (
                <TextView
                  key={t.id}
                  t={t}
                  onTap={onTap}
                  hidden={editingTextId === t.id}
                />
              ))}

              {free && photos.length === 0 && (
                <button
                  type="button"
                  data-no-gesture
                  onClick={() => onPickPhoto()}
                  className="absolute left-1/2 top-[30%] z-[5] flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/90 px-4 py-2 text-sm font-extrabold text-pink-600 shadow-lg transition active:scale-95 motion-reduce:transition-none"
                >
                  <ImagePlus className="h-4 w-4" />
                  {copy.addPhotoCta}
                </button>
              )}
            </div>

            {/* overlay: guides + selection box (not clipped) */}
            <div className="pointer-events-none absolute inset-0">
              <div
                ref={guideVRef}
                className="absolute top-0 bottom-0 w-px -translate-x-1/2 bg-fuchsia-500/90"
                style={{ display: "none" }}
              />
              <div
                ref={guideHRef}
                className="absolute left-0 right-0 h-px -translate-y-1/2 bg-fuchsia-500/90"
                style={{ display: "none" }}
              />
              <div
                ref={boxRef}
                className="absolute left-1/2 top-1/2 rounded-md border-white shadow-[0_0_0_1px_rgb(var(--ed-pink-500,236_72_153)/0.9)]"
                style={{ display: "none", borderStyle: "solid", transformOrigin: "center" }}
              >
                <div
                  ref={handleRef}
                  data-xf-handle
                  role="presentation"
                  className="pointer-events-auto absolute left-full top-full flex h-11 w-11 cursor-nwse-resize items-center justify-center"
                  style={{ touchAction: "none" }}
                  title="Drag to resize and rotate"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-pink-500 text-white shadow-md">
                    <RotateCw className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* layer toolbar (unscaled, docked beside or above the card) */}
          {selection && (
            <div
              data-no-gesture
              role="toolbar"
              aria-label="Layer actions"
              aria-orientation={dock === "side" ? "vertical" : "horizontal"}
              className={[
                "absolute z-50 items-center gap-0.5 border border-white bg-white/95 p-1 shadow-xl shadow-pink-900/10 backdrop-blur transition-opacity duration-150 group-data-[gesturing=true]/stage:pointer-events-none group-data-[gesturing=true]/stage:opacity-0 motion-reduce:transition-none",
                dock === "top"
                  ? "bottom-full left-1/2 mb-2 flex -translate-x-1/2 rounded-full"
                  : "right-full top-1/2 mr-2 -translate-y-1/2",
                dock === "side" &&
                  (wide
                    ? "grid grid-cols-[repeat(2,2.5rem)] rounded-3xl"
                    : "flex flex-col rounded-full"),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {selKind === "photo" && selPhoto && (
                <>
                  <button
                    type="button"
                    className={toolBtn}
                    aria-label="Replace photo"
                    title="Replace photo"
                    onClick={() => onPickPhoto(Number(selId))}
                  >
                    <ImagePlus className="h-[18px] w-[18px]" />
                  </button>
                  <button
                    type="button"
                    className={toolBtn}
                    aria-label={`Change shape (now ${selPhoto.shape})`}
                    title="Change shape"
                    onClick={() => actions.setPhotoShape(Number(selId))}
                  >
                    <Shapes className="h-[18px] w-[18px]" />
                  </button>
                  {!free && (
                    <button
                      type="button"
                      className={toolBtn}
                      aria-label={
                        selPhoto.fit === "cover"
                          ? "Fit whole photo"
                          : "Fill frame"
                      }
                      title={
                        selPhoto.fit === "cover"
                          ? "Fit whole photo"
                          : "Fill frame"
                      }
                      onClick={() => actions.togglePhotoFit(Number(selId))}
                    >
                      {selPhoto.fit === "cover" ? (
                        <Shrink className="h-[18px] w-[18px]" />
                      ) : (
                        <Expand className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  )}
                </>
              )}
              {selKind === "text" && selId && (
                <button
                  type="button"
                  className={toolBtn}
                  aria-label="Edit text"
                  title="Edit text"
                  onClick={() => onEditText(selId)}
                >
                  <Pencil className="h-[18px] w-[18px]" />
                </button>
              )}
              {selKind !== "photo" && selection && (
                <button
                  type="button"
                  className={toolBtn}
                  aria-label="Duplicate"
                  title="Duplicate"
                  disabled={!canDuplicate(doc, selection)}
                  onClick={() => actions.duplicate(selection)}
                >
                  <Copy className="h-[18px] w-[18px]" />
                </button>
              )}
              {(selKind !== "photo" || free) && selection && (
                <>
                  <button
                    type="button"
                    className={toolBtn}
                    aria-label="Bring forward"
                    title="Bring forward"
                    disabled={!canReorder(doc, selection, 1)}
                    onClick={() => actions.bringForward(selection)}
                  >
                    <BringToFront className="h-[18px] w-[18px]" />
                  </button>
                  <button
                    type="button"
                    className={toolBtn}
                    aria-label="Send backward"
                    title="Send backward"
                    disabled={!canReorder(doc, selection, -1)}
                    onClick={() => actions.sendBackward(selection)}
                  >
                    <SendToBack className="h-[18px] w-[18px]" />
                  </button>
                </>
              )}
              {!(dock === "side" && wide) && (
                <span
                  className={
                    dock === "side"
                      ? "my-0.5 h-px w-6 bg-slate-200"
                      : "mx-0.5 h-6 w-px bg-slate-200"
                  }
                  aria-hidden
                />
              )}
              <button
                type="button"
                className={`${toolBtn} text-rose-500 hover:bg-rose-50`}
                aria-label={
                  selection === layerKey("text", MAIN_TEXT_ID)
                    ? "Clear message"
                    : "Delete"
                }
                title="Delete"
                onClick={() => selection && actions.remove(selection)}
              >
                <Trash2 className="h-[18px] w-[18px]" />
              </button>
            </div>
          )}
        </div>

        <div className="sr-only" aria-live="polite" role="status">
          {announce}
        </div>
      </div>
    </EngineContext.Provider>
  );
}
