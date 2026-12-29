// [wp3] Client-side photo preparation: decode (EXIF orientation applied),
// downscale to MAX_EDGE on the longest side, re-encode. Re-encoding also drops
// camera metadata (GPS etc.) before upload.

export const MAX_EDGE = 1600;
export const QUALITY = 0.85;

export class PhotoDecodeError extends Error {
  constructor(fileName: string, heic: boolean) {
    super(
      heic
        ? `"${fileName}" is a HEIC photo, which this browser can't open. Please choose a JPG or PNG (on iPhone: Settings › Camera › Formats › Most Compatible).`
        : `Couldn't read "${fileName}". Please choose a JPG, PNG or WebP image.`,
    );
    this.name = "PhotoDecodeError";
  }
}

function isHeic(file: File): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

type Decoded = {
  source: CanvasImageSource;
  w: number;
  h: number;
  close: () => void;
};

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        source: bmp,
        w: bmp.width,
        h: bmp.height,
        close: () => bmp.close(),
      };
    } catch {
      // fall through to <img> (older Safari rejects some options)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return {
      source: img,
      w: img.naturalWidth,
      h: img.naturalHeight,
      close: () => {},
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, type, quality));
}

export type PreparedImage = { file: File; w: number; h: number };

export async function prepareImage(file: File): Promise<PreparedImage> {
  let d: Decoded;
  try {
    d = await decode(file);
  } catch {
    throw new PhotoDecodeError(file.name || "photo", isHeic(file));
  }
  if (!d.w || !d.h) {
    d.close();
    throw new PhotoDecodeError(file.name || "photo", isHeic(file));
  }
  try {
    const k = Math.min(1, MAX_EDGE / Math.max(d.w, d.h));
    const w = Math.max(1, Math.round(d.w * k));
    const h = Math.max(1, Math.round(d.h * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(d.source, 0, 0, w, h);

    // PNG/WebP/GIF may carry transparency -> WebP (keeps alpha); else JPEG.
    const mayHaveAlpha = /png|webp|gif/i.test(file.type);
    let blob = mayHaveAlpha
      ? await toBlob(canvas, "image/webp", QUALITY)
      : await toBlob(canvas, "image/jpeg", QUALITY);
    // Some browsers silently return PNG for unsupported WebP encoding.
    if (!blob || (mayHaveAlpha && blob.type !== "image/webp")) {
      blob = await toBlob(canvas, "image/png", 1);
    }
    if (!blob) throw new Error("encode failed");
    const ext = blob.type === "image/jpeg" ? "jpg" : blob.type.split("/")[1];
    // generic name: the original file name is not sent to the server
    return {
      file: new File([blob], `photo.${ext}`, { type: blob.type }),
      w,
      h,
    };
  } finally {
    d.close();
  }
}
