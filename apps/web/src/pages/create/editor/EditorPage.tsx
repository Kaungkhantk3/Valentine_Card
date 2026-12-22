// [wp3] The card editor page (mobile-first; side panel on desktop).

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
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

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* <main className="relative min-h-0 flex-1 bg-[radial-gradient(ellipse_at_center,rgba(251,207,232,0.55),transparent_70%)] p-3 sm:p-4 lg:p-8"> */}
        <main
          className="relative min-h-0 flex-1 p-3 sm:p-4 lg:p-8"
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
              Loading your draft…
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 top-2 z-40 flex flex-col items-center gap-2 px-3">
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
      />
    </div>
    </ThemeProvider>
  );
}
