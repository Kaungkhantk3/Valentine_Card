// [wp3] All user-facing editor labels live here so the theme work (WP5) can
// swap them per theme (e.g. Christmas / New Year) without touching components.
// Keep this a plain object: `getEditorCopy()` is the single read point.

import { getTheme, type ThemeId } from "../../../themes";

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
  // [wp4] themes, custom background, reply
  occasionTitle: string;
  uploadOwn: string;
  uploadOwnHint: string;
  uploadRights: string;
  yourBackground: string;
  editBackground: string;
  removeBackground: string;
  replyingTo: string;
  viewOriginal: string;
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
  occasionTitle: "Occasion",
  uploadOwn: "Upload your own",
  uploadOwnHint: "Use your own photo as the background",
  uploadRights: "Only upload images you have the right to use.",
  yourBackground: "Your background",
  editBackground: "Edit background",
  removeBackground: "Remove",
  replyingTo: "Replying to a card",
  viewOriginal: "View it",
};

// [wp4] replaced: per-theme copy (valentine = DEFAULT_EDITOR_COPY, unchanged)
// export function getEditorCopy(): EditorCopy {
//   return DEFAULT_EDITOR_COPY;
// }
const THEME_COPY: Record<ThemeId, Partial<EditorCopy>> = {
  valentine: {},
  christmas: {
    appName: "Christmas Card",
    defaultMessage: getTheme("christmas").copy.defaultMessage,
  },
  newyear: {
    appName: "New Year Card",
    defaultMessage: getTheme("newyear").copy.defaultMessage,
  },
};

export function getEditorCopy(themeId?: string | null): EditorCopy {
  const id = getTheme(themeId).id;
  return { ...DEFAULT_EDITOR_COPY, ...THEME_COPY[id] };
}
