// [wp3] Option lists shared by the text panel and the text edit overlay.
import type { TextStyle } from "../types";

export const TEXT_COLORS = [
  "#FF3B8E",
  "#E11D48",
  "#FFFFFF",
  "#111827",
  "#F59E0B",
  "#FDE68A",
  "#A855F7",
  "#0EA5E9",
  "#10B981",
];

export const TEXT_STYLE_OPTIONS: { id: TextStyle; label: string }[] = [
  { id: "modern", label: "Modern" },
  { id: "classic", label: "Classic" },
  { id: "handwritten", label: "Handwritten" },
  { id: "elegant", label: "Elegant" },
];
