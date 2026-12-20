// [wp3] Editor facade: store + actions + photo pipeline + draft autosave +
// object-URL lifecycle + publish with progress/retry.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useEditorStore } from "./store";
import { useEditorActions, type PreparedPhoto } from "./actions";
import {
  MAIN_TEXT_ID,
  getTpl,
  isPristine,
  isRevealType,
  slotCount,
  uid,
  visiblePhotoEntries,
  type EditorDoc,
} from "./model";
import { prepareImage } from "./image";
import {
  clearDraft,
  dropDraftState,
  gcBlobs,
  hasDraft,
  loadDraft,
  saveDraft,
  savePhotoBlob,
} from "./draft";
import { getEditorCopy } from "./copy";
import { createCard, uploadOne } from "../api";
import { setCardToken } from "../../../lib/cardToken";

export type PublishState =
  | { phase: "idle" }
  | { phase: "uploading"; done: number; total: number }
  | { phase: "creating"; done: number; total: number }
  | { phase: "error"; message: string };

const SAVE_DEBOUNCE_MS = 500;

function persist(doc: EditorDoc, defaultMessage: string) {
  if (isPristine(doc, defaultMessage)) dropDraftState();
  else saveDraft(doc);
}

export function useEditor() {
  const copy = getEditorCopy();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const store = useEditorStore(copy.defaultMessage);
  const actions = useEditorActions(store);
  const { doc, past, future, selection } = store.state;

  const [ready, setReady] = useState(() => !hasDraft());
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState("");
  const [busyPhotos, setBusyPhotos] = useState(0);
  const [publish, setPublish] = useState<PublishState>({ phase: "idle" });

  const live = useRef({ doc, past, future });
  useEffect(() => {
    live.current = { doc, past, future };
  });

  // ----- object URLs: revoke when no snapshot references them -------------
  const urls = useRef(new Set<string>());
  const trackUrl = useCallback((u: string) => {
    urls.current.add(u);
    return u;
  }, []);
  useEffect(() => {
    const used = new Set<string>();
    for (const d of [doc, ...past, ...future]) {
      for (const p of Object.values(d.photos)) used.add(p.previewUrl);
    }
    for (const u of urls.current) {
      if (!used.has(u)) {
        URL.revokeObjectURL(u);
        urls.current.delete(u);
      }
    }
  }, [doc, past, future]);
  useEffect(() => {
    const set = urls.current;
    return () => {
      // unmount: the ref (not a stale closure) holds every live URL
      set.forEach((u) => URL.revokeObjectURL(u));
      set.clear();
    };
  }, []);

  // ----- draft restore (once) ----------------------------------------------
  const initialDoc = useRef<EditorDoc>(doc);
  const urlRevealApplied = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const d = hasDraft() ? await loadDraft() : null;
      if (cancelled) {
        Object.values(d?.photos ?? {}).forEach((p) =>
          URL.revokeObjectURL(p.previewUrl),
        );
        return;
      }
      if (d) {
        Object.values(d.photos).forEach((p) => trackUrl(p.previewUrl));
        store.load(d);
        initialDoc.current = d;
        setRestored(true);
      }
      void gcBlobs(d);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // reveal type chosen on /unlock-demo (?revealType=...) — all 4 types
  useEffect(() => {
    if (!ready || urlRevealApplied.current) return;
    urlRevealApplied.current = true;
    const r = searchParams.get("revealType");
    if (isRevealType(r)) actions.setRevealType(r);
    if (searchParams.has("revealType")) {
      const next = new URLSearchParams(searchParams);
      next.delete("revealType");
      setSearchParams(next, { replace: true });
    }
  }, [ready, searchParams, setSearchParams, actions]);

  // ----- autosave ----------------------------------------------------------
  const dirty = useRef(false);
  useEffect(() => {
    if (!ready || doc === initialDoc.current) return;
    dirty.current = true;
    const t = window.setTimeout(() => {
      persist(doc, copy.defaultMessage);
      dirty.current = false;
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [doc, ready, copy.defaultMessage]);
  useEffect(() => {
    const flush = () => {
      if (dirty.current) {
        persist(live.current.doc, getEditorCopy().defaultMessage);
        dirty.current = false;
      }
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      flush(); // route change (e.g. to /unlock-demo) unmounts the editor
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const startOver = useCallback(() => {
    actions.reset(copy.defaultMessage);
    void clearDraft();
    setRestored(false);
  }, [actions, copy.defaultMessage]);

  // ----- photos ------------------------------------------------------------
  const addFiles = useCallback(
    async (files: File[], preferred?: number) => {
      setError("");
      if (files.length === 0) return;
      const cur = live.current.doc;
      const n = slotCount(getTpl(cur.templateId));
      const replacing = preferred !== undefined && !!cur.photos[preferred];
      const free =
        visiblePhotoEntries(cur).length < n
          ? n - visiblePhotoEntries(cur).length
          : 0;
      const room = free + (replacing ? 1 : 0);
      const take = files.slice(0, room);
      const notes: string[] = [];
      if (files.length > room) {
        const skipped = files.length - room;
        notes.push(
          room === 0
            ? `This layout is full (${n} photo${n === 1 ? "" : "s"}). Remove one, or select a photo and replace it.`
            : `This layout has room for ${room} more photo${room === 1 ? "" : "s"}, so ${skipped} ${skipped === 1 ? "wasn't" : "weren't"} added.`,
        );
      }
      if (take.length === 0) {
        setError(notes.join(" "));
        return;
      }
      setBusyPhotos((b) => b + take.length);
      try {
        const results = await Promise.allSettled(take.map(prepareImage));
        const prepared: PreparedPhoto[] = [];
        results.forEach((r) => {
          if (r.status === "fulfilled") {
            prepared.push({
              id: uid("ph"),
              file: r.value.file,
              previewUrl: trackUrl(URL.createObjectURL(r.value.file)),
              w: r.value.w,
              h: r.value.h,
            });
          } else {
            notes.push((r.reason as Error)?.message ?? "Couldn't read a photo.");
          }
        });
        prepared.forEach(savePhotoBlob);
        if (prepared.length) actions.addPhotos(prepared, preferred);
        if (notes.length) setError(notes.join(" "));
      } finally {
        setBusyPhotos((b) => b - take.length);
      }
    },
    [actions, trackUrl],
  );

  // ----- publish -----------------------------------------------------------
  const uploaded = useRef(new Map<string, string>()); // photo id -> url
  const handleCreate = useCallback(async () => {
    const d = live.current.doc;
    const photos = visiblePhotoEntries(d); // hidden/parked photos are not uploaded
    const total = photos.length;
    let done = photos.filter(([, p]) => uploaded.current.has(p.id)).length;
    setPublish({ phase: "uploading", done, total });
    try {
      const urlsOut = await Promise.all(
        photos.map(async ([, p]) => {
          const cached = uploaded.current.get(p.id);
          if (cached) return cached;
          const url = await uploadOne(p.file);
          uploaded.current.set(p.id, url);
          done += 1;
          setPublish({ phase: "uploading", done, total });
          return url;
        }),
      );
      setPublish({ phase: "creating", done: total, total });

      const main = d.textLayers.find((t) => t.id === MAIN_TEXT_ID);
      const message = main?.content ?? "";
      const textColor = main?.color ?? "#FF3B8E";
      const textStyle = main?.style ?? "modern";
      const photoBody = photos.map(([frameIndex, p], i) => ({
        frameIndex,
        url: urlsOut[i],
        x: p.x,
        y: p.y,
        scale: p.scale,
        rotate: p.rotate,
        shape: p.shape,
        fit: p.fit,
      }));
      const textBody = d.textLayers
        .filter((t) => t.content.trim().length > 0)
        .map(({ id, ...rest }) => {
          void id;
          return rest;
        });
      const stickerBody = d.stickers.map(({ id, ...rest }) => {
        void id;
        return rest;
      });
      // TODO[wp4]: pass themeId (and bgUrl/bgX/bgY/bgScale for templateId
      // "custom") once createCard in ../api.ts accepts them.
      const data = await createCard(
        d.templateId,
        message,
        textColor,
        textStyle,
        photoBody,
        stickerBody,
        textBody,
        d.revealType,
      );
      if (data.editToken) setCardToken(data.slug, data.editToken);
      await clearDraft();
      dirty.current = false;
      initialDoc.current = live.current.doc; // stop autosave re-creating it
      setPublish({ phase: "idle" });
      nav(`/c/${data.slug}`);
    } catch (e) {
      setPublish({
        phase: "error",
        message:
          e instanceof Error && e.message
            ? e.message
            : "Something went wrong. Please try again.",
      });
    }
  }, [nav]);

  const dismissPublishError = useCallback(
    () => setPublish({ phase: "idle" }),
    [],
  );

  return useMemo(
    () => ({
      copy,
      doc,
      selection,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      actions,
      ready,
      restored,
      dismissRestored: () => setRestored(false),
      startOver,
      error,
      setError,
      busyPhotos,
      addFiles,
      publish,
      handleCreate,
      dismissPublishError,
    }),
    [
      copy,
      doc,
      selection,
      past.length,
      future.length,
      actions,
      ready,
      restored,
      startOver,
      error,
      busyPhotos,
      addFiles,
      publish,
      handleCreate,
      dismissPublishError,
    ],
  );
}

export type EditorApi = ReturnType<typeof useEditor>;
