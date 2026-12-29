// [wp3] The card editor page (mobile-first; side panel on desktop).

import { useCallback, useEffect, useRef, useState } from "react";
// import { ExternalLink, Reply, RotateCcw } from "lucide-react";
import { ExternalLink, Pencil, Reply, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import type { ThemeId } from "../../../themes";
import { useEditor } from "./useEditor";
import Stage from "./Stage";
import {
  EditorPanel,
  PublishDialog,
  TextEditOverlay,
  Toast,
  TopBar,
  type TabId,
} from "./chrome";
import {
  LayoutPanel,
  PhotosPanel,
  RevealPanel,
  StickersPanel,
  TextPanel,
} from "./panels";
import { ThemeProvider } from "../../../themes/ThemeProvider";
import { ParticleLayer } from "../../../themes/ParticleLayer";
import { editorSkin } from "./editorTheme";
import BackgroundCropper from "./background/BackgroundCropper";
import { ACCEPT as BG_ACCEPT } from "./background/bake";
import { MAIN_TEXT_ID, layerKey, parseKey, type LayerKind } from "./model";

const KIND_TAB: Record<LayerKind, TabId> = {
  photo: "photos",
  sticker: "decor",
  text: "text",
};

const KEYFRAMES = `
@keyframes wp3FadeIn { from { opacity: 0 } to { opacity: 1 } }
@keyframes wp3ToastIn { from { opacity: 0; transform: translateY(-8px) } to { opacity: 1; transform: none } }
`;

function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(q).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}

// [wp4] CardUnavailable-style screen for /create?replyTo=<missing card>
function ReplyUnavailable({
  notFound,
  themeId,
}: {
  notFound: boolean;
  themeId: ThemeId;
}) {
  const btn =
    "inline-flex min-h-11 items-center justify-center rounded-full px-6 font-extrabold transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500";
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#FFF9FB] px-6">
      <div className="w-full max-w-sm rounded-3xl border border-white bg-white/80 p-8 text-center shadow-xl">
        <div className="mb-4 text-5xl" aria-hidden>
          {notFound ? "💌" : "📡"}
        </div>
        <h1 className="mb-2 text-2xl font-bold text-pink-600">
          {notFound ? "This card isn't available" : "Couldn't load the card"}
        </h1>
        <p className="mb-6 text-slate-600">
          {notFound
            ? "The card you're replying to may have expired or been removed. You can still make a new card."
            : "Please check your connection and try again."}
        </p>
        <div className="flex flex-col gap-2">
          {!notFound && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={`${btn} border border-pink-200 bg-white text-pink-600`}
            >
              Try again
            </button>
          )}
          <Link
            to={`/create?theme=${themeId}`}
            className={`${btn} bg-pink-500 text-white shadow-lg shadow-pink-200`}
          >
            Start a new card
          </Link>
        </div>
      </div>
    </div>
  );
}

// [owner] /create?edit=<slug> that can't be edited (no/invalid token,
// deleted or missing card, network error)
function EditUnavailable({
  status,
  slug,
  message,
  themeId,
}: {
  status: "noToken" | "unauthorized" | "notFound" | "gone" | "error";
  slug: string;
  message: string;
  themeId: ThemeId;
}) {
  const btn =
    "inline-flex min-h-11 items-center justify-center rounded-full px-6 font-extrabold transition active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500";
  const removed = status === "notFound" || status === "gone";
  const title = removed
    ? "This card can't be edited"
    : status === "error"
      ? "Couldn't load your card"
      : "You can't edit this card here";
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#FFF9FB] px-6">
      <div
        role="alert"
        className="w-full max-w-sm rounded-3xl border border-white bg-white/80 p-8 text-center shadow-xl"
      >
        <div className="mb-4 text-5xl" aria-hidden>
          {removed ? "💌" : status === "error" ? "📡" : "🔒"}
        </div>
        <h1 className="mb-2 text-2xl font-bold text-pink-600">{title}</h1>
        <p className="mb-6 text-slate-600">{message}</p>
        <div className="flex flex-col gap-2">
          {status === "error" && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={`${btn} border border-pink-200 bg-white text-pink-600`}
            >
              Try again
            </button>
          )}
          {!removed && (
            <Link
              to={`/c/${encodeURIComponent(slug)}?view=1`}
              className={`${btn} border border-pink-200 bg-white text-pink-600`}
            >
              View the card
            </Link>
          )}
          <Link
            to={`/create?theme=${themeId}`}
            className={`${btn} bg-pink-500 text-white shadow-lg shadow-pink-200`}
          >
            Start a new card
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function EditorPage() {
  const api = useEditor();
  const { doc, selection, actions, copy } = api;
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [tab, setTab] = useState<TabId>("layout");
  const [open, setOpen] = useState(true);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null); // [wp4]
  const pickTarget = useRef<number | undefined>(undefined);

  // follow the selected layer with the matching tab (only if the panel is
  // already open, so the card doesn't shrink under the user's finger)
  const [prevSel, setPrevSel] = useState(selection);
  if (selection !== prevSel) {
    setPrevSel(selection);
    if (selection && (open || desktop)) {
      const t = KIND_TAB[parseKey(selection).kind];
      if (t !== tab) setTab(t);
    }
  }

  const onPickPhoto = useCallback((frameIndex?: number) => {
    pickTarget.current = frameIndex;
    fileRef.current?.click();
  }, []);

  const onEditText = useCallback(
    (id: string) => {
      actions.select(layerKey("text", id));
      setEditingTextId(id);
    },
    [actions],
  );

  // give the card the room after adding something (mobile only)
  const collapseOnMobile = () => {
    if (!desktop) setOpen(false);
  };

  const onTab = (t: TabId) => {
    if (t === tab && !desktop) setOpen((o) => !o);
    else {
      setTab(t);
      setOpen(true);
    }
  };

  // restored-draft toast auto hides
  const { restored, dismissRestored } = api;
  useEffect(() => {
    if (!restored) return;
    const t = window.setTimeout(dismissRestored, 8000);
    return () => window.clearTimeout(t);
  }, [restored, dismissRestored]);

  const { error, setError } = api;
  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(""), 10000);
    return () => window.clearTimeout(t);
  }, [error, setError]);

  const editing = editingTextId
    ? doc.textLayers.find((t) => t.id === editingTextId)
    : undefined;
  const publishing =
    api.publish.phase === "uploading" || api.publish.phase === "creating";

  const skin = editorSkin(doc.themeId);

  // [owner] edit of a card that can't be edited
  const editState = api.edit;
  if ("message" in editState) {
    return (
      <EditUnavailable
        status={editState.status}
        slug={editState.slug}
        message={editState.message}
        themeId={doc.themeId}
      />
    );
  }

  // [wp4] reply to a card that can't be loaded
  if (api.reply.status === "notFound" || api.reply.status === "error") {
    return (
      <ReplyUnavailable
        notFound={api.reply.status === "notFound"}
        themeId={doc.themeId}
      />
    );
  }

  return (
    // [wp4] theme context + seasonal tint (valentine: unchanged colours)
    <ThemeProvider theme={api.theme} style={skin.vars}>
    {/* <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#FFF9FB] text-slate-800"> */}
    <div
      className="flex h-[100dvh] flex-col overflow-hidden text-slate-800"
      style={{ background: skin.page }}
    >
      <style>{KEYFRAMES}</style>
      <TopBar
        copy={copy}
        canUndo={api.canUndo}
        canRedo={api.canRedo}
        onUndo={actions.undo}
        onRedo={actions.redo}
        onPublish={api.handleCreate}
        publishing={publishing}
      />

      {/* [owner] edit banner */}
      {api.edit.status === "ready" && (
        <div className="z-20 flex shrink-0 items-center justify-center gap-2 border-b border-pink-100 bg-pink-50/90 px-3 py-1.5 text-xs font-bold text-pink-700">
          <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">Editing your published card</span>
          <Link
            to={`/c/${encodeURIComponent(api.edit.slug)}`}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 font-extrabold text-pink-600 shadow-sm hover:bg-pink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
          >
            Cancel
          </Link>
        </div>
      )}

      {/* [wp4] reply banner */}
      {api.reply.status === "ready" && (
        <div className="z-20 flex shrink-0 items-center justify-center gap-2 border-b border-pink-100 bg-pink-50/90 px-3 py-1.5 text-xs font-bold text-pink-700">
          <Reply className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{copy.replyingTo}</span>
          <a
            href={`/v/${encodeURIComponent(api.reply.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 font-extrabold text-pink-600 shadow-sm hover:bg-pink-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-500"
          >
            {copy.viewOriginal}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* <main className="relative min-h-0 flex-1 bg-[radial-gradient(ellipse_at_center,rgba(251,207,232,0.55),transparent_70%)] p-3 sm:p-4 lg:p-8"> */}
        <main
          className="relative min-h-0 flex-1 p-2 sm:p-4 lg:p-8"
          style={{
            background: `radial-gradient(ellipse at center, ${skin.glow}, transparent 70%)`,
          }}
        >
          {/* [wp4] subtle seasonal particles behind the card (none in reduced motion) */}
          {doc.themeId !== "valentine" && (
            <ParticleLayer
              count={12}
              seed={11}
              colors={skin.particles}
              className="pointer-events-none absolute inset-0 overflow-hidden opacity-60"
            />
          )}
          {api.ready ? (
            <Stage
              doc={doc}
              selection={selection}
              actions={actions}
              copy={copy}
              editingTextId={editingTextId}
              onEditText={onEditText}
              onPickPhoto={onPickPhoto}
              maxScale={desktop ? 1.3 : 1.2}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm font-bold text-pink-300">
              {/* Loading your draft… */}
              {/* {api.reply.status === "loading" ? "Loading the card…" : "Loading your draft…"} */}
              {api.reply.status === "loading" || api.edit.status === "loading"
                ? "Loading the card…"
                : "Loading your draft…"}
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 top-2 z-40 flex flex-col items-center gap-2 px-3 portrait:max-lg:top-16">
            {api.restored && (
              <Toast onClose={api.dismissRestored}>
                <span className="flex items-center gap-3">
                  {copy.draftRestored}
                  <button
                    type="button"
                    onClick={api.startOver}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full bg-white/15 px-3 text-xs font-extrabold hover:bg-white/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> {copy.startOver}
                  </button>
                </span>
              </Toast>
            )}
            {api.error && (tab !== "photos" || (!open && !desktop)) && (
              <Toast tone="error" onClose={() => api.setError("")}>
                {api.error}
              </Toast>
            )}
          </div>
        </main>

        <EditorPanel
          tab={tab}
          open={open || desktop}
          onTab={onTab}
          onToggle={() => setOpen((o) => !o)}
        >
          {/* {tab === "layout" && <LayoutPanel api={api} />} */}
          {tab === "layout" && (
            <LayoutPanel api={api} onUploadBg={() => bgFileRef.current?.click()} />
          )}
          {tab === "photos" && <PhotosPanel api={api} onPick={onPickPhoto} />}
          {tab === "text" && <TextPanel api={api} onEditText={onEditText} />}
          {tab === "decor" && (
            <StickersPanel api={api} onAdded={collapseOnMobile} />
          )}
          {tab === "settings" && <RevealPanel api={api} />}
        </EditorPanel>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void api.addFiles(files, pickTarget.current);
          pickTarget.current = undefined;
          if (files.length) collapseOnMobile();
        }}
      />

      {/* [wp4] custom background picker + cropper */}
      <input
        ref={bgFileRef}
        type="file"
        accept={BG_ACCEPT}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void api.pickBackground(f);
        }}
      />
      {api.cropper && (
        <BackgroundCropper
          source={api.cropper.source}
          initial={api.cropper.initial}
          onCancel={api.closeCropper}
          onUse={(baked, crop) => void api.applyBackground(baked, crop)}
        />
      )}

      {editing && (
        <TextEditOverlay
          layer={editing}
          onChange={(patch, merge) =>
            actions.updateText(
              editing.id,
              patch,
              merge ? `text:${editing.id}` : undefined,
            )
          }
          onDone={() => {
            // a new text left empty is removed (the main message stays)
            if (!editing.content.trim() && editing.id !== MAIN_TEXT_ID) {
              actions.remove(layerKey("text", editing.id));
            }
            setEditingTextId(null);
          }}
        />
      )}

      <PublishDialog
        state={api.publish}
        onRetry={api.handleCreate}
        onClose={api.dismissPublishError}
        editing={api.edit.status !== "none"}
      />
    </div>
    </ThemeProvider>
  );
}
