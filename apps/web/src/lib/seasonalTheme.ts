// [wp5] Which theme the landing page features by default.
//   Dec 1 - Dec 25  -> christmas
//   Dec 26 - Jan 7  -> newyear
//   Feb 1 - Feb 14  -> valentine
//   otherwise       -> valentine
// `?theme=<id>` overrides it (see Home).

import { isThemeId, type ThemeId } from "../themes";

export function seasonalThemeId(now: Date = new Date()): ThemeId {
  const m = now.getMonth() + 1; // 1..12
  const d = now.getDate();
  if (m === 12 && d <= 25) return "christmas";
  if ((m === 12 && d >= 26) || (m === 1 && d <= 7)) return "newyear";
  if (m === 2 && d <= 14) return "valentine";
  return "valentine";
}

/** `?theme=` if it names a theme, else the seasonal default. */
export function landingThemeId(search: string | URLSearchParams, now?: Date): ThemeId {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  const t = q.get("theme");
  return isThemeId(t) ? t : seasonalThemeId(now);
}
