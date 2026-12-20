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
