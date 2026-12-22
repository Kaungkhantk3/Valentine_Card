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
  type BgCrop,
  isCustomBg,
} from "./model";

export type CropperState = {
  source: BgSource;
  /** source already stored (editing an existing background) */
  srcId: string | null;
  initial?: BgCrop;
};
import { prepareImage } from "./image";
import {
  clearDraft,
  dropDraftState,
  gcBlobs,
  hasDraft,
  loadDraft,
  saveDraft,
  savePhotoBlob,
  saveBgBlob,
  setDraftScope,
  loadBgSource,
} from "./draft";
import { getEditorCopy } from "./copy";
import { ensureThemeFonts, getTheme, type ThemeId } from "../../../themes";
import { createCard, uploadBackground, uploadOne } from "../api";
import {
  decodeBackground,
  sourceBlob,
  type BakedBg,
  type BgSource,
} from "./background/bake";
// import { setCardToken } from "../../../lib/cardToken";
import { getCardToken, setCardToken } from "../../../lib/cardToken";
import {
  OwnerError,
  getManagedCard,
  ownerErrorMessage,
  updateCard,
} from "../../../lib/ownerApi";
import { CardError, getCard, isAbortError } from "../../../lib/card";
import { docFromCard } from "./fromCard";

export type PublishState =
  | { phase: "idle" }
  | { phase: "uploading"; done: number; total: number }
  | { phase: "creating"; done: number; total: number }
  | { phase: "error"; message: string };

const SAVE_DEBOUNCE_MS = 500;

// [wp4] replaced: the default message depends on the doc's theme
// function persist(doc: EditorDoc, defaultMessage: string) {
//   if (isPristine(doc, defaultMessage)) dropDraftState();
//   else saveDraft(doc);
// }
function persist(doc: EditorDoc) {
  if (isPristine(doc, getEditorCopy(doc.themeId).defaultMessage)) dropDraftState();
  else saveDraft(doc);
}

export type ReplyState =
  | { status: "none" }
  | { status: "loading" | "ready"; slug: string }
  | { status: "notFound" | "error"; slug: string };

/** [owner] /create?edit=<slug>: the owner editing a published card. */
export type EditState =
  | { status: "none" }
  | { status: "loading" | "ready"; slug: string }
  | {
      status: "noToken" | "unauthorized" | "notFound" | "gone" | "error";
      slug: string;
      message: string;
    };

const SLUG_RE = /^[A-Za-z0-9_-]{1,32}$/;

export function useEditor() {
  // const copy = getEditorCopy();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // [wp4] /create?replyTo=<slug>: reply to a card (own draft scope). Read
  // once; CreatePage remounts the editor when it changes.
  // const [replyTo] = useState<string | null>(() => {
  //   const r = searchParams.get("replyTo")?.trim() || null;
  //   setDraftScope(r);
  //   return r;
  // });
  // [owner] /create?edit=<slug> wins over replyTo (an edit keeps its parent)
  const [editSlug] = useState<string | null>(
    () => searchParams.get("edit")?.trim() || null,
  );
  const [replyTo] = useState<string | null>(() => {
    const r = editSlug ? null : searchParams.get("replyTo")?.trim() || null;
    setDraftScope(r, editSlug);
    return r;
  });
  const [edit, setEdit] = useState<EditState>(() =>
    editSlug ? { status: "loading", slug: editSlug } : { status: "none" },
  );
  const [reply, setReply] = useState<ReplyState>(() =>
    replyTo ? { status: "loading", slug: replyTo } : { status: "none" },
  );
  // [wp4] /create?theme=<id> picks the theme (unknown -> valentine)
  const [urlTheme] = useState<ThemeId | null>(() => {
    const t = searchParams.get("theme");
    return t === null ? null : getTheme(t).id;
  });
  // const store = useEditorStore(copy.defaultMessage);
  const store = useEditorStore(
    getEditorCopy(urlTheme).defaultMessage,
    urlTheme ?? undefined,
  );
  const actions = useEditorActions(store);
  const { doc, past, future, selection } = store.state;
  // const copy = useMemo(() => getEditorCopy(doc.themeId), [doc.themeId]);
  const copy = useMemo(() => {
    const c = getEditorCopy(doc.themeId);
    // [owner] editing saves over the published card
    return editSlug ? { ...c, editorTitle: "Edit card", publish: "Save" } : c;
  }, [doc.themeId, editSlug]);
  const theme = getTheme(doc.themeId);

  // const [ready, setReady] = useState(() => !hasDraft());
  // const [ready, setReady] = useState(() => !hasDraft() && !replyTo);
  const [ready, setReady] = useState(() => !hasDraft() && !replyTo && !editSlug);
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
      if (d.bg) used.add(d.bg.previewUrl); // [wp4]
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
      // [owner] edit: check the token and the card first (also when a draft
      // exists, so a deleted card or a lost token is reported up front)
      let editCard: Awaited<ReturnType<typeof getManagedCard>> | null = null;
      if (editSlug) {
        const token = getCardToken(editSlug);
        const fail = (status: Exclude<EditState["status"], "none" | "loading" | "ready">, message: string) => {
          setEdit({ status, slug: editSlug, message });
          setReady(true);
        };
        if (!SLUG_RE.test(editSlug)) {
          fail("notFound", ownerErrorMessage("notFound"));
          return;
        }
        if (!token) {
          fail("noToken", ownerErrorMessage("unauthorized"));
          return;
        }
        try {
          editCard = await getManagedCard(editSlug, token);
        } catch (e) {
          if (cancelled || isAbortError(e)) return;
          const kind = e instanceof OwnerError ? e.kind : "server";
          fail(
            kind === "unauthorized" || kind === "notFound" || kind === "gone"
              ? kind
              : "error",
            e instanceof Error && e.message ? e.message : ownerErrorMessage("server"),
          );
          return;
        }
        if (cancelled) return;
      }
      const d = hasDraft() ? await loadDraft() : null;
      if (cancelled) {
        Object.values(d?.photos ?? {}).forEach((p) =>
          URL.revokeObjectURL(p.previewUrl),
        );
        if (d?.bg) URL.revokeObjectURL(d.bg.previewUrl);
        return;
      }
      // [wp4] reply without a draft yet: copy the parent card
      if (!d && replyTo) {
        try {
          const card = await getCard(replyTo);
          if (cancelled) return;
          const doc = docFromCard(card);
          store.load(doc);
          initialDoc.current = doc;
          setReply({ status: "ready", slug: replyTo });
        } catch (e) {
          if (cancelled || isAbortError(e)) return;
          setReply({
            status:
              e instanceof CardError && (e.kind === "notFound" || e.kind === "gone")
                ? "notFound"
                : "error",
            slug: replyTo,
          });
        }
        void gcBlobs(null);
        setReady(true);
        return;
      }
      // [owner] edit without a draft yet: hydrate from the card (the custom
      // background and photos stay remote)
      if (!d && editSlug && editCard) {
        const doc = docFromCard(editCard, { keepBackground: true });
        store.load(doc);
        initialDoc.current = doc;
        setEdit({ status: "ready", slug: editSlug });
        void gcBlobs(null);
        setReady(true);
        return;
      }
      if (editSlug) setEdit({ status: "ready", slug: editSlug });
      if (replyTo) setReply({ status: "ready", slug: replyTo });
      if (d) {
        // Object.values(d.photos).forEach((p) => trackUrl(p.previewUrl));
        Object.values(d.photos).forEach((p) => {
          if (!p.remoteUrl) trackUrl(p.previewUrl); // [wp4] remote: not ours
        });
        // if (d.bg) trackUrl(d.bg.previewUrl); // [wp4]
        if (d.bg && !d.bg.remoteUrl) trackUrl(d.bg.previewUrl); // [owner] remote: not ours
        store.load(d);
        initialDoc.current = d;
        setRestored(true);
        // [wp4] an explicit ?theme=… that differs from the draft switches it
        // (one undo step back to the draft's theme)
        // if (urlTheme && !replyTo && urlTheme !== d.themeId) actions.setTheme(urlTheme);
        if (urlTheme && !replyTo && !editSlug && urlTheme !== d.themeId) actions.setTheme(urlTheme);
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

  // [wp4] keep ?theme= in sync so a reload / shared link keeps the theme
  useEffect(() => {
    if (!ready) return;
    if (searchParams.get("theme") === doc.themeId) return;
    const next = new URLSearchParams(searchParams);
    next.set("theme", doc.themeId);
    setSearchParams(next, { replace: true });
  }, [ready, doc.themeId, searchParams, setSearchParams]);

  // [wp4] load the theme's faces (and the text styles in use) up front so
  // text is measured / drawn with the real font
  const styleKey = doc.textLayers.map((t) => t.style).join(",");
  useEffect(() => {
    void ensureThemeFonts(getTheme(doc.themeId), styleKey.split(","));
  }, [doc.themeId, styleKey]);

  // ----- autosave ----------------------------------------------------------
  const dirty = useRef(false);
  useEffect(() => {
    if (!ready || doc === initialDoc.current) return;
    dirty.current = true;
    const t = window.setTimeout(() => {
      persist(doc);
      dirty.current = false;
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [doc, ready]);
  useEffect(() => {
    const flush = () => {
      if (dirty.current) {
        persist(live.current.doc);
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

  const loadDoc = store.load; // stable
  // const startOver = useCallback(() => {
  //   actions.reset(copy.defaultMessage);
  //   void clearDraft();
  //   setRestored(false);
  // }, [actions, copy.defaultMessage]);
  const startOver = useCallback(() => {
    setRestored(false);
    // [owner] editing: start over = discard the draft, back to the saved card
    if (editSlug) {
      const token = getCardToken(editSlug);
      void clearDraft();
      if (!token) return;
      getManagedCard(editSlug, token)
        .then((card) => {
          const doc = docFromCard(card, { keepBackground: true });
          loadDoc(doc);
          initialDoc.current = doc;
        })
        .catch((e) =>
          setError(e instanceof Error && e.message ? e.message : ownerErrorMessage("server")),
        );
      return;
    }
    actions.reset(copy.defaultMessage);
    void clearDraft();
  }, [actions, copy.defaultMessage, editSlug, loadDoc]);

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

  // ----- [wp4] custom background -------------------------------------------
  const [cropper, setCropper] = useState<CropperState | null>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const bgSources = useRef(new Map<string, Blob>()); // srcId -> source blob

  const closeCropper = useCallback(() => {
    setCropper((c) => {
      c?.source.close();
      return null;
    });
  }, []);

  /** A file was picked for "Upload your own". */
  const pickBackground = useCallback(async (file: File) => {
    setError("");
    setBgBusy(true);
    try {
      const source = await decodeBackground(file);
      setCropper({ source, srcId: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that image.");
    } finally {
      setBgBusy(false);
    }
  }, []);

  /** Re-open the cropper on the original source (memory, else draft DB). */
  const editBackground = useCallback(async () => {
    const bg = live.current.doc.bg;
    if (!bg) return;
    setError("");
    setBgBusy(true);
    try {
      // const blob =
      //   bgSources.current.get(bg.srcId) ?? (await loadBgSource(bg.srcId));
      let blob: Blob | null | undefined = bg.srcId
        ? bgSources.current.get(bg.srcId) ?? (await loadBgSource(bg.srcId))
        : null;
      // [owner] an edited card's background: re-crop the published image
      if (!blob && bg.remoteUrl) {
        try {
          const res = await fetch(bg.remoteUrl, { mode: "cors" });
          blob = res.ok ? await res.blob() : null;
        } catch {
          blob = null;
        }
      }
      if (!blob) throw new Error("The original image is no longer available. Please upload it again.");
      // bgSources.current.set(bg.srcId, blob);
      if (bg.srcId) bgSources.current.set(bg.srcId, blob);
      const source = await decodeBackground(blob);
      // setCropper({ source, srcId: bg.srcId, initial: bg.crop });
      // [owner] a remote background has no stored source: crop it as new
      setCropper(
        bg.srcId
          ? { source, srcId: bg.srcId, initial: bg.crop }
          : { source, srcId: null },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that image.");
    } finally {
      setBgBusy(false);
    }
  }, []);

  const applyBackground = useCallback(
    async (baked: BakedBg, crop: BgCrop) => {
      const c = cropper;
      if (!c) return;
      let srcId = c.srcId;
      if (!srcId) {
        srcId = uid("bgsrc");
        const blob = await sourceBlob(c.source);
        if (blob) {
          bgSources.current.set(srcId, blob);
          void saveBgBlob(srcId, blob);
        }
      }
      const id = uid("bg");
      void saveBgBlob(id, baked.file);
      actions.setCustomBg({
        id,
        file: baked.file,
        previewUrl: trackUrl(URL.createObjectURL(baked.file)),
        srcId,
        crop,
        textColor: baked.textColor,
      });
      closeCropper();
    },
    [cropper, actions, trackUrl, closeCropper],
  );

  // ----- publish -----------------------------------------------------------
  const uploaded = useRef(new Map<string, string>()); // photo / bg id -> url
  const handleCreate = useCallback(async () => {
    const d = live.current.doc;
    const photos = visiblePhotoEntries(d); // hidden/parked photos are not uploaded
    // [wp4] the custom background counts as one more upload
    const bg = isCustomBg(d) ? d.bg! : null;
    // const total = photos.length;
    const total = photos.length + (bg ? 1 : 0);
    let done =
      photos.filter(([, p]) => uploaded.current.has(p.id) || !!p.remoteUrl)
        // .length + (bg && uploaded.current.has(bg.id) ? 1 : 0);
        .length + (bg && (uploaded.current.has(bg.id) || bg.remoteUrl) ? 1 : 0);
    setPublish({ phase: "uploading", done, total });
    try {
      // [wp4] background first (largest); a retry reuses the uploaded URL
      let bgUrl: string | undefined;
      if (bg) {
        // bgUrl = uploaded.current.get(bg.id);
        // [owner] an edited card's background is already on the server
        bgUrl = bg.remoteUrl ?? uploaded.current.get(bg.id);
        if (!bgUrl) {
          // bgUrl = await uploadBackground(bg.file);
          if (!bg.file) throw new Error("The background is missing. Please add it again.");
          bgUrl = await uploadBackground(bg.file);
          uploaded.current.set(bg.id, bgUrl);
          done += 1;
          setPublish({ phase: "uploading", done, total });
        }
      }
      const urlsOut = await Promise.all(
        photos.map(async ([, p]) => {
          const cached = uploaded.current.get(p.id);
          if (cached) return cached;
          // [wp4] remote photos (reply) are already on the server
          if (p.remoteUrl) return p.remoteUrl;
          if (!p.file) throw new Error("A photo is missing. Please add it again.");
          // const url = await uploadOne(p.file);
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
      // [wp4] options object: themeId (+ custom background, parentSlug)
      // const data = await createCard(
      //   d.templateId, message, textColor, textStyle,
      //   photoBody, stickerBody, textBody, d.revealType,
      // );
      // [owner] edit: replace the card's content (PUT); the API keeps the
      // parent link, so parentSlug is not sent
      if (editSlug) {
        const token = getCardToken(editSlug);
        if (!token) throw new OwnerError("unauthorized", ownerErrorMessage("unauthorized"));
        const place = bg?.remotePlacement ?? { x: 0, y: 0, scale: 1 };
        await updateCard(editSlug, token, {
          themeId: d.themeId,
          templateId: d.templateId,
          message,
          textColor,
          textStyle,
          photos: photoBody,
          stickers: stickerBody,
          textLayers: textBody,
          revealType: d.revealType,
          ...(bg && bgUrl
            ? { bgUrl, bgX: place.x, bgY: place.y, bgScale: place.scale }
            : {}),
        });
        await clearDraft();
        dirty.current = false;
        initialDoc.current = live.current.doc;
        setPublish({ phase: "idle" });
        nav(`/c/${encodeURIComponent(editSlug)}`, { state: { saved: true } });
        return;
      }
      const data = await createCard({
        themeId: d.themeId,
        templateId: d.templateId,
        message,
        textColor,
        textStyle,
        photos: photoBody,
        stickers: stickerBody,
        textLayers: textBody,
        revealType: d.revealType,
        parentSlug: replyTo ?? undefined, // [wp4] reply
        // [wp4] custom background: already baked to 1080x1920 (no offset)
        ...(bg && bgUrl ? { bgUrl, bgX: 0, bgY: 0, bgScale: 1 } : {}),
      });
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
  // }, [nav, replyTo]);
  }, [nav, replyTo, editSlug]);

  const dismissPublishError = useCallback(
    () => setPublish({ phase: "idle" }),
    [],
  );

  return useMemo(
    () => ({
      copy,
      theme,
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
      cropper,
      bgBusy,
      pickBackground,
      editBackground,
      applyBackground,
      closeCropper,
      reply,
      edit, // [owner]
    }),
    [
      copy,
      theme,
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
      cropper,
      bgBusy,
      pickBackground,
      editBackground,
      applyBackground,
      closeCropper,
      reply,
      edit,
    ],
  );
}

export type EditorApi = ReturnType<typeof useEditor>;
