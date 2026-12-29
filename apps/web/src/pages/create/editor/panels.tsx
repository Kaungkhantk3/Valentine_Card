// [wp3] Panel contents for the editor tabs (layout, photos, text, stickers,
// reveal). Replaces tabs/*.tsx (kept for reference, no longer imported).

import { Link } from "react-router-dom";
import {
  Check,
  EyeOff,
  HelpCircle,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Crop,
  Users,
} from "lucide-react";
// [wp4] templates / stickers come from the active theme
// import { templates } from "../templates";
// import { STICKERS } from "../stickers";
import { THEME_LIST, type ThemeId } from "../../../themes";
import { SHAPES, type ShapeId } from "../shapes";
import { SHAPE_ORDER } from "../constants";
import { fontClassFor } from "../../../lib/card";
import type { RevealType } from "../../reveal/types";
import type { EditorApi } from "./useEditor";
import {
  CUSTOM_ID,
  MAIN_TEXT_ID,
  MAX_STICKERS,
  MAX_TEXT_LAYERS,
  getTpl,
  hiddenPhotoCount,
  isFreePlacement,
  layerKey,
  parseKey,
  slotCount,
  visiblePhotoEntries,
} from "./model";
import { TEXT_STYLE_OPTIONS } from "./options";
import { ColorSwatches, PanelHeader, SectionLabel } from "./ui";

const card = "rounded-2xl border border-white bg-white shadow-sm";
const pill =
  "min-h-11 rounded-2xl border px-3 text-sm font-extrabold transition active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500";

// ---------------------------------------------------------------------------

// [wp4] occasion (theme) switcher
export function ThemeSwitcher({ api }: { api: EditorApi }) {
  const { doc, actions, copy } = api;
  return (
    <div
      role="radiogroup"
      aria-label={copy.occasionTitle}
      className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm"
    >
      {THEME_LIST.map((t) => {
        const on = t.id === doc.themeId;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => actions.setTheme(t.id)}
            className={[
              "flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-extrabold transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500",
              on
                ? "bg-pink-500 text-white shadow-md shadow-pink-200"
                : "text-slate-500 hover:bg-pink-50",
            ].join(" ")}
          >
            <span aria-hidden className="text-base leading-none">
              {t.emoji}
            </span>
            <span className="truncate">{SHORT_THEME_NAME[t.id]}</span>
          </button>
        );
      })}
    </div>
  );
}

const SHORT_THEME_NAME: Record<ThemeId, string> = {
  valentine: "Valentine",
  christmas: "Christmas",
  newyear: "New Year",
};

// [wp4] "Upload your own" tile (or the current own background)
function CustomBgTile({
  api,
  onUpload,
}: {
  api: EditorApi;
  onUpload: () => void;
}) {
  const { doc, actions, copy, bgBusy } = api;
  const tile =
    "group relative flex aspect-[9/16] w-full flex-col items-center justify-center overflow-hidden rounded-xl border-2 transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500";
  if (!doc.bg) {
    return (
      <button
        type="button"
        onClick={onUpload}
        disabled={bgBusy}
        aria-label={`${copy.uploadOwn}: ${copy.uploadOwnHint}`}
        className={`${tile} gap-1 border-dashed border-pink-300 bg-pink-50/80 p-1 text-pink-600 hover:bg-pink-100/70`}
      >
        {bgBusy ? (
          <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm">
            <Upload className="h-[18px] w-[18px]" />
          </span>
        )}
        <span className="text-center text-[11px] font-extrabold leading-tight">
          {copy.uploadOwn}
        </span>
      </button>
    );
  }
  const selected = doc.templateId === CUSTOM_ID;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${copy.yourBackground} (free placement)`}
      onClick={() => (selected ? onUpload() : actions.setTemplate(CUSTOM_ID))}
      className={[
        tile,
        "bg-white p-0.5",
        selected
          ? "border-pink-500 shadow-md shadow-pink-200"
          : "border-transparent hover:border-pink-200",
      ].join(" ")}
    >
      <img
        src={doc.bg.previewUrl}
        alt=""
        draggable={false}
        className="h-full w-full rounded-[10px] object-cover"
      />
      <span className="absolute bottom-1 left-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">
        Yours
      </span>
      {selected && (
        <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white">
          <Check className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}

export function LayoutPanel({
  api,
  onUploadBg,
}: {
  api: EditorApi;
  onUploadBg: () => void;
}) {
  const { doc, actions, copy, theme } = api;
  // const list = Object.values(templates);
  const list = theme.templates;
  return (
    <div>
      <ThemeSwitcher api={api} />
      <PanelHeader
        eyebrow={copy.layoutTitle}
        title={getTpl(doc.templateId).name ?? "Layout"}
        aside={`${list.length} layouts`}
      />
      <div
        role="radiogroup"
        aria-label="Card layout"
        className="grid grid-cols-4 gap-2.5 sm:grid-cols-4"
      >
        {/* [wp4] the user's own background comes first */}
        <CustomBgTile api={api} onUpload={onUploadBg} />
        {list.map((t) => {
          const selected = t.id === doc.templateId;
          const slots = (t.frames?.length ?? 0) || "Free";
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${t.name ?? t.id} (${slots === "Free" ? "free placement" : `${slots} photos`})`}
              onClick={() => actions.setTemplate(t.id)}
              className={[
                "group relative overflow-hidden rounded-xl border-2 bg-white p-0.5 text-left transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500",
                selected
                  ? "border-pink-500 shadow-md shadow-pink-200"
                  : "border-transparent hover:border-pink-200",
              ].join(" ")}
            >
              <img
                src={t.backgroundSrc}
                alt=""
                loading="lazy"
                draggable={false}
                className="aspect-[9/16] w-full rounded-[10px] object-cover"
              />
              <span className="absolute bottom-1 left-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {slots === "Free" ? "Free" : `${slots}×`}
              </span>
              {selected && (
                <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {doc.templateId === CUSTOM_ID && doc.bg && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void api.editBackground()}
            disabled={api.bgBusy}
            className={`${pill} flex items-center justify-center gap-1.5 border-pink-200 bg-white text-pink-600`}
          >
            <Crop className="h-4 w-4" /> {copy.editBackground}
          </button>
          <button
            type="button"
            onClick={onUploadBg}
            disabled={api.bgBusy}
            className={`${pill} flex items-center justify-center gap-1.5 border-slate-200 bg-white text-slate-600`}
          >
            <Upload className="h-4 w-4" /> New photo
          </button>
        </div>
      )}
      <p className="mt-2 text-[11px] font-semibold text-slate-400">
        {copy.uploadRights}
      </p>
      {hiddenPhotoCount(doc) > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-amber-600">
          <EyeOff className="h-3.5 w-3.5" />
          {hiddenPhotoCount(doc)} photo(s) don't fit this layout and won't be
          included. Switch back to keep them.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ShapeIcon({ shape }: { shape: ShapeId }) {
  return (
    <svg viewBox="0 0 100 100" className="h-5 w-5" aria-hidden>
      <path d={SHAPES[shape].svgPath} fill="currentColor" />
    </svg>
  );
}

export function PhotosPanel({
  api,
  onPick,
}: {
  api: EditorApi;
  onPick: (frameIndex?: number) => void;
}) {
  const { doc, actions, selection, copy, busyPhotos, error } = api;
  const tpl = getTpl(doc.templateId);
  const n = slotCount(tpl);
  const free = isFreePlacement(tpl);
  const entries = visiblePhotoEntries(doc);
  const sel = selection && parseKey(selection).kind === "photo"
    ? Number(parseKey(selection).id)
    : null;
  const active = sel !== null ? doc.photos[sel] : null;
  const hidden = hiddenPhotoCount(doc);
  const slots = free
    ? [...entries.map(([i]) => i), ...(entries.length < n ? [-1] : [])]
    : Array.from({ length: n }, (_, i) => i);

  return (
    <div>
      <PanelHeader
        eyebrow="Photos"
        title={copy.photosTitle}
        aside={`${entries.length}/${n}`}
      />

      {entries.length === 0 && busyPhotos === 0 ? (
        <button
          type="button"
          onClick={() => onPick()}
          className="flex w-full flex-col items-center rounded-3xl border-2 border-dashed border-pink-200 bg-pink-50/60 px-4 py-6 text-center transition active:scale-[0.99] motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-pink-500 shadow-sm">
            <ImagePlus className="h-6 w-6" />
          </span>
          <span className="mt-3 text-base font-black text-pink-600">
            {copy.addPhotoCta}
          </span>
          <span className="mt-1 text-xs font-semibold text-slate-400">
            {copy.photosHint}
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-5 gap-2">
          {slots.map((i) => {
            const p = i >= 0 ? doc.photos[i] : undefined;
            const isSel = sel === i && i >= 0;
            if (!p) {
              return (
                <button
                  key={`empty-${i}`}
                  type="button"
                  onClick={() => onPick(i >= 0 ? i : undefined)}
                  aria-label={i >= 0 ? `Add photo to frame ${i + 1}` : copy.addPhotoCta}
                  className="flex aspect-square items-center justify-center rounded-2xl border-2 border-dashed border-pink-200 bg-pink-50/60 text-pink-400 transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
                >
                  <Plus className="h-5 w-5" />
                </button>
              );
            }
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => actions.select(layerKey("photo", i))}
                aria-label={`Select photo ${i + 1}`}
                aria-pressed={isSel}
                className={[
                  "relative aspect-square overflow-hidden rounded-2xl border-2 transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500",
                  isSel ? "border-pink-500 shadow-md shadow-pink-200" : "border-white",
                ].join(" ")}
              >
                <img src={p.previewUrl} alt="" className="h-full w-full object-cover" />
                <span className="absolute left-1 top-1 rounded-full bg-black/50 px-1.5 text-[10px] font-bold text-white">
                  {i + 1}
                </span>
              </button>
            );
          })}
          {Array.from({ length: busyPhotos }, (_, j) => (
            <div
              key={`busy-${j}`}
              className="flex aspect-square items-center justify-center rounded-2xl bg-pink-50"
              aria-label="Preparing photo"
            >
              <Loader2 className="h-5 w-5 animate-spin text-pink-400 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
          {error}
        </p>
      )}
      {hidden > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-amber-600">
          <EyeOff className="h-3.5 w-3.5" /> {hidden} photo(s) hidden by this
          layout — they won't be included.
        </p>
      )}

      {active && sel !== null ? (
        <div className="mt-1">
          <SectionLabel>Shape</SectionLabel>
          <div role="radiogroup" aria-label="Photo shape" className="grid grid-cols-4 gap-2">
            {SHAPE_ORDER.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={active.shape === s}
                aria-label={s}
                onClick={() => actions.setPhotoShape(sel, s)}
                className={[
                  pill,
                  "flex items-center justify-center gap-1.5 capitalize",
                  active.shape === s
                    ? "border-pink-300 bg-pink-50 text-pink-600"
                    : "border-white bg-white text-slate-500",
                ].join(" ")}
              >
                <ShapeIcon shape={s} />
                <span className="hidden sm:inline">{s}</span>
              </button>
            ))}
          </div>

          <SectionLabel>Adjust</SectionLabel>
          <div className={`${card} space-y-3 p-3`}>
            <label className="block">
              <span className="flex justify-between text-xs font-extrabold text-slate-600">
                Zoom <span className="text-slate-400">{active.scale.toFixed(2)}×</span>
              </span>
              <input
                type="range"
                min={0.3}
                max={2.5}
                step={0.01}
                value={active.scale}
                onChange={(e) =>
                  actions.updatePhoto(sel, { scale: Number(e.target.value) }, `zoom:${sel}`)
                }
                className="mt-1 w-full accent-pink-500"
              />
            </label>
            <label className="block">
              <span className="flex justify-between text-xs font-extrabold text-slate-600">
                Rotate <span className="text-slate-400">{Math.round(active.rotate)}°</span>
              </span>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={active.rotate}
                onChange={(e) =>
                  actions.updatePhoto(sel, { rotate: Number(e.target.value) }, `rot:${sel}`)
                }
                className="mt-1 w-full accent-pink-500"
              />
            </label>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onPick(sel)}
              className={`${pill} border-slate-200 bg-white text-slate-600`}
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => actions.removePhoto(sel)}
              className={`${pill} flex items-center justify-center gap-1.5 border-rose-100 bg-rose-50 text-rose-600`}
            >
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          </div>
        </div>
      ) : (
        entries.length > 0 && (
          <p className="mt-3 text-xs font-semibold text-slate-400">
            Tap a photo on the card to move it. Pinch or drag the corner
            handle to resize and rotate. Double-tap to switch fit.
          </p>
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function TextPanel({
  api,
  onEditText,
}: {
  api: EditorApi;
  onEditText: (id: string) => void;
}) {
  const { doc, actions, selection, copy } = api;
  const selId =
    selection && parseKey(selection).kind === "text"
      ? parseKey(selection).id
      : null;
  const active =
    doc.textLayers.find((t) => t.id === selId) ??
    doc.textLayers.find((t) => t.id === MAIN_TEXT_ID)!;
  const list = doc.textLayers.slice().sort((a, b) =>
    a.id === MAIN_TEXT_ID ? -1 : b.id === MAIN_TEXT_ID ? 1 : a.z - b.z,
  );
  const full = doc.textLayers.length >= MAX_TEXT_LAYERS;

  return (
    <div>
      <PanelHeader
        eyebrow={copy.textTitle}
        title="Words on your card"
        aside={`${doc.textLayers.length}/${MAX_TEXT_LAYERS}`}
      />

      <div className="space-y-2">
        {list.map((t) => {
          const isSel = t.id === active.id;
          const isMain = t.id === MAIN_TEXT_ID;
          return (
            <div
              key={t.id}
              className={[
                "flex items-center gap-2 rounded-2xl border-2 bg-white px-3 transition motion-reduce:transition-none",
                isSel ? "border-pink-400" : "border-white",
              ].join(" ")}
            >
              <input
                value={t.content}
                maxLength={isMain ? 120 : 200}
                onFocus={() => actions.select(layerKey("text", t.id))}
                onChange={(e) =>
                  actions.updateText(t.id, { content: e.target.value }, `text:${t.id}`)
                }
                aria-label={isMain ? "Main message" : "Text"}
                placeholder={isMain ? "Your main message…" : "Type text…"}
                className={`min-h-11 min-w-0 flex-1 bg-transparent text-base font-bold outline-none placeholder:text-slate-300 ${fontClassFor(t.style)}`}
                style={{ color: t.color === "#FFFFFF" ? "#64748b" : t.color }}
              />
              {isMain && (
                <span className="shrink-0 rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-extrabold uppercase text-pink-400">
                  Main
                </span>
              )}
              {!isMain && (
                <button
                  type="button"
                  onClick={() => actions.remove(layerKey("text", t.id))}
                  aria-label="Delete text"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 active:scale-90"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={full}
        onClick={() => {
          const id = actions.addText(active.style, active.color);
          onEditText(id);
        }}
        className={`${pill} mt-2 flex w-full items-center justify-center gap-2 border-pink-200 bg-pink-500 text-white shadow-md shadow-pink-200 disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none`}
      >
        <Plus className="h-4 w-4" /> {full ? `Max ${MAX_TEXT_LAYERS} texts` : "Add text"}
      </button>

      <SectionLabel>Font</SectionLabel>
      <div role="radiogroup" aria-label="Font" className="grid grid-cols-4 gap-2">
        {TEXT_STYLE_OPTIONS.map((s) => {
          const on = active.style === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={s.label}
              onClick={() => actions.updateText(active.id, { style: s.id })}
              className={[
                "flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 bg-white px-1 transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500",
                on ? "border-pink-400 text-pink-600" : "border-white text-slate-600",
              ].join(" ")}
            >
              <span className={`text-lg font-bold leading-tight ${fontClassFor(s.id)}`}>Aa</span>
              <span className="text-[10px] font-bold text-slate-400">{s.label}</span>
            </button>
          );
        })}
      </div>

      <SectionLabel>Color</SectionLabel>
      <ColorSwatches
        value={active.color}
        onChange={(c) => actions.updateText(active.id, { color: c })}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

export function StickersPanel({
  api,
  onAdded,
}: {
  api: EditorApi;
  onAdded?: () => void;
}) {
  const { doc, actions, copy, theme } = api;
  const full = doc.stickers.length >= MAX_STICKERS;
  return (
    <div>
      <PanelHeader
        eyebrow="Decor"
        title={copy.stickersTitle}
        aside={`${doc.stickers.length}/${MAX_STICKERS}`}
      />
      <div className="grid grid-cols-5 gap-2">
        {/* {STICKERS.map((s) => ( */}
        {theme.stickers.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={full}
            onClick={() => {
              actions.addSticker(s);
              onAdded?.();
            }}
            aria-label={`Add ${s.label} sticker`}
            title={s.label}
            className="aspect-square rounded-2xl border border-white bg-white p-1.5 shadow-sm transition hover:bg-pink-50 active:scale-90 disabled:opacity-40 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
          >
            <img src={s.src} alt="" draggable={false} className="h-full w-full object-contain" />
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs font-semibold text-slate-400">
        {full
          ? `That's the maximum of ${MAX_STICKERS} stickers.`
          : "Tap to add. Drag to move, pinch or use the corner handle to resize and rotate."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

const REVEALS: {
  id: RevealType;
  title: string;
  hint: string;
  Icon: typeof Heart;
}[] = [
  { id: "findHeart", title: "Find the heart", hint: "Tap to find the real one", Icon: Heart },
  { id: "bringTogether", title: "Bring together", hint: "Drag hearts together", Icon: Users },
  { id: "scratchCard", title: "Scratch to reveal", hint: "Scratch the screen", Icon: Sparkles },
  { id: "breakHeart", title: "Unlock the lock", hint: "Drag the key to unlock", Icon: Lock },
];

export function RevealPanel({ api }: { api: EditorApi }) {
  const { doc, actions, copy, theme } = api;
  // [wp4] seasonal themes name the mechanics their own way (valentine: as before)
  const seasonal = theme.id !== "valentine";
  const cur = doc.revealType;
  return (
    <div>
      <PanelHeader
        eyebrow="Settings"
        title={copy.revealTitle}
        aside={
          <Link
            to={`/unlock-demo${cur ? `?selected=${cur}` : ""}`}
            className="inline-flex min-h-11 items-center gap-1 font-bold text-pink-600 hover:text-pink-700"
          >
            <HelpCircle className="h-4 w-4" /> How it works
          </Link>
        }
      />
      <div role="radiogroup" aria-label="Unlock animation" className="grid grid-cols-2 gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={!cur}
          onClick={() => actions.setRevealType(undefined)}
          className={[
            "col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 px-3 text-sm font-extrabold transition active:scale-[0.98] motion-reduce:transition-none",
            !cur ? "border-pink-400 bg-pink-50 text-pink-600" : "border-white bg-white text-slate-500",
          ].join(" ")}
        >
          No animation — show the card right away
        </button>
        {REVEALS.map(({ id, title, hint, Icon }) => {
          const on = cur === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => actions.setRevealType(on ? undefined : id)}
              className={[
                "flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-center transition active:scale-[0.98] motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500",
                on ? "border-pink-400 bg-pink-50" : "border-white bg-white",
              ].join(" ")}
            >
              <span
                className={[
                  "flex h-10 w-10 items-center justify-center rounded-full",
                  on ? "bg-pink-500 text-white" : "bg-slate-100 text-slate-400",
                ].join(" ")}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-xs font-extrabold text-slate-700">
                {/* {title} */}
                {(seasonal && theme.revealSkin.labels?.[id]) || title}
              </span>
              <span className="text-[10px] font-semibold text-slate-400">
                {/* {hint} */}
                {(seasonal && theme.copy.revealHint[id]) || hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
