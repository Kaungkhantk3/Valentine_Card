// ============================================
// IMAGE TYPE SNIFFING (magic bytes)
// ============================================
// Never trust the client-supplied filename or MIME type: the stored
// extension and Content-Type are derived from the file signature only.

export type SniffedImage = {
  mime: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  ext: "jpg" | "png" | "webp" | "gif";
};

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function ascii(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0));
}

export function sniffImageType(buf: Buffer): SniffedImage | null {
  // NOTE: callers decide which of these types a route accepts
  // (e.g. /upload-background excludes GIF).
  // JPEG: FF D8 FF
  if (startsWith(buf, [0xff, 0xd8, 0xff])) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWith(buf, PNG_SIG)) {
    return { mime: "image/png", ext: "png" };
  }
  // GIF: "GIF87a" / "GIF89a"
  if (startsWith(buf, ascii("GIF87a")) || startsWith(buf, ascii("GIF89a"))) {
    return { mime: "image/gif", ext: "gif" };
  }
  // WEBP: "RIFF" <4-byte size> "WEBP"
  if (startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8)) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

// ============================================
// [wp1] JPEG METADATA STRIPPING (APP1 Exif/XMP, APP13 IPTC/Photoshop)
// ============================================
// Camera photos often carry GPS position, device serials and timestamps in
// APP1 (Exif / XMP) and APP13 (IPTC). Uploads are publicly readable, so these
// segments are removed by a byte scan of the marker structure (no decoding,
// pixels untouched). The only Exif field kept is Orientation, re-emitted as a
// minimal APP1, so phone photos are not shown sideways after stripping.

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const APP1 = 0xe1;
const APP13 = 0xed;
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

/** Reads the Orientation (tag 0x0112) from an APP1 Exif payload, if valid. */
function readExifOrientation(payload: Buffer): number | null {
  if (!startsWith(payload, EXIF_HEADER)) return null;
  const tiff = payload.subarray(6);
  if (tiff.length < 8) return null;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49; // "II"
  const be = tiff[0] === 0x4d && tiff[1] === 0x4d; // "MM"
  if (!le && !be) return null;
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  if (u16(2) !== 42) return null;
  const ifd0 = u32(4);
  if (ifd0 + 2 > tiff.length) return null;
  const count = u16(ifd0);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) === 0x0112 && u16(entry + 2) === 3 /* SHORT */) {
      const v = u16(entry + 8);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

/** Minimal APP1 segment holding only an Orientation tag (little-endian TIFF). */
function orientationSegment(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write("II", 0, "latin1");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4); // IFD0 offset
  tiff.writeUInt16LE(1, 8); // 1 entry
  tiff.writeUInt16LE(0x0112, 10); // Orientation
  tiff.writeUInt16LE(3, 12); // SHORT
  tiff.writeUInt32LE(1, 14); // count
  tiff.writeUInt16LE(orientation, 18); // value (left-justified in 4 bytes)
  tiff.writeUInt32LE(0, 22); // no next IFD
  const payload = Buffer.concat([Buffer.from(EXIF_HEADER), tiff]);
  const head = Buffer.alloc(4);
  head[0] = 0xff;
  head[1] = APP1;
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/**
 * Returns a copy of a JPEG without APP1 (Exif/XMP) and APP13 (IPTC)
 * segments, keeping only the Exif Orientation. Everything from the first SOS
 * (scan data) onwards is copied verbatim. Returns null if the marker
 * structure before SOS is malformed (callers should reject the upload).
 */
export function stripJpegMetadata(buf: Buffer): Buffer | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== SOI) return null;
  const out: Buffer[] = [buf.subarray(0, 2)];
  let orientation: number | null = null;
  let orientationInsertAt = -1;
  let pos = 2;
  let sawScan = false;

  while (pos < buf.length) {
    if (buf[pos] !== 0xff) return null;
    // Skip fill bytes (0xFF padding before a marker).
    let m = pos + 1;
    while (m < buf.length && buf[m] === 0xff) m++;
    if (m >= buf.length) return null;
    const marker = buf[m]!; // m < buf.length checked above
    const segStart = m - 1;

    if (marker === SOS || marker === EOI) {
      out.push(buf.subarray(segStart)); // scan data + rest, verbatim
      sawScan = marker === SOS;
      pos = buf.length;
      break;
    }
    // Standalone markers (no length): TEM and RST0-7.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(buf.subarray(segStart, m + 1));
      pos = m + 1;
      continue;
    }
    if (marker === 0x00 || marker === SOI) return null;
    if (m + 3 > buf.length) return null;
    const len = buf.readUInt16BE(m + 1);
    if (len < 2) return null;
    const end = m + 1 + len;
    if (end > buf.length) return null;

    if (marker === APP1 || marker === APP13) {
      if (marker === APP1 && orientation === null) {
        orientation = readExifOrientation(buf.subarray(m + 3, end));
        if (orientationInsertAt < 0) orientationInsertAt = out.length;
      }
      // dropped
    } else {
      out.push(buf.subarray(segStart, end));
    }
    pos = end;
  }
  if (!sawScan) return null; // no image data: truncated / not a real JPEG

  if (orientation !== null && orientation !== 1 && orientationInsertAt >= 0) {
    out.splice(orientationInsertAt, 0, orientationSegment(orientation));
  }
  return Buffer.concat(out);
}
