// [wp3] Draft autosave: non-binary state in sessionStorage, photo blobs in
// IndexedDB (keyed by photo id). Survives refresh and in-tab navigation
// (e.g. /unlock-demo and back); cleared after a successful publish.

// [wp4] templates of every theme are valid now
// import { templates } from "../templates";
import { findTemplate, isThemeId, themeFromTemplateId } from "../../../themes";
import type { EditorBg, EditorDoc, EditorPhoto } from "./model";
import { CUSTOM_ID, MAIN_TEXT_ID, isRevealType } from "./model";
import { retemplate } from "./actions";
import { safeUrl } from "../../../lib/safeUrl";
import { getTheme } from "../../../themes";
import { deleteBlobs, getBlob, listBlobs, putBlob } from "./draftDb";

// [wp4] keys are scoped: a reply draft (per parent slug) never clobbers the
// new-card draft. The default scope keeps the original key names.
// const DRAFT_KEY = "card-editor-draft-v1";
// const DRAFT_ID_KEY = "card-editor-draft-id";
const BASE_DRAFT_KEY = "card-editor-draft-v1";
const BASE_DRAFT_ID_KEY = "card-editor-draft-id";
let DRAFT_KEY = BASE_DRAFT_KEY;
let DRAFT_ID_KEY = BASE_DRAFT_ID_KEY;

/** [wp4] null = new card; a slug = the reply to that card. */
// export function setDraftScope(replyTo: string | null): void {
//   const sfx = replyTo ? `:reply:${replyTo}` : "";
/** [owner] `editSlug`: the owner editing that card (its own scope). */
export function setDraftScope(replyTo: string | null, editSlug?: string | null): void {
  const sfx = editSlug
    ? `:edit:${editSlug}`
    : replyTo
      ? `:reply:${replyTo}`
      : "";
  DRAFT_KEY = BASE_DRAFT_KEY + sfx;
  DRAFT_ID_KEY = BASE_DRAFT_ID_KEY + sfx;
}
const STALE_MS = 3 * 24 * 60 * 60 * 1000;

type StoredPhoto = Omit<EditorPhoto, "file" | "previewUrl">;
// [wp4] the custom background is stored without its File / object URL
type StoredBg = Omit<EditorBg, "file" | "previewUrl">;
// type StoredDoc = Omit<EditorDoc, "photos"> & {
//   photos: Record<string, StoredPhoto>;
// };
type StoredDoc = Omit<EditorDoc, "photos" | "bg"> & {
  photos: Record<string, StoredPhoto>;
  bg?: StoredBg | null;
};
type StoredDraft = { v: 1; draftId: string; savedAt: number; doc: StoredDoc };

function ss(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getDraftId(): string {
  const s = ss();
  let id = s?.getItem(DRAFT_ID_KEY) ?? null;
  if (!id) {
    id = `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      s?.setItem(DRAFT_ID_KEY, id);
    } catch {
      /* storage full/disabled: draft just won't persist */
    }
  }
  return id;
}

export function saveDraft(doc: EditorDoc): void {
  const photos: Record<string, StoredPhoto> = {};
  for (const [k, p] of Object.entries(doc.photos)) {
    const { file, previewUrl, ...rest } = p;
    void file;
    void previewUrl;
    photos[k] = rest;
  }
  let bg: StoredBg | null = null;
  if (doc.bg) {
    const { file, previewUrl, ...rest } = doc.bg;
    void file;
    void previewUrl;
    bg = rest;
  }
  const draft: StoredDraft = {
    v: 1,
    draftId: getDraftId(),
    savedAt: Date.now(),
    // doc: { ...doc, photos },
    doc: { ...doc, photos, bg },
  };
  try {
    ss()?.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* ignore */
  }
}

/** Forget the saved state but keep photo blobs (undo may still need them). */
export function dropDraftState(): void {
  try {
    ss()?.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

export function hasDraft(): boolean {
  return !!ss()?.getItem(DRAFT_KEY);
}

function isNum(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function readStored(): StoredDraft | null {
  try {
    const raw = ss()?.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as StoredDraft;
    if (d?.v !== 1 || !d.doc || typeof d.doc !== "object") return null;
    const doc = d.doc;
    // if (!templates[doc.templateId]) return null;
    // if (!findTemplate(doc.templateId)) return null;
    if (doc.bg && !okBg(doc.bg)) doc.bg = null;
    if (doc.templateId === CUSTOM_ID) {
      if (!doc.bg) doc.templateId = getTheme(doc.themeId).defaultTemplateId;
    } else if (!findTemplate(doc.templateId)) return null;
    // drafts saved before themes existed are valentine (or implied by template)
    if (!isThemeId(doc.themeId)) doc.themeId = themeFromTemplateId(doc.templateId).id;
    if (!Array.isArray(doc.stickers) || !Array.isArray(doc.textLayers))
      return null;
    if (!doc.textLayers.some((t) => t.id === MAIN_TEXT_ID)) return null;
    const okXf = (o: { x: unknown; y: unknown; scale: unknown; rotate: unknown }) =>
      isNum(o.x) && isNum(o.y) && isNum(o.scale) && isNum(o.rotate);
    if (!doc.stickers.every(okXf) || !doc.textLayers.every(okXf)) return null;
    if (doc.revealType !== undefined && !isRevealType(doc.revealType))
      doc.revealType = undefined;
    return d;
  } catch {
    return null;
  }
}

function okBg(b: StoredBg): boolean {
  const c = b?.crop;
  return (
    typeof b?.id === "string" &&
    typeof b.srcId === "string" &&
    typeof b.textColor === "string" &&
    !!c &&
    (c.mode === "cover" || c.mode === "fit") &&
    isNum(c.zoom) &&
    isNum(c.x) &&
    isNum(c.y)
  );
}

/** [wp4] Stores a background blob (baked JPEG or source) for the current draft. */
export function saveBgBlob(key: string, blob: Blob): Promise<unknown> {
  return putBlob({
    key,
    draftId: getDraftId(),
    blob,
    type: blob.type || "image/jpeg",
    savedAt: Date.now(),
  });
}

/** [wp4] A stored background source blob (for "Edit background" after reload). */
export async function loadBgSource(key: string): Promise<Blob | null> {
  return (await getBlob(key))?.blob ?? null;
}

/** Stores a photo's (already downscaled) blob for the current draft. */
export function savePhotoBlob(photo: { id: string; file?: File }): void {
  if (!photo.file) return; // [wp4] remote photos have no blob
  void putBlob({
    key: photo.id,
    draftId: getDraftId(),
    blob: photo.file,
    type: photo.file.type,
    savedAt: Date.now(),
  });
}

/**
 * Restores the draft of this tab, re-creating photo Files and object URLs.
 * Photos whose blob is missing are dropped.
 */
export async function loadDraft(): Promise<EditorDoc | null> {
  const d = readStored();
  if (!d) return null;
  const photos: Record<number, EditorPhoto> = {};
  await Promise.all(
    Object.entries(d.doc.photos ?? {}).map(async ([k, p]) => {
      if (!p || typeof p.id !== "string" || !okPhoto(p)) return;
      // [wp4] remote photos (reply) have no blob: reuse their URL
      if (typeof p.remoteUrl === "string") {
        const url = safeUrl(p.remoteUrl);
        if (url) photos[Number(k)] = { ...p, remoteUrl: url, previewUrl: url };
        return;
      }
      const rec = await getBlob(p.id);
      if (!rec?.blob) return;
      // the API checks the file extension, so keep one that matches the type
      const ext = rec.type === "image/jpeg" ? "jpg" : rec.type.split("/")[1] || "jpg";
      const file = new File([rec.blob], `photo.${ext}`, { type: rec.type });
      photos[Number(k)] = { ...p, file, previewUrl: URL.createObjectURL(file) };
    }),
  );
  // [wp4] custom background: re-create its File / object URL
  let bg: EditorBg | null = null;
  const sb = d.doc.bg;
  // [owner] an edited card's background stays remote (no blob)
  const remoteBg = sb && typeof sb.remoteUrl === "string" ? safeUrl(sb.remoteUrl) : undefined;
  if (sb && remoteBg) {
    bg = { ...sb, remoteUrl: remoteBg, previewUrl: remoteBg };
  } else if (sb) {
    const rec = await getBlob(sb.id);
    if (rec?.blob) {
      const file = new File([rec.blob], "background.jpg", { type: "image/jpeg" });
      bg = { ...sb, file, previewUrl: URL.createObjectURL(file) };
    }
  }
  // return { ...d.doc, photos };
  const doc: EditorDoc = { ...d.doc, photos, bg };
  if (doc.templateId === CUSTOM_ID && !bg) {
    return retemplate(doc, getTheme(doc.themeId).defaultTemplateId);
  }
  return doc;
}

function okPhoto(p: StoredPhoto): boolean {
  return isNum(p.x) && isNum(p.y) && isNum(p.scale) && isNum(p.rotate);
}

/** Drops blobs no longer referenced by this draft, and stale other drafts. */
export async function gcBlobs(doc: EditorDoc | null): Promise<void> {
  const keep = new Set(Object.values(doc?.photos ?? {}).map((p) => p.id));
  // [wp4] the background's baked JPEG and its source
  if (doc?.bg) {
    keep.add(doc.bg.id);
    keep.add(doc.bg.srcId);
  }
  const me = getDraftId();
  const now = Date.now();
  const all = await listBlobs();
  const del = all
    .filter((r) =>
      r.draftId === me ? !keep.has(r.key) : now - r.savedAt > STALE_MS,
    )
    .map((r) => r.key);
  await deleteBlobs(del);
}

export async function clearDraft(): Promise<void> {
  const me = getDraftId();
  try {
    ss()?.removeItem(DRAFT_KEY);
    ss()?.removeItem(DRAFT_ID_KEY);
  } catch {
    /* ignore */
  }
  const all = await listBlobs();
  await deleteBlobs(all.filter((r) => r.draftId === me).map((r) => r.key));
}
