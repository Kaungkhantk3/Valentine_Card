// Unit-style checks for pure security helpers (no DB / MinIO needed).
// Run: npm run check:helpers   (from apps/api)
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { z } from "zod";
// import { sniffImageType } from "../src/lib/fileType"; // [wp1] + stripJpegMetadata
import { sniffImageType, stripJpegMetadata } from "../src/lib/fileType";
import {
  isAllowedPhotoUrl,
  isAllowedSticker,
  buildCardContentSchema,
  buildCardContentObject,
  withCardContentRules,
  stickerSrcFor,
  TEMPLATE_ID_RE,
  XMAS_STICKER_IDS,
  NY_STICKER_IDS,
  STICKER_IDS,
} from "../src/lib/validation";
import {
  escapeHtml,
  renderCardPreviewHtml,
  renderNotFoundHtml,
  LINK_PREVIEW_CSP,
} from "../src/lib/linkPreview";
import {
  makeSlug,
  makeEditToken,
  hashToken,
  hexDigestsEqual,
  extractBearerToken,
} from "../src/lib/tokens";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const b = (...bytes: number[]) => Buffer.from(bytes);
const s = (str: string) => Buffer.from(str, "latin1");

check("sniff: jpeg/png/gif/webp detected from magic bytes", () => {
  assert.equal(sniffImageType(b(0xff, 0xd8, 0xff, 0xe0))?.ext, "jpg");
  assert.equal(
    sniffImageType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.mime,
    "image/png",
  );
  assert.equal(sniffImageType(s("GIF89a...."))?.ext, "gif");
  assert.equal(sniffImageType(s("GIF87a"))?.ext, "gif");
  assert.equal(sniffImageType(s("RIFF\0\0\0\0WEBPVP8 "))?.ext, "webp");
});

check("sniff: rejects fakes / truncated / other formats", () => {
  assert.equal(sniffImageType(s("<svg xmlns=...>")), null);
  assert.equal(sniffImageType(s("%PDF-1.7")), null);
  assert.equal(sniffImageType(b(0x89, 0x50, 0x4e, 0x47)), null); // truncated PNG
  assert.equal(sniffImageType(s("RIFF\0\0\0\0WAVE")), null);
  assert.equal(sniffImageType(Buffer.alloc(0)), null);
});

const BASE = "http://localhost:9000";
const BUCKET = "vday";
const okUrl = (u: string) => isAllowedPhotoUrl(u, BASE, BUCKET);

check("photo url: accepts uploaded photo objects", () => {
  assert.ok(okUrl("http://localhost:9000/vday/photos/1700000000000-abc123.jpg"));
});

check("photo url: rejects other origins, paths, schemes, tricks", () => {
  for (const u of [
    "https://localhost:9000/vday/photos/a.jpg", // scheme differs -> origin differs
    "http://localhost:9001/vday/photos/a.jpg",
    "http://evil.com/vday/photos/a.jpg",
    "http://localhost:9000.evil.com/vday/photos/a.jpg",
    "http://user:pw@localhost:9000/vday/photos/a.jpg",
    "http://localhost:9000/vday/cards/a.png",
    "http://localhost:9000/other/photos/a.jpg",
    "http://localhost:9000/vday/photos/../cards/a.png",
    "http://localhost:9000/vday/photos/%2e%2e/cards/a.png",
    "http://localhost:9000/vday/photos/a%2Fb.jpg",
    "http://localhost:9000/vday/photos/sub/a.jpg",
    "http://localhost:9000/vday/photos/a.jpg?x=1",
    "http://localhost:9000/vday/photos/a.jpg#x",
    "http://localhost:9000/vday/photos/",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "/vday/photos/a.jpg",
    "not a url",
    "http://localhost:9000/vday/photos/" + "a".repeat(2100),
  ]) {
    assert.equal(okUrl(u), false, u);
  }
});

check("photo url: honours a path prefix in the public base", () => {
  assert.ok(
    isAllowedPhotoUrl("https://cdn.example.com/s3/vday/photos/a.jpg", "https://cdn.example.com/s3", BUCKET),
  );
  assert.equal(
    isAllowedPhotoUrl("https://cdn.example.com/vday/photos/a.jpg", "https://cdn.example.com/s3", BUCKET),
    false,
  );
});

check("stickers: allowlist requires matching id and src", () => {
  assert.ok(isAllowedSticker("cupid", "/stickers/cupid.png"));
  assert.equal(isAllowedSticker("cupid", "/stickers/kiss.png"), false);
  assert.equal(isAllowedSticker("evil", "/stickers/evil.png"), false);
  assert.equal(isAllowedSticker("cupid", "https://evil.com/stickers/cupid.png"), false);
});

check("schema: bounds, enums, colors", () => {
  const schema = buildCardContentSchema(okUrl);
  const base = { templateId: "t1" };
  assert.ok(schema.safeParse(base).success);
  assert.ok(
    schema.safeParse({
      ...base,
      message: "It's \"fine\" <3",
      textColor: "#FF3B8E",
      photos: [{ frameIndex: 0, url: "http://localhost:9000/vday/photos/a.jpg", scale: 2.5, rotate: -180, shape: "heart", fit: "contain" }],
      stickers: [{ stickerId: "bow", src: "/stickers/bow.png", z: 3 }],
      textLayers: [{ content: "hi", color: "#fff", style: "modern" }],
    }).success,
  );
  const bad: unknown[] = [
    { ...base, message: "x".repeat(121) },
    { ...base, textColor: "red" },
    { ...base, textColor: "#fff;background:url(x)" },
    { ...base, shape: "star" },
    { ...base, photoScale: 0 },
    { ...base, photoScale: 21 },
    { ...base, photoX: 5001 },
    { ...base, photoRotate: 3601 },
    { ...base, photoX: Number.POSITIVE_INFINITY },
    { ...base, photoX: Number.NaN },
    { ...base, templateId: "../t1" },
    { ...base, stickers: [{ stickerId: "bow", src: "/stickers/bow.png", z: 1001 }] },
    { ...base, stickers: [{ stickerId: "bow", src: "/stickers/bow.png", z: 1.5 }] },
    { ...base, photos: [{ frameIndex: 0, url: "http://localhost:9000/vday/photos/a.jpg", fit: "fill" }] },
    { ...base, textLayers: [{ content: "x", color: "#fff", style: "comic" }] },
  ];
  for (const input of bad) {
    assert.equal(schema.safeParse(input).success, false, JSON.stringify(input));
  }
});

check("tokens: slug is 22-char base64url, token 43-char base64url", () => {
  const slug = makeSlug();
  assert.match(slug, /^[A-Za-z0-9_-]{22}$/);
  const tok = makeEditToken();
  assert.match(tok, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(makeEditToken(), tok);
});

check("tokens: hash is lowercase hex sha256 (matches MySQL SHA2(x,256))", () => {
  // Known vector: sha256("abc")
  assert.equal(
    hashToken("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  const legacy = "ab".repeat(64);
  assert.equal(hashToken(legacy), crypto.createHash("sha256").update(legacy).digest("hex"));
});

check("tokens: constant-time digest compare", () => {
  const h = hashToken("x");
  assert.ok(hexDigestsEqual(h, h));
  assert.equal(hexDigestsEqual(h, hashToken("y")), false);
  assert.equal(hexDigestsEqual(h, h.slice(0, 62)), false);
  assert.equal(hexDigestsEqual("", ""), false);
});

check("tokens: bearer extraction", () => {
  const t = makeEditToken();
  assert.equal(extractBearerToken(`Bearer ${t}`), t);
  assert.equal(extractBearerToken(`Bearer ${"ab".repeat(64)}`), "ab".repeat(64)); // legacy
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken(t), null);
  assert.equal(extractBearerToken("Basic abcdefabcdefabcdef"), null);
  assert.equal(extractBearerToken("Bearer short"), null);
  assert.equal(extractBearerToken("Bearer a b c d e f g h i j k"), null);
});


// ============================================
// [wp1] themes, backgrounds, stickers, EXIF, link previews
// ============================================

const bgOk = (u: string) => isAllowedPhotoUrl(u, BASE, BUCKET, "backgrounds");
const PHOTO = "http://localhost:9000/vday/photos/1700000000000-abc.jpg";
const BG = "http://localhost:9000/vday/backgrounds/1700000000000-abc.webp";

check("bg url: backgrounds/ accepted only for bg; photos/ only for photos", () => {
  assert.ok(bgOk(BG));
  assert.equal(bgOk(PHOTO), false);
  assert.equal(okUrl(BG), false); // default prefix stays "photos"
  assert.ok(okUrl(PHOTO));
  assert.ok(isAllowedPhotoUrl(PHOTO, BASE, BUCKET, "photos"));
  for (const u of [
    "http://localhost:9000/vday/cards/a.png",
    "http://evil.com/vday/backgrounds/a.jpg",
    "http://localhost:9000/vday/backgrounds/../photos/a.jpg",
    "http://localhost:9000/vday/backgrounds/%2e%2e/a.jpg",
    "http://localhost:9000/vday/backgrounds/a.jpg?x=1",
    "http://localhost:9000/vday/backgrounds/sub/a.jpg",
    "http://localhost:9000/vday/backgrounds/",
  ]) {
    assert.equal(bgOk(u), false, u);
  }
});

check("templateId: allowlist pattern", () => {
  for (const id of ["t1", "t8", "val-love-letter", "xmas-1", "xmas-snowy-night", "ny-2027", "ny-gold", "custom"]) {
    assert.ok(TEMPLATE_ID_RE.test(id), id);
  }
  for (const id of ["t0", "t9", "t10", "T1", "val-", "val-UPPER", "xmas-", "xmas-UPPER", "xmas-a_b", "ny-" + "a".repeat(21), "custom2", "../t1", "", "valentine"]) {
    assert.equal(TEMPLATE_ID_RE.test(id), false, id);
  }
});

check("schema: custom template <-> bgUrl, theme enum, bg bounds", () => {
  const schema = buildCardContentSchema(okUrl, bgOk);
  assert.ok(schema.safeParse({ templateId: "custom", bgUrl: BG, bgX: 10, bgY: -10, bgScale: 1.5 }).success);
  assert.ok(schema.safeParse({ templateId: "xmas-1", themeId: "christmas" }).success);
  assert.ok(schema.safeParse({ templateId: "ny-1", themeId: "newyear" }).success);
  const parsed = schema.safeParse({ templateId: "t1" });
  assert.ok(parsed.success && parsed.data.themeId === undefined); // defaulted by the route
  const bad: unknown[] = [
    { templateId: "custom" }, // custom without bg
    { templateId: "t1", bgUrl: BG }, // bg without custom
    { templateId: "custom", bgUrl: PHOTO }, // photos/ object as bg
    { templateId: "custom", bgUrl: "https://evil.com/x.jpg" },
    { templateId: "custom", bgUrl: BG, bgScale: 0 },
    { templateId: "custom", bgUrl: BG, bgX: 5001 },
    { templateId: "t1", themeId: "halloween" },
    { templateId: "t1", photos: [{ frameIndex: 0, url: BG }] }, // bg object as photo
  ];
  for (const input of bad) {
    assert.equal(schema.safeParse(input).success, false, JSON.stringify(input));
  }
  // Rules survive .extend() (how the create route adds parentSlug).
  const ext = withCardContentRules(buildCardContentObject(okUrl, bgOk).extend({ parentSlug: z.string().optional() }));
  assert.equal(ext.safeParse({ templateId: "custom", parentSlug: "abc" }).success, false);
  // A missing bg validator fails closed.
  assert.equal(buildCardContentSchema(okUrl).safeParse({ templateId: "custom", bgUrl: BG }).success, false);
});

check("stickers: src derived from stickerId for every theme", () => {
  for (const id of STICKER_IDS) assert.equal(stickerSrcFor(id), `/stickers/${id}.png`);
  for (const id of XMAS_STICKER_IDS) assert.equal(stickerSrcFor(`xmas-${id}`), `/stickers/xmas/${id}.svg`);
  for (const id of NY_STICKER_IDS) assert.equal(stickerSrcFor(`ny-${id}`), `/stickers/ny/${id}.svg`);
  assert.equal(stickerSrcFor("xmas-star"), "/stickers/xmas/star.svg");
  assert.equal(stickerSrcFor("ny-star"), "/stickers/ny/star.svg");
  for (const id of ["star", "tree", "xmas-cupid", "ny-tree", "xmas-../x", "evil", ""]) {
    assert.equal(stickerSrcFor(id), null, id);
  }
  assert.ok(isAllowedSticker("xmas-tree", "/stickers/xmas/tree.svg"));
  const schema = buildCardContentSchema(okUrl, bgOk);
  // client src is ignored (may be absent or wrong); unknown ids rejected
  assert.ok(schema.safeParse({ templateId: "t1", stickers: [{ stickerId: "xmas-gift" }] }).success);
  assert.ok(schema.safeParse({ templateId: "t1", stickers: [{ stickerId: "cupid", src: "https://evil.com/x.png" }] }).success);
  assert.equal(schema.safeParse({ templateId: "t1", stickers: [{ stickerId: "nope" }] }).success, false);
});

// ---- EXIF stripping -------------------------------------------------------
function seg(marker: number, payload: Buffer): Buffer {
  const h = Buffer.alloc(4);
  h[0] = 0xff;
  h[1] = marker;
  h.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([h, payload]);
}
/** Big-endian Exif APP1 with Orientation + an extra ASCII tag carrying `secret`. */
function exifApp1(orientation: number | null, secret: string): Buffer {
  const entries: Buffer[] = [];
  const ascii = Buffer.from(secret + "\0", "latin1");
  const nEntries = orientation === null ? 1 : 2;
  const dataOffset = 8 + 2 + nEntries * 12 + 4;
  if (orientation !== null) {
    const e = Buffer.alloc(12);
    e.writeUInt16BE(0x0112, 0); e.writeUInt16BE(3, 2); e.writeUInt32BE(1, 4); e.writeUInt16BE(orientation, 8);
    entries.push(e);
  }
  const a = Buffer.alloc(12);
  a.writeUInt16BE(0x010f, 0); a.writeUInt16BE(2, 2); a.writeUInt32BE(ascii.length, 4); a.writeUInt32BE(dataOffset, 8);
  entries.push(a);
  const head = Buffer.alloc(10);
  head.write("MM", 0, "latin1"); head.writeUInt16BE(42, 2); head.writeUInt32BE(8, 4); head.writeUInt16BE(nEntries, 8);
  const tiff = Buffer.concat([head, ...entries, Buffer.alloc(4), ascii]);
  return seg(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]));
}
const SOI_B = b(0xff, 0xd8);
const APP0 = seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"));
const XMP = seg(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS-XMP</x:xmpmeta>", "latin1"));
const IPTC = seg(0xed, Buffer.from("Photoshop 3.0\0IPTC-SECRET", "latin1"));
const DQT = seg(0xdb, Buffer.alloc(65, 1));
const SCAN = Buffer.concat([seg(0xda, Buffer.alloc(10, 2)), b(0x12, 0xff, 0x00, 0x34, 0xff, 0xd9)]);

check("exif: strips APP1/APP13, keeps orientation, still a jpeg", () => {
  const jpeg = Buffer.concat([SOI_B, APP0, exifApp1(6, "GPS-SECRET"), XMP, IPTC, DQT, SCAN]);
  const out = stripJpegMetadata(jpeg)!;
  assert.ok(out);
  assert.equal(sniffImageType(out)?.mime, "image/jpeg");
  const latin = out.toString("latin1");
  for (const secret of ["GPS-SECRET", "GPS-XMP", "IPTC-SECRET", "Photoshop", "xmpmeta"]) {
    assert.equal(latin.includes(secret), false, secret);
  }
  assert.equal(out.includes(b(0xff, 0xed)), false); // no APP13 marker left
  assert.ok(out.subarray(out.length - SCAN.length).equals(SCAN)); // scan data untouched
  assert.ok(latin.includes("JFIF") && out.includes(DQT));
  // exactly one minimal APP1 with orientation 6
  const app1 = out.indexOf(b(0xff, 0xe1));
  assert.ok(app1 > 0 && out.indexOf(b(0xff, 0xe1), app1 + 2) === -1);
  const tiff = out.subarray(app1 + 4 + 6);
  assert.equal(tiff.toString("latin1", 0, 2), "II");
  assert.equal(tiff.readUInt16LE(10), 0x0112);
  assert.equal(tiff.readUInt16LE(18), 6);
  // idempotent
  assert.ok(stripJpegMetadata(out)!.equals(out));
});

check("exif: no orientation (or 1) -> no APP1 at all; malformed -> null", () => {
  const noOrient = stripJpegMetadata(Buffer.concat([SOI_B, exifApp1(null, "SERIAL-123"), DQT, SCAN]))!;
  assert.equal(noOrient.includes(b(0xff, 0xe1)), false);
  assert.equal(noOrient.toString("latin1").includes("SERIAL-123"), false);
  const orient1 = stripJpegMetadata(Buffer.concat([SOI_B, exifApp1(1, "x"), DQT, SCAN]))!;
  assert.equal(orient1.includes(b(0xff, 0xe1)), false);
  const clean = Buffer.concat([SOI_B, APP0, DQT, SCAN]);
  assert.ok(stripJpegMetadata(clean)!.equals(clean));
  assert.equal(stripJpegMetadata(b(0x89, 0x50, 0x4e, 0x47)), null); // not a jpeg
  assert.equal(stripJpegMetadata(Buffer.concat([SOI_B, APP0, DQT])), null); // no scan
  const overrun = Buffer.concat([SOI_B, b(0xff, 0xe1, 0xff, 0xff, 0x00)]);
  assert.equal(stripJpegMetadata(overrun), null);
  assert.equal(stripJpegMetadata(Buffer.concat([SOI_B, b(0x00, 0x01), SCAN])), null);
});

// ---- link preview HTML ------------------------------------------------------
check("og html: per-theme text, static image, redirect, escaping", () => {
  const html = renderCardPreviewHtml({ slug: "abcDEF_-123", themeId: "christmas", webBase: "https://cards.example.com/" });
  assert.ok(html.includes('<meta property="og:image" content="https://cards.example.com/og/christmas.png">'));
  assert.ok(html.includes("Christmas card"));
  assert.ok(html.includes('content="0; url=https://cards.example.com/r/abcDEF_-123"'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(html.includes('<meta property="og:type" content="website">'));
  assert.ok(html.includes('content="noindex, nofollow"'));
  assert.ok(renderCardPreviewHtml({ slug: "a", themeId: "newyear", webBase: "https://x.test" }).includes("/og/newyear.png"));
  // unknown theme falls back to valentine
  assert.ok(renderCardPreviewHtml({ slug: "a", themeId: "<x>", webBase: "https://x.test" }).includes("/og/valentine.png"));
  // hostile values are escaped (slug is also URL-encoded)
  const evil = renderCardPreviewHtml({ slug: '"><script>alert(1)</script>', themeId: "valentine", webBase: 'https://x.test/"onload="x' });
  assert.equal(evil.includes("<script>alert(1)"), false);
  assert.equal(evil.includes('"onload="'), false);
  assert.ok(evil.includes("&quot;onload=&quot;x"));
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  // only the constant script is present, and the CSP allows only its hash
  assert.equal((html.match(/<script>/g) ?? []).length, 1);
  assert.match(LINK_PREVIEW_CSP, /script-src 'sha256-[A-Za-z0-9+/=]+'/);
  assert.equal(LINK_PREVIEW_CSP.includes("unsafe-inline'; script") || /script-src[^;]*unsafe/.test(LINK_PREVIEW_CSP), false);
  const nf = renderNotFoundHtml("https://cards.example.com");
  assert.ok(nf.includes('url=https://cards.example.com/"') && nf.includes("noindex"));
  assert.equal(nf.includes("og:image"), false);
});

console.log(`\n${passed} checks passed`);
