// [wp3] Reducer-based editor store with undo/redo.
//
// - doc snapshots in past/future (cap 50)
// - continuous edits (typing, sliders, keyboard nudges, wheel) pass a
//   `mergeKey`: consecutive edits with the same key within MERGE_MS replace the
//   last history entry instead of pushing a new one
// - gestures commit ONCE on pointerup (see engine.ts), so a drag = one step
// - the reducer is pure (Date.now() is passed in the action); recipes must be
//   pure too (no URL.createObjectURL etc. inside them)

import { useMemo, useReducer } from "react";
import {
  createInitialDoc,
  layerExists,
  type EditorDoc,
  type LayerKey,
} from "./model";
import type { ThemeId } from "../../../themes";

export const HISTORY_CAP = 50;
export const MERGE_MS = 500;

export type EditorState = {
  doc: EditorDoc;
  past: EditorDoc[];
  future: EditorDoc[];
  selection: LayerKey | null;
  mergeKey: string | null;
  mergeAt: number;
};

export type ApplyOptions = {
  /** merge with the previous edit if it had the same key (within MERGE_MS) */
  mergeKey?: string;
  /** set selection after applying (null clears, undefined keeps); a
   *  function receives the new doc (e.g. to find where a photo landed) */
  select?: LayerKey | null | ((doc: EditorDoc) => LayerKey | null);
  /** false = do not record history (e.g. restoring a draft) */
  history?: boolean;
};

export type EditorAction =
  | {
      type: "apply";
      recipe: (doc: EditorDoc) => EditorDoc;
      opts?: ApplyOptions;
      now: number;
    }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "select"; key: LayerKey | null }
  | { type: "load"; doc: EditorDoc };

function fixSelection(doc: EditorDoc, sel: LayerKey | null): LayerKey | null {
  return sel && layerExists(doc, sel) ? sel : null;
}

export function editorReducer(
  state: EditorState,
  action: EditorAction,
): EditorState {
  switch (action.type) {
    case "apply": {
      const next = action.recipe(state.doc);
      const opts = action.opts ?? {};
      const wantSel =
        opts.select === undefined
          ? state.selection
          : typeof opts.select === "function"
            ? opts.select(next)
            : opts.select;
      if (next === state.doc) {
        return wantSel === state.selection
          ? state
          : { ...state, selection: fixSelection(next, wantSel) };
      }
      const selection = fixSelection(next, wantSel);
      if (opts.history === false) {
        return { ...state, doc: next, selection };
      }
      const merge =
        !!opts.mergeKey &&
        opts.mergeKey === state.mergeKey &&
        action.now - state.mergeAt < MERGE_MS &&
        state.past.length > 0;
      const past = merge
        ? state.past
        : [...state.past, state.doc].slice(-HISTORY_CAP);
      return {
        doc: next,
        past,
        future: [],
        selection,
        mergeKey: opts.mergeKey ?? null,
        mergeAt: action.now,
      };
    }
    case "undo": {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        doc: prev,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future].slice(0, HISTORY_CAP),
        selection: fixSelection(prev, state.selection),
        mergeKey: null,
        mergeAt: 0,
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        doc: next,
        past: [...state.past, state.doc].slice(-HISTORY_CAP),
        future: state.future.slice(1),
        selection: fixSelection(next, state.selection),
        mergeKey: null,
        mergeAt: 0,
      };
    }
    case "select": {
      const selection = fixSelection(state.doc, action.key);
      return selection === state.selection ? state : { ...state, selection };
    }
    case "load":
      return {
        doc: action.doc,
        past: [],
        future: [],
        selection: null,
        mergeKey: null,
        mergeAt: 0,
      };
  }
}

// [wp4] the starting doc depends on the theme
export function initEditorState({
  defaultMessage,
  themeId,
}: {
  defaultMessage: string;
  themeId?: ThemeId;
}): EditorState {
  return {
    // doc: createInitialDoc(defaultMessage),
    doc: createInitialDoc(defaultMessage, themeId),
    past: [],
    future: [],
    selection: null,
    mergeKey: null,
    mergeAt: 0,
  };
}

export type EditorStore = {
  state: EditorState;
  /** stable */
  apply: (recipe: (doc: EditorDoc) => EditorDoc, opts?: ApplyOptions) => void;
  undo: () => void;
  redo: () => void;
  select: (key: LayerKey | null) => void;
  load: (doc: EditorDoc) => void;
};

export function useEditorStore(
  defaultMessage: string,
  themeId?: ThemeId,
): EditorStore {
  const [state, dispatch] = useReducer(
    editorReducer,
    { defaultMessage, themeId },
    initEditorState,
  );
  const fns = useMemo(
    () => ({
      apply: (recipe: (doc: EditorDoc) => EditorDoc, opts?: ApplyOptions) =>
        dispatch({ type: "apply", recipe, opts, now: Date.now() }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      select: (key: LayerKey | null) => dispatch({ type: "select", key }),
      load: (doc: EditorDoc) => dispatch({ type: "load", doc }),
    }),
    [],
  );
  return { state, ...fns };
}
