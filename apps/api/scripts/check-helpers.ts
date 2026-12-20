// Unit-style checks for pure security helpers (no DB / MinIO needed).
// Run: npm run check:helpers   (from apps/api)
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { sniffImageType } from "../src/lib/fileType";
import {
  isAllowedPhotoUrl,
  isAllowedSticker,
  buildCardContentSchema,
} from "../src/lib/validation";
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

console.log(`\n${passed} checks passed`);
