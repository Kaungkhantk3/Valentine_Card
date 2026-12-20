// [wp3] All user-facing editor labels live here so the theme work (WP5) can
// swap them per theme (e.g. Christmas / New Year) without touching components.
// Keep this a plain object: `getEditorCopy()` is the single read point.

export type EditorCopy = {
  appName: string;
  editorTitle: string;
  defaultMessage: string;
  publish: string;
  publishing: string;
  photosTitle: string;
  photosHint: string;
  addPhotoCta: string;
  addPhotoToFrame: string;
  textTitle: string;
  stickersTitle: string;
  layoutTitle: string;
  revealTitle: string;
  emptyCardHint: string;
  draftRestored: string;
  startOver: string;
};

export const DEFAULT_EDITOR_COPY: EditorCopy = {
  appName: "Valentine Card",
  editorTitle: "Editor",
  defaultMessage: "Happy Valentine's Day!",
  publish: "Finish",
  publishing: "Saving…",
  photosTitle: "Your photos",
  photosHint: "Add up to 5 photos, then drag, pinch or use the handle.",
  addPhotoCta: "Add photos",
  addPhotoToFrame: "Add photo",
  textTitle: "Text",
  stickersTitle: "Stickers",
  layoutTitle: "Layout",
  revealTitle: "Unlock animation",
  emptyCardHint: "Tap a frame to add a photo",
  draftRestored: "Restored your draft",
  startOver: "Start over",
};

// TODO[wp5]: return the active theme's copy (themeId -> Partial<EditorCopy>).
export function getEditorCopy(): EditorCopy {
  return DEFAULT_EDITOR_COPY;
}
