// Helpers shared by the generated seasonal themes.

import type { TEMPLATE_FRAME } from "../pages/create/templates";
import type { StickerDef } from "../pages/create/stickers";

// Same placeholder path the valentine templates carry; masking uses SHAPES.
const FRAME_D =
  "M50 86 C22 68 10 55 10 38 C10 26 18 18 30 18 C38 18 45 22 50 29 C55 22 62 18 70 18 C82 18 90 26 90 38 C90 55 78 68 50 86 Z";

/** Photo frame in 1080x1920 space, same shape as the valentine templates. */
export function frame(x: number, y: number, w: number, h: number): TEMPLATE_FRAME {
  return { kind: "path", x, y, w, h, d: FRAME_D };
}

/**
 * Namespaced sticker list: id "<prefix>-<name>", src /stickers/<dir>/<name>.svg
 * (the API derives the same src from the id).
 */
export function seasonalStickers(
  prefix: "xmas" | "ny",
  items: ReadonlyArray<readonly [name: string, label: string]>,
): StickerDef[] {
  return items.map(([name, label]) => ({
    id: `${prefix}-${name}`,
    src: `/stickers/${prefix}/${name}.svg`,
    label,
  }));
}
