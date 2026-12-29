// [wp3] Editor chrome: top bar, tab sheet / side panel, text edit overlay,
// publish progress dialog and toasts.

import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Redo2,
  Settings,
  Sparkles,
  Type as TypeIcon,
  Undo2,
  X,
} from "lucide-react";
import type { TextLayer } from "../types";
import { fontClassFor } from "../../../lib/card";
import type { EditorCopy } from "./copy";
import type { PublishState } from "./useEditor";
import { TEXT_STYLE_OPTIONS } from "./options";
import { ColorSwatches } from "./ui";

const iconBtn =
  "flex h-11 w-11 items-center justify-center rounded-2xl border border-white bg-white/70 text-slate-500 shadow-sm transition hover:bg-white active:scale-95 disabled:opacity-35 disabled:active:scale-100 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500";

export function TopBar({
  copy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onPublish,
  publishing,
}: {
  copy: EditorCopy;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPublish: () => void;
  publishing: boolean;
}) {
  const nav = useNavigate();
  return (
    <header className="z-30 shrink-0 border-b border-white/70 bg-white/60 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex h-14 items-center gap-2 px-3 lg:h-16 lg:px-5">
        <button type="button" onClick={() => nav("/")} className={iconBtn} aria-label="Back to home">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={iconBtn}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className={iconBtn}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-5 w-5" />
          </button>
        </div>
        <div className="min-w-0 flex-1 text-center leading-tight">
          <div className="hidden truncate text-[10px] font-extrabold uppercase tracking-[0.25em] text-pink-300 min-[400px]:block">
            {copy.appName}
          </div>
          <h1 className="truncate text-base font-black text-pink-600 lg:text-lg">
            {copy.editorTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={onPublish}
          disabled={publishing}
          className="flex h-11 items-center gap-1.5 rounded-full bg-pink-500 px-4 font-extrabold text-white shadow-lg shadow-pink-300/50 transition hover:bg-pink-600 active:scale-95 disabled:opacity-60 disabled:active:scale-100 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500"
        >
          {publishing ? (
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <Check className="h-5 w-5" />
          )}
          {publishing ? copy.publishing : copy.publish}
        </button>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------

export type TabId = "layout" | "photos" | "text" | "decor" | "settings";

const TABS: { id: TabId; label: string; Icon: typeof LayoutGrid }[] = [
  { id: "layout", label: "Layout", Icon: LayoutGrid },
  { id: "photos", label: "Photos", Icon: ImageIcon },
  { id: "text", label: "Text", Icon: TypeIcon },
  { id: "decor", label: "Stickers", Icon: Sparkles },
  { id: "settings", label: "Reveal", Icon: Settings },
];

/**
 * Mobile: bottom sheet (tab bar + collapsible content, safe-area aware).
 * Desktop (lg): side panel, always open.
 */
export function EditorPanel({
  tab,
  open,
  onTab,
  onToggle,
  children,
}: {
  tab: TabId;
  open: boolean;
  onTab: (t: TabId) => void;
  onToggle: () => void;
  children: ReactNode;
}) {
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <aside
      aria-label="Editor tools"
      // [wp4] themed panel tint (valentine: same #FFF4F8 / pink shadow)
      // className="relative z-20 flex shrink-0 flex-col rounded-t-[28px] border-t border-white bg-[#FFF4F8]/95 shadow-[0_-12px_40px_-12px_rgba(236,72,153,0.25)] backdrop-blur-xl lg:h-full lg:w-[400px] lg:rounded-none lg:border-l lg:border-pink-100 lg:border-t-0 lg:shadow-none"
      className="relative z-20 flex shrink-0 flex-col rounded-t-[28px] border-t border-white shadow-[0_-12px_40px_-12px_rgb(var(--ed-pink-500,236_72_153)/0.25)] backdrop-blur-xl lg:h-full lg:w-[400px] lg:rounded-none lg:border-l lg:border-pink-100 lg:border-t-0 lg:shadow-none"
      style={{ backgroundColor: "var(--ed-panel, rgba(255,244,248,0.95))" }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="editor-panel-content"
        aria-label={open ? `Hide ${current.label} panel` : `Show ${current.label} panel`}
        className="flex h-6 w-full shrink-0 items-center justify-center lg:hidden"
      >
        <span className="h-1.5 w-11 rounded-full bg-slate-300/80" />
      </button>

      <div
        id="editor-panel-content"
        role="tabpanel"
        aria-label={current.label}
        className={[
          "overflow-y-auto overscroll-contain px-4 transition-[height] duration-300 ease-out motion-reduce:transition-none lg:h-auto lg:flex-1 lg:px-6 lg:pb-6 lg:pt-2",
          open ? "h-[min(27dvh,230px)] pb-3" : "h-0",
        ].join(" ")}
      >
        {children}
      </div>

      <nav
        role="tablist"
        aria-label="Editor sections"
        className="flex shrink-0 justify-around gap-1 border-t border-pink-100/70 bg-white/70 px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1 lg:order-first lg:border-b lg:border-t-0 lg:px-4 lg:py-3"
      >
        {TABS.map(({ id, label, Icon }) => {
          const on = id === tab;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="editor-panel-content"
              onClick={() => onTab(id)}
              className={[
                "flex min-h-[52px] min-w-[56px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-extrabold transition motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500",
                on ? "bg-pink-100/70 text-pink-600" : "text-slate-400 hover:text-slate-600",
              ].join(" ")}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

// ---------------------------------------------------------------------------

export function TextEditOverlay({
  layer,
  onChange,
  onDone,
}: {
  layer: TextLayer;
  onChange: (patch: Partial<TextLayer>, merge?: boolean) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const max = layer.id === "msg_main" ? 120 : 200;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit text"
      className="fixed inset-0 z-[70] flex flex-col bg-slate-900/70 backdrop-blur-md motion-safe:animate-[wp3FadeIn_150ms_ease-out]"
      onKeyDown={(e) => {
        if (e.key === "Escape") onDone();
      }}
    >
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)]">
        <span className="text-xs font-bold text-white/60">
          {layer.content.length}/{max}
        </span>
        <button
          type="button"
          onClick={onDone}
          className="h-11 rounded-full bg-white px-5 font-extrabold text-pink-600 shadow-lg active:scale-95"
        >
          Done
        </button>
      </div>
      <div
        className="flex flex-1 items-center justify-center px-6"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onDone();
        }}
      >
        <textarea
          ref={ref}
          value={layer.content}
          maxLength={max}
          rows={3}
          aria-label="Text"
          onChange={(e) => onChange({ content: e.target.value.replace(/\n/g, " ") }, true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onDone();
            }
          }}
          placeholder="Type something sweet…"
          className={`w-full max-w-md resize-none bg-transparent text-center text-3xl font-bold leading-snug outline-none placeholder:text-white/40 ${fontClassFor(layer.style)}`}
          style={{ color: layer.color, textShadow: "0 2px 10px rgba(0,0,0,0.6)" }}
        />
      </div>
      <div className="space-y-3 px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        <div role="radiogroup" aria-label="Font" className="flex justify-center gap-2">
          {TEXT_STYLE_OPTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={layer.style === s.id}
              onClick={() => onChange({ style: s.id })}
              className={[
                "min-h-11 rounded-full px-3.5 text-sm font-bold transition active:scale-95",
                fontClassFor(s.id),
                layer.style === s.id ? "bg-white text-pink-600" : "bg-white/15 text-white",
              ].join(" ")}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex justify-center">
          <ColorSwatches value={layer.color} onChange={(c) => onChange({ color: c })} size="sm" />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function PublishDialog({
  state,
  onRetry,
  onClose,
  editing = false,
}: {
  state: PublishState;
  onRetry: () => void;
  onClose: () => void;
  /** [owner] saving changes to a published card */
  editing?: boolean;
}) {
  if (state.phase === "idle") return null;
  const err = state.phase === "error";
  const pct =
    state.phase === "uploading" || state.phase === "creating"
      ? state.total === 0
        ? state.phase === "creating" ? 90 : 10
        : Math.round(
            (state.done / state.total) * 80 + (state.phase === "creating" ? 15 : 5),
          )
      : 0;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center">
      <div
        role={err ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="publish-title"
        aria-describedby="publish-desc"
        className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
      >
        {err ? (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 id="publish-title" className="mt-4 text-lg font-black text-slate-800">
              Couldn't save your card
            </h2>
            <p id="publish-desc" className="mt-1 text-sm font-medium text-slate-500">
              {state.message} Your work is safe — nothing was lost.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-2xl border border-slate-200 font-extrabold text-slate-600 active:scale-95"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={onRetry}
                autoFocus
                className="min-h-11 rounded-2xl bg-pink-500 font-extrabold text-white shadow-md shadow-pink-200 active:scale-95"
              >
                Try again
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-pink-500 motion-reduce:animate-none" />
              <h2 id="publish-title" className="text-lg font-black text-slate-800">
                {/* {state.phase === "creating" ? "Creating your card…" : "Uploading photos…"} */}
                {state.phase === "creating"
                  ? editing
                    ? "Saving your changes…"
                    : "Creating your card…"
                  : "Uploading photos…"}
              </h2>
            </div>
            <p id="publish-desc" className="mt-2 text-sm font-semibold text-slate-500" aria-live="polite">
              {state.phase === "uploading"
                ? state.total
                  ? `${state.done} of ${state.total} photos uploaded`
                  : "Preparing…"
                : "Almost there"}
            </p>
            <div
              className="mt-4 h-2.5 overflow-hidden rounded-full bg-pink-50"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-pink-400 to-rose-500 transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${pct}%` }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function Toast({
  children,
  onClose,
  tone = "info",
}: {
  children: ReactNode;
  onClose: () => void;
  tone?: "info" | "error";
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={[
        "pointer-events-auto flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5 text-sm font-bold shadow-xl motion-safe:animate-[wp3ToastIn_220ms_ease-out]",
        tone === "error" ? "bg-rose-600 text-white" : "bg-slate-900/90 text-white",
      ].join(" ")}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
