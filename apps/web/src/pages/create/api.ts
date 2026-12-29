import { API } from "./constants";
import type { TextStyle } from "./types";

/**
 * [e2e] The API's `error` is a string, except for 400 validation errors where
 * it is the flattened zod object; `new Error(obj)` showed "[object Object]".
 */
function apiErrorMessage(json: unknown, fallback: string): string {
  const err = (json as { error?: unknown } | null)?.error;
  return typeof err === "string" && err ? err : fallback;
}

export async function uploadOne(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);

  const upRes = await fetch(`${API}/upload`, { method: "POST", body: form });
  const upJson = await upRes.json();
  // if (!upRes.ok) throw new Error(upJson?.error ?? "Upload failed"); // [e2e] error may be an object
  if (!upRes.ok) throw new Error(apiErrorMessage(upJson, "Upload failed"));

  return upJson.url as string;
}

/**
 * [wp4] Upload a custom background (1080x1920 JPEG baked by the editor).
 * POST /upload-background, multipart field "file"; returns its URL.
 */
export async function uploadBackground(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API}/upload-background`, { method: "POST", body: form });
  let json: { url?: unknown; error?: unknown } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || typeof json?.url !== "string") {
    throw new Error(
      typeof json?.error === "string" ? json.error : "Background upload failed",
    );
  }
  return json.url;
}

// [wp4] createCard takes an options object (themeId, custom background,
// parentSlug); the original positional call still works.
export type CreateCardInput = {
  templateId: string;
  message: string;
  textColor: string;
  textStyle: TextStyle;
  photos: unknown[];
  stickers: unknown[];
  textLayers: unknown[];
  revealType?: string;
  themeId?: string;
  /** only with templateId "custom" (a URL returned by uploadBackground) */
  bgUrl?: string;
  bgX?: number;
  bgY?: number;
  bgScale?: number;
  /** slug of the card this one replies to */
  parentSlug?: string;
};

export async function createCard(
  input: CreateCardInput,
): Promise<{ slug: string; editToken?: string }>;
export async function createCard(
  templateId: string,
  message: string,
  textColor: string,
  textStyle: TextStyle,
  photos: unknown[],
  stickers: unknown[],
  textLayers: unknown[],
  revealType?: string,
): Promise<{ slug: string; editToken?: string }>;
export async function createCard(
  first: string | CreateCardInput,
  message?: string,
  textColor?: string,
  textStyle?: TextStyle,
  photos?: unknown[],
  stickers?: unknown[],
  textLayers?: unknown[],
  revealType?: string,
): Promise<{ slug: string; editToken?: string }> {
  const body: CreateCardInput =
    typeof first === "object"
      ? first
      : {
          templateId: first,
          message: message ?? "",
          textColor: textColor ?? "#FF3B8E",
          textStyle: textStyle ?? "modern",
          photos: photos ?? [],
          stickers: stickers ?? [],
          textLayers: textLayers ?? [],
          revealType,
        };
  const res = await fetch(`${API}/cards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // undefined fields are dropped by JSON.stringify
    body: JSON.stringify(body),
  });

  const data = await res.json();
  // if (!res.ok) throw new Error(data?.error ?? "Create failed"); // [e2e] error may be an object
  if (!res.ok) {
    throw new Error(
      res.status === 400
        ? apiErrorMessage(data, "Some of the card's content was rejected. Please check it and try again.")
        : apiErrorMessage(data, "Create failed"),
    );
  }

  return data;
}

/* [wp4] replaced by the overloads above:
// export async function createCard(
//   templateId: string,
//   message: string,
//   textColor: string,
//   textStyle: TextStyle,
//   photos: any[],
//   stickers: any[],
//   textLayers: any[],
//   revealType?: string,
// ): Promise<{ slug: string; editToken?: string }> {
//   const res = await fetch(`${API}/cards`, {
//     method: "POST",
//     headers: { "Content-Type": "application/json" },
//     body: JSON.stringify({
//       templateId,
//       message,
//       textColor,
//       textStyle,
//       photos,
//       stickers,
//       textLayers,
//       revealType,
//     }),
//   });
//
//   const data = await res.json();
//   if (!res.ok) throw new Error(data?.error ?? "Create failed");
//
//   return data;
// }
*/
