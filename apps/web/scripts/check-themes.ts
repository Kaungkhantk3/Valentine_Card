// Validates the theme registry against the API contract and the static assets.
// Run: npm run check:themes   (npx tsx scripts/check-themes.ts)

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { THEMES, THEME_IDS, THEME_LIST, getTheme, themeFromTemplateId } from "../src/themes/index.ts";
import { templates as ORIGINAL_TEMPLATES } from "../src/pages/create/templates.ts";
import { STICKERS as ORIGINAL_STICKERS } from "../src/pages/create/stickers.ts";
import { SHAPES } from "../src/pages/create/shapes.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const W = 1080;
const H = 1920;

// Fallback copy of the API contract (apps/api/src/lib/validation.ts); the real
// module is preferred when the api workspace (and its deps) is present.
let contract = {
  TEMPLATE_ID_RE: /^(t[1-8]|val-[a-z0-9-]{1,20}|xmas-[a-z0-9-]{1,20}|ny-[a-z0-9-]{1,20}|custom)$/,
  THEME_IDS: ["valentine", "christmas", "newyear"] as readonly string[],
  STICKER_IDS: [] as readonly string[],
  stickerSrcFor: null as null | ((id: string) => string | null),
  source: "fallback copy",
};
try {
  const api = await import("../../api/src/lib/validation.ts");
  contract = {
    TEMPLATE_ID_RE: api.TEMPLATE_ID_RE,
    THEME_IDS: api.THEME_IDS,
    STICKER_IDS: api.STICKER_IDS,
    stickerSrcFor: api.stickerSrcFor,
    source: "apps/api/src/lib/validation.ts",
  };
} catch (e) {
  console.warn(`! could not import API validation (${(e as Error).message}); using fallback copy`);
}

const errors: string[] = [];
const warnings: string[] = [];
const err = (m: string) => errors.push(m);
const warn = (m: string) => warnings.push(m);

const publicFile = (src: string) => join(PUBLIC, src.replace(/^\//, ""));

// --- theme ids -------------------------------------------------------------
if (!isDeepStrictEqual([...THEME_IDS], [...contract.THEME_IDS]))
  err(`THEME_IDS ${JSON.stringify(THEME_IDS)} != API ${JSON.stringify(contract.THEME_IDS)}`);
for (const id of THEME_IDS) if (THEMES[id].id !== id) err(`THEMES.${id}.id is "${THEMES[id].id}"`);
if (getTheme("nope").id !== "valentine") err("getTheme fallback is not valentine");

// --- valentine wraps the original exports ----------------------------------
const val = THEMES.valentine;
if (val.stickers !== ORIGINAL_STICKERS) err("valentine.stickers is not the original STICKERS array");
const origList = Object.values(ORIGINAL_TEMPLATES);
if (!isDeepStrictEqual(val.templates, origList)) err("valentine.templates != Object.values(templates)");
val.templates.forEach((t, i) => {
  if (t !== origList[i]) err(`valentine.templates[${i}] is not the original object (by reference)`);
});

// --- templates -------------------------------------------------------------
const seenTpl = new Set<string>();
for (const theme of THEME_LIST) {
  const prefix = theme.id === "christmas" ? "xmas-" : theme.id === "newyear" ? "ny-" : null;
  if (!theme.templates.some((t) => t.id === theme.defaultTemplateId))
    err(`${theme.id}: defaultTemplateId "${theme.defaultTemplateId}" not in templates`);
  for (const t of theme.templates) {
    const where = `${theme.id}/${t.id}`;
    if (seenTpl.has(t.id)) err(`duplicate template id ${t.id}`);
    seenTpl.add(t.id);
    if (!contract.TEMPLATE_ID_RE.test(t.id)) err(`${where}: id rejected by API TEMPLATE_ID_RE`);
    if (prefix && !t.id.startsWith(prefix)) err(`${where}: id must start with ${prefix}`);
    if (themeFromTemplateId(t.id).id !== theme.id) err(`${where}: themeFromTemplateId -> ${themeFromTemplateId(t.id).id}`);
    if (typeof t.backgroundSrc !== "string" || !t.backgroundSrc.startsWith("/"))
      err(`${where}: backgroundSrc must be a same-origin path`);
    else if (!existsSync(publicFile(t.backgroundSrc))) err(`${where}: missing ${t.backgroundSrc}`);
    else if (t.backgroundSrc.endsWith(".svg")) {
      const svg = readFileSync(publicFile(t.backgroundSrc), "utf8");
      const kb = statSync(publicFile(t.backgroundSrc)).size / 1024;
      if (!/viewBox="0 0 1080 1920"/.test(svg)) err(`${where}: svg viewBox must be 0 0 1080 1920`);
      if (/<foreignObject|<text|@import|font-family|<image|<script/i.test(svg))
        err(`${where}: svg contains foreignObject/text/fonts/images/scripts`);
      if (/(href|src)="(https?:)?\/\//i.test(svg)) err(`${where}: svg has an external reference`);
      if (kb > 20) err(`${where}: svg is ${kb.toFixed(1)}KB (> 20KB)`);
      else if (kb > 15) warn(`${where}: svg is ${kb.toFixed(1)}KB (> 15KB target)`);
    }
    if (t.name !== undefined && typeof t.name !== "string") err(`${where}: name must be a string`);
    if (t.defaultShape !== undefined && !(t.defaultShape in SHAPES)) err(`${where}: unknown defaultShape`);
    const frames = t.frames ?? [];
    if (!Array.isArray(frames)) err(`${where}: frames must be an array`);
    if (frames.length > 4) err(`${where}: more than 4 frames`);
    if (t.frameRotations && t.frameRotations.length !== frames.length)
      err(`${where}: frameRotations length ${t.frameRotations.length} != frames ${frames.length}`);
    frames.forEach((fr, i) => {
      const f = `${where} frame ${i}`;
      if (fr.kind !== "path" && fr.kind !== "rect") err(`${f}: kind must be path|rect`);
      if (fr.kind === "path" && typeof fr.d !== "string") err(`${f}: path frame needs d`);
      for (const k of ["x", "y", "w", "h"] as const)
        if (typeof fr[k] !== "number" || !Number.isFinite(fr[k])) err(`${f}: ${k} must be a number`);
      if (fr.w <= 0 || fr.h <= 0) err(`${f}: non-positive size`);
      const inside = fr.x >= 0 && fr.y >= 0 && fr.x + fr.w <= W && fr.y + fr.h <= H;
      // the original valentine PNG templates have hand-placed frames that bleed
      // off the edge (t6); only seasonal templates must fit.
      if (!inside) (prefix ? err : warn)(`${f}: outside ${W}x${H} (${fr.x},${fr.y},${fr.w},${fr.h})`);
      if (prefix && Math.abs(fr.w - fr.h) > 1) err(`${f}: seasonal frames must be square (shape masks)`);
    });
    if (t.textArea) {
      const a = t.textArea;
      if (a.x < 0 || a.y < 0 || a.x + a.w > W || a.y + a.h > H) err(`${where}: textArea outside the card`);
      frames.forEach((fr, i) => {
        const overlap = a.x < fr.x + fr.w && fr.x < a.x + a.w && a.y < fr.y + fr.h && fr.y < a.y + a.h;
        if (overlap) err(`${where}: textArea overlaps frame ${i}`);
      });
    } else if (prefix) err(`${where}: seasonal templates need a textArea`);
  }
  if (prefix) {
    const counts = theme.templates.map((t) => (t.frames ?? []).length);
    if (!counts.includes(0)) err(`${theme.id}: needs a free-placement (no frames) template`);
    if (!theme.templates.some((t) => (t.frames ?? []).some((f) => f.w >= 600)))
      err(`${theme.id}: needs a template with a large (>=600px) photo frame`);
  }
}

// --- stickers --------------------------------------------------------------
const seenSticker = new Set<string>();
for (const theme of THEME_LIST) {
  for (const s of theme.stickers) {
    const where = `${theme.id} sticker ${s.id}`;
    if (seenSticker.has(s.id)) err(`duplicate sticker id ${s.id}`);
    seenSticker.add(s.id);
    if (!s.label) err(`${where}: missing label`);
    if (!existsSync(publicFile(s.src))) err(`${where}: missing file ${s.src}`);
    if (contract.stickerSrcFor) {
      const derived = contract.stickerSrcFor(s.id);
      if (derived !== s.src) err(`${where}: API derives src ${derived}, theme has ${s.src}`);
    }
    if (s.src.endsWith(".svg") && existsSync(publicFile(s.src))) {
      const size = statSync(publicFile(s.src)).size;
      const svg = readFileSync(publicFile(s.src), "utf8");
      if (size > 6144) err(`${where}: ${size} bytes (> 6KB)`);
      if (!/viewBox="0 0 512 512"/.test(svg)) err(`${where}: viewBox must be 0 0 512 512`);
      if (/<foreignObject|<text|<image|<script|font-family/i.test(svg)) err(`${where}: disallowed svg content`);
    }
  }
}
if (contract.STICKER_IDS.length) {
  const valIds = ORIGINAL_STICKERS.map((s) => s.id);
  if (!isDeepStrictEqual([...valIds].sort(), [...contract.STICKER_IDS].sort()))
    err("valentine STICKERS ids differ from API STICKER_IDS");
}

// --- report ----------------------------------------------------------------
const nTpl = THEME_LIST.reduce((n, t) => n + t.templates.length, 0);
const nSt = THEME_LIST.reduce((n, t) => n + t.stickers.length, 0);
console.log(`themes: ${THEME_LIST.length}, templates: ${nTpl}, stickers: ${nSt} (contract: ${contract.source})`);
for (const w of warnings) console.warn(`warn: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\n${errors.length} error(s)`);
  process.exit(1);
}
console.log("check:themes OK");
