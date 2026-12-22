import { useEffect, useMemo, useState } from "react";
// import { useParams, useSearchParams } from "react-router-dom";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
// import { Heart } from "lucide-react"; // [wp5]
import { Loader2 } from "lucide-react";
import { themeForCard } from "../themes";
import { ThemeProvider } from "../themes/ThemeProvider";
// import { templates } from "./create/templates"; // [wp5] resolveCardTemplate
import ExportPage from "./ExportPage";
import ManageLink from "../components/ManageLink";
// import { buildManageUrl, getCardToken } from "../lib/cardToken";
import { buildManageUrl, clearCardToken, getCardToken } from "../lib/cardToken";
import OwnerActions from "../components/OwnerActions";
import { OwnerError, getManagedCard, ownerErrorMessage } from "../lib/ownerApi";
import {
  CardError,
  getCard,
  isAbortError,
  resolveCardTemplate,
  type Card,
  type CardPhoto,
} from "../lib/card";
import CardUnavailable from "../components/CardUnavailable";
import CardViewPage from "./CardViewPage";

// type LoadStatus = "loading" | "notFound" | "ready" | "error";
// [owner] + the owner's token was refused / the card was deleted
type LoadStatus = "loading" | "notFound" | "ready" | "error" | "ownerDenied" | "deleted";
import { downloadCardImage } from "../lib/renderCard";

/* [shared] API/PREVIEW_W/fontClass now come from lib/card.ts
const API = import.meta.env.VITE_API_URL as string;
const PREVIEW_W = 320;
// [cleanup] unused here (text is drawn on canvas)
// const fontClass = {
//   handwritten: "font-handwritten",
//   cursive: "font-cursive",
//   modern: "font-modern",
//   classic: "font-classic",
//   elegant: "font-cursive",
// } as const;

*/

/* [shared] card types now come from lib/card.ts
type Shape = "circle" | "heart" | "triangle" | "square";
type FitMode = "cover" | "contain";

type CardPhoto = {
  id: number;
  frameIndex: number;
  url: string;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  shape: Shape;
  fit?: FitMode;
};

type CardSticker = {
  id: number;
  src: string;
  // cardId: number; // [hardening] no longer returned by the API
  stickerId: string;
  x: number; // in 1080x1920 units (center-based)
  y: number;
  scale: number;
  rotate: number;
  z: number;
};

type CardTextLayer = {
  id: number;
  content: string;
  color: string;
  style: "handwritten" | "cursive" | "modern" | "classic" | "elegant";
  x: number;
  y: number;
  scale: number;
  rotate: number;
  z: number;
};

type Card = {
  // id: number; // [hardening] internal id no longer returned by the API
  slug: string;
  templateId: string;
  photoUrl: string;
  message: string;
  textColor?: string;
  textStyle?: "handwritten" | "cursive" | "modern" | "classic" | "elegant";
  photoX: number;
  photoY: number;
  photoScale: number;
  photoRotate: number;
  shape?: Shape;
  photos?: CardPhoto[];
  stickers?: CardSticker[];
  textLayers?: CardTextLayer[];
  createdAt: string;
};
*/


// [render] canvas helpers moved to lib/renderCard.ts
// function loadImage(src: string): Promise<HTMLImageElement> {
//   return new Promise((resolve, reject) => {
//     const img = new Image();
//     img.crossOrigin = "anonymous";
//     img.onload = () => resolve(img);
//     img.onerror = reject;
//     img.src = src;
//   });
// }
//
// function downloadBlob(blob: Blob, filename: string) {
//   const url = URL.createObjectURL(blob);
//   const a = document.createElement("a");
//   a.href = url;
//   a.download = filename;
//   document.body.appendChild(a);
//   a.click();
//   a.remove();
//   URL.revokeObjectURL(url);
// }
//
// function clipRoundedRect(
//   ctx: CanvasRenderingContext2D,
//   x: number,
//   y: number,
//   w: number,
//   h: number,
//   r: number,
// ) {
//   const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
//   ctx.beginPath();
//   ctx.moveTo(x + rr, y);
//   ctx.arcTo(x + w, y, x + w, y + h, rr);
//   ctx.arcTo(x + w, y + h, x, y + h, rr);
//   ctx.arcTo(x, y + h, x, y, rr);
//   ctx.arcTo(x, y, x + w, y, rr);
//   ctx.closePath();
//   ctx.clip();
// }

export default function CardPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const [card, setCard] = useState<Card | null>(null);
  // const [error, setError] = useState<string>(""); // [view-only] replaced by `loaded`
  // const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  // Result of the latest finished request, tagged with what it was for, so a
  // slug change or retry reads as "loading" without a synchronous setState.
  const [loaded, setLoaded] = useState<{ key: string; status: LoadStatus }>({
    key: "",
    status: "loading",
  });
  const requestKey = `${slug ?? ""}#${reloadKey}`;
  const status: LoadStatus = !slug
    ? "notFound"
    : loaded.key === requestKey
      ? loaded.status
      : "loading";
  const [exporting, setExporting] = useState(false);
  // [owner] the owner deleted the card on this page
  const [deletedHere, setDeletedHere] = useState(false);
  // [owner] back from the editor after saving (/create?edit=…)
  const location = useLocation();
  const navigate = useNavigate();
  const [justSaved] = useState(
    () => !!(location.state as { saved?: boolean } | null)?.saved,
  );
  useEffect(() => {
    // drop the flag so a reload doesn't show the notice again
    if ((location.state as { saved?: boolean } | null)?.saved) {
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location, navigate]);

  // [wp5] theme templates (xmas-*, ny-*) and "custom" backgrounds
  // const tpl = useMemo(() => {
  //   const tid = card?.templateId ?? "t1";
  //   return templates[tid] ?? templates.t1;
  // }, [card?.templateId]);
  const tpl = useMemo(
    () =>
      resolveCardTemplate({
        templateId: card?.templateId ?? "t1",
        themeId: card?.themeId,
        bgUrl: card?.bgUrl,
      }),
    [card?.templateId, card?.themeId, card?.bgUrl],
  );

  function getPhotoForFrame(frameIndex: number) {
    const fromRel = card?.photos?.find((p) => p.frameIndex === frameIndex);
    if (fromRel) return fromRel;

    // legacy fallback = frame 0 only
    if (!card || frameIndex !== 0) return null;

    return {
      id: -1,
      frameIndex: 0,
      url: card.photoUrl,
      x: card.photoX ?? 0,
      y: card.photoY ?? 0,
      scale: card.photoScale ?? 1,
      rotate: card.photoRotate ?? 0,
      shape: (card.shape ?? "heart") as CardPhoto["shape"],
      fit: "cover",
    } satisfies CardPhoto;
  }

  // const templateSrc = tpl.backgroundSrc; // [render] background drawn by lib/renderCard

  // Manage link only for the creator (token stored on this device).
  // const manageUrl = useMemo(() => {
  //   const token = getCardToken(slug);
  //   return slug && token ? buildManageUrl(slug, token) : null;
  // }, [slug]);
  // [owner] the token is also needed for the manage/edit/delete calls
  const token = useMemo(() => getCardToken(slug), [slug]);
  const manageUrl = useMemo(
    () => (slug && token ? buildManageUrl(slug, token) : null),
    [slug, token],
  );
  // [owner] owner page: fresh data from GET /cards/:slug/manage (the public
  // GET may be cached for up to 60s after an edit)
  const wantsOwner = !!token && searchParams.get("view") !== "1";

  // [shared] replaced by getCard() from lib/card.ts (typed errors + abort on unmount)
  // useEffect(() => {
  //   async function run() {
  //     try {
  //       setError("");
  //       setLoading(true);
  //       const res = await fetch(`${API}/cards/${slug}`);
  //       const json = await res.json();
  //       if (!res.ok) throw new Error(json?.error ?? "Not found");
  //       setCard(json);
  //     } catch (e: any) {
  //       setError(e?.message ?? "Unknown error");
  //     } finally {
  //       setLoading(false);
  //     }
  //   }
  //   if (slug) run();
  // }, [slug]);
  // [view-only] replaced: error/loading flags -> derived load status (+ retry)
  // useEffect(() => {
  //   if (!slug) return;
  //   const ac = new AbortController();
  //   setError("");
  //   setLoading(true);
  //   getCard(slug, { signal: ac.signal })
  //     .then((c) => setCard(c))
  //     .catch((e: unknown) => {
  //       if (isAbortError(e)) return;
  //       setError(e instanceof Error ? e.message : "Unknown error");
  //     })
  //     .finally(() => {
  //       if (!ac.signal.aborted) setLoading(false);
  //     });
  //   return () => ac.abort();
  // }, [slug]);
  useEffect(() => {
    if (!slug) return;
    const key = `${slug}#${reloadKey}`;
    const ac = new AbortController();
    // [owner] the owner's copy comes from the manage endpoint
    if (wantsOwner && token) {
      getManagedCard(slug, token, { signal: ac.signal })
        .then((c) => {
          setCard(c);
          setLoaded({ key, status: "ready" });
        })
        .catch((e: unknown) => {
          if (isAbortError(e)) return;
          const kind = e instanceof OwnerError ? e.kind : "server";
          setLoaded({
            key,
            status:
              kind === "unauthorized"
                ? "ownerDenied"
                : kind === "gone" || kind === "notFound"
                  ? "deleted"
                  : "error",
          });
        });
      return () => ac.abort();
    }
    getCard(slug, { signal: ac.signal })
      .then((c) => {
        setCard(c);
        setLoaded({ key, status: "ready" });
      })
      .catch((e: unknown) => {
        if (isAbortError(e)) return;
        setLoaded({
          key,
          status:
            e instanceof CardError &&
            (e.kind === "notFound" || e.kind === "gone")
              ? "notFound"
              : "error",
        });
      });
    return () => ac.abort();
  // }, [slug, reloadKey]);
  }, [slug, reloadKey, wantsOwner, token]);

  // [render] replaced by renderCardToCanvas() in lib/renderCard.ts: the old
  // export multiplied sticker x/y by the preview factor (stickers are stored
  // in 1080 space), skipped text layers, used a non-uniform path transform
  // and alerted for templates without frames (t7/t8).
  // async function drawStickers(
  //   ctx: CanvasRenderingContext2D,
  //   stickers: CardSticker[] | undefined,
  // ) {
  //   if (!stickers || stickers.length === 0) return;
  //
  //   const W = 1080;
  //   const H = 1920;
  //   const cx = W / 2;
  //   const cy = H / 2;
  //
  //   // Matches preview: ~110px sticker on 320px card → ~372px on 1080px
  //   const factor = W / PREVIEW_W;
  //   const BASE = 110 * factor;
  //
  //   const cache = new Map<string, HTMLImageElement>();
  //
  //   async function load(src: string) {
  //     if (cache.has(src)) return cache.get(src)!;
  //     const img = new Image();
  //     img.crossOrigin = "anonymous";
  //     img.src = src;
  //     await new Promise<void>((res, rej) => {
  //       img.onload = () => res();
  //       img.onerror = () => rej(new Error("Sticker load failed: " + src));
  //     });
  //     cache.set(src, img);
  //     return img;
  //   }
  //
  //   const ordered = [...stickers].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  //
  //   for (const s of ordered) {
  //     const img = await load(s.src);
  //
  //     ctx.save();
  //     ctx.translate(cx + s.x * factor, cy + s.y * factor);
  //     ctx.rotate((s.rotate * Math.PI) / 180);
  //     ctx.scale(s.scale, s.scale);
  //     ctx.drawImage(img, -BASE / 2, -BASE / 2, BASE, BASE);
  //     ctx.restore();
  //   }
  // }
  //
  // async function exportStory() {
  //   if (!card) return;
  //   if (!tpl?.frames?.length) {
  //     alert("Template has no frames");
  //     return;
  //   }
  //
  //   setExporting(true);
  //
  //   try {
  //     const W = 1080;
  //     const H = 1920;
  //
  //     const canvas = document.createElement("canvas");
  //     canvas.width = W;
  //     canvas.height = H;
  //
  //     const ctx = canvas.getContext("2d");
  //     if (!ctx) throw new Error("Canvas not supported");
  //
  //     const bg = await loadImage(templateSrc);
  //     ctx.drawImage(bg, 0, 0, W, H);
  //
  //     function getCoverCrop(
  //       img: HTMLImageElement,
  //       destW: number,
  //       destH: number,
  //     ) {
  //       const imgRatio = img.width / img.height;
  //       const destRatio = destW / destH;
  //
  //       let sx = 0,
  //         sy = 0,
  //         sw = img.width,
  //         sh = img.height;
  //
  //       if (imgRatio > destRatio) {
  //         sh = img.height;
  //         sw = sh * destRatio;
  //         sx = (img.width - sw) / 2;
  //       } else {
  //         sw = img.width;
  //         sh = sw / destRatio;
  //         sy = (img.height - sh) / 2;
  //       }
  //       return { sx, sy, sw, sh };
  //     }
  //
  //     function getContainDestRect(
  //       img: HTMLImageElement,
  //       destW: number,
  //       destH: number,
  //     ) {
  //       const imgR = img.width / img.height;
  //       const destR = destW / destH;
  //
  //       let dw = destW,
  //         dh = destH,
  //         dx = 0,
  //         dy = 0;
  //
  //       if (imgR > destR) {
  //         dh = destW / imgR;
  //         dy = (destH - dh) / 2;
  //       } else {
  //         dw = destH * imgR;
  //         dx = (destW - dw) / 2;
  //       }
  //       return { dx, dy, dw, dh };
  //     }
  //
  //     for (let i = 0; i < tpl.frames.length; i++) {
  //       const fr = tpl.frames[i];
  //       const p = getPhotoForFrame(i);
  //       if (!p) continue;
  //
  //       const looksLikeUrl = /^https?:\/\//i.test(p.url);
  //       if (!looksLikeUrl) continue;
  //
  //       const img = await loadImage(p.url);
  //
  //       const factor = W / PREVIEW_W;
  //       const dxPx = (p.x ?? 0) * factor;
  //       const dyPx = (p.y ?? 0) * factor;
  //       const sc = p.scale ?? 1;
  //       const rotRad = ((p.rotate ?? 0) * Math.PI) / 180;
  //
  //       const fit: FitMode = (p.fit ?? "cover") as FitMode;
  //
  //       if (fr.kind === "path") {
  //         const fx = fr.x;
  //         const fy = fr.y;
  //         const fw = fr.w;
  //         const fh = fr.h;
  //
  //         const dxLocal = dxPx * (100 / fw);
  //         const dyLocal = dyPx * (100 / fh);
  //
  //         ctx.save();
  //
  //         ctx.translate(fx, fy);
  //         ctx.scale(fw / 100, fh / 100);
  //
  //         ctx.translate(50, 50);
  //         ctx.translate(dxLocal, dyLocal);
  //         ctx.rotate(rotRad);
  //         ctx.scale(sc, sc);
  //         ctx.translate(-50, -50);
  //
  //         const sid = p.shape as keyof typeof SHAPES;
  //         SHAPES[sid].canvasPath(ctx, 100);
  //         ctx.clip();
  //
  //         if (fit === "contain") {
  //           const { dx, dy, dw, dh } = getContainDestRect(img, 100, 100);
  //           ctx.drawImage(img, 0, 0, img.width, img.height, dx, dy, dw, dh);
  //         } else {
  //           const { sx, sy, sw, sh } = getCoverCrop(img, fw, fh);
  //           ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 100, 100);
  //         }
  //
  //         ctx.restore();
  //       } else {
  //         const fx = fr.x;
  //         const fy = fr.y;
  //         const fw = fr.w;
  //         const fh = fr.h;
  //         const r = fr.r ?? 0;
  //
  //         ctx.save();
  //         clipRoundedRect(ctx, fx, fy, fw, fh, r);
  //
  //         ctx.translate(fx + fw / 2, fy + fh / 2);
  //         ctx.translate(dxPx, dyPx);
  //         ctx.rotate(rotRad);
  //         ctx.scale(sc, sc);
  //         if (fit === "contain") {
  //           const { dx, dy, dw, dh } = getContainDestRect(img, fw, fh);
  //           ctx.drawImage(
  //             img,
  //             0,
  //             0,
  //             img.width,
  //             img.height,
  //             -fw / 2 + dx,
  //             -fh / 2 + dy,
  //             dw,
  //             dh,
  //           );
  //         } else {
  //           const { sx, sy, sw, sh } = getCoverCrop(img, fw, fh);
  //           ctx.drawImage(img, sx, sy, sw, sh, -fw / 2, -fh / 2, fw, fh);
  //         }
  //
  //         ctx.restore();
  //       }
  //     }
  //
  //     await drawStickers(ctx, card.stickers);
  //     // message (same as yours)
  //     const msg = card.message || "";
  //     const scale = W / PREVIEW_W;
  //
  //     const sidePad = 16 * scale;
  //     const bottomPad = 28 * scale;
  //     const fontSize = 16 * scale;
  //     const lineHeight = fontSize * 1.25;
  //
  //     // wait for fonts (important if using custom fonts)
  //     await document.fonts.ready;
  //
  //     // text color
  //     ctx.fillStyle = card.textColor ?? "#ffffff";
  //
  //     // font style
  //     const style = card.textStyle ?? "modern";
  //
  //     const fontFamily =
  //       style === "handwritten"
  //         ? "cursive"
  //         : style === "cursive"
  //           ? "cursive"
  //           : style === "classic"
  //             ? "serif"
  //             : "system-ui";
  //
  //     ctx.font = `700 ${fontSize}px ${fontFamily}`;
  //     ctx.textAlign = "center";
  //
  //     const maxWidth = W - sidePad * 2;
  //
  //     const words = msg.split(" ");
  //     const lines: string[] = [];
  //     let line = "";
  //
  //     for (const w of words) {
  //       const test = line ? `${line} ${w}` : w;
  //       if (ctx.measureText(test).width <= maxWidth) line = test;
  //       else {
  //         if (line) lines.push(line);
  //         line = w;
  //       }
  //     }
  //     if (line) lines.push(line);
  //
  //     const drawLines = lines.slice(0, 3);
  //     let y = H - bottomPad - (drawLines.length - 1) * lineHeight;
  //
  //     for (const l of drawLines) {
  //       ctx.fillText(l, W / 2, y);
  //       y += lineHeight;
  //     }
  //
  //     const blob: Blob = await new Promise((resolve, reject) => {
  //       canvas.toBlob(
  //         (b) => (b ? resolve(b) : reject(new Error("Export failed"))),
  //         "image/png",
  //       );
  //     });
  //
  //     downloadBlob(blob, `valentine-${card.slug}.png`);
  //   } catch (e: any) {
  //     alert(e?.message ?? "Export failed");
  //   } finally {
  //     setExporting(false);
  //   }
  // }

  async function exportStory() {
    if (!card || exporting) return;
    setExporting(true);
    try {
      await downloadCardImage(card, { template: tpl });
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  // [view-only] owner page only for the creator (token on this device) unless
  // ?view=1 asks for the read-only page (ReceiverPage "View Full Card").
  const isOwner = !!manageUrl && searchParams.get("view") !== "1";

  if (status === "loading") {
    return (
      // [wp5] neutral until the card (and so its theme) is known
      // <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100 text-pink-600">
      //   <Heart className="w-12 h-12 fill-pink-500 text-pink-500 animate-pulse" />
      <div
        role="status"
        className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 text-slate-500"
      >
        <Loader2 className="w-10 h-10 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <p className="font-semibold">Loading card...</p>
      </div>
    );
  }

  // [owner] deleted here, or the owner's card is gone / the token refused
  if (deletedHere || status === "deleted" || status === "ownerDenied") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100">
        <OwnerNotice
          kind={deletedHere ? "deletedHere" : status === "deleted" ? "deleted" : "denied"}
          slug={slug ?? ""}
        />
      </div>
    );
  }

  if (status !== "ready" || !card) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100">
        <CardUnavailable
          variant={status === "error" ? "error" : "notFound"}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      </div>
    );
  }

  // [wp5] every card surface follows the card's theme
  const theme = themeForCard(card);

  if (!isOwner) {
    // return <CardViewPage card={card} template={tpl} />;
    return (
      <ThemeProvider theme={theme} target="document">
        <CardViewPage card={card} template={tpl} />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme} target="document">
      {/* {loading && <div>Loading...</div>} */}
      {/* {error && <div style={{ color: "crimson" }}>{error}</div>} */}

      {card && (
        <ExportPage
          card={card}
          template={tpl}
          getPhotoForFrame={getPhotoForFrame}
          onExport={exportStory}
          exporting={exporting}
        >
          {/* {manageUrl && <ManageLink url={manageUrl} />} */}
          {justSaved && (
            <p
              role="status"
              className="mb-3 rounded-2xl bg-white/85 border border-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm"
              data-testid="saved-notice"
            >
              Changes saved. People who already opened the link may need up
              to a minute to see them.
            </p>
          )}
          {slug && token && (
            <div className="mb-3">
              <OwnerActions
                slug={slug}
                token={token}
                theme={theme}
                onDeleted={() => {
                  clearCardToken(slug);
                  setDeletedHere(true);
                }}
                onUnauthorized={() =>
                  setLoaded({ key: requestKey, status: "ownerDenied" })
                }
              />
            </div>
          )}
          {manageUrl && <ManageLink url={manageUrl} />}
        </ExportPage>
      )}
    </ThemeProvider>
  );
}

// [owner] Friendly screens for the owner: card deleted (here or earlier),
// or this device's edit token no longer works for the card.
function OwnerNotice({
  kind,
  slug,
}: {
  kind: "deletedHere" | "deleted" | "denied";
  slug: string;
}) {
  const btn =
    "inline-flex min-h-11 items-center justify-center rounded-full px-6 font-bold transition hover:scale-105 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500";
  const title =
    kind === "deletedHere"
      ? "Your card was deleted"
      : kind === "deleted"
        ? "This card has been deleted"
        : "You can't manage this card here";
  const text =
    kind === "deletedHere"
      ? "The link no longer opens it, and it was removed from this device."
      : kind === "deleted"
        ? "It can't be opened, edited or shared anymore."
        : ownerErrorMessage("unauthorized");
  return (
    <div
      role={kind === "deletedHere" ? "status" : "alert"}
      className="relative z-10 max-w-sm mx-6 rounded-3xl bg-white/80 border border-white shadow-xl p-8 text-center animate-fadeIn"
      data-testid="owner-notice"
    >
      <div className="text-5xl mb-4" aria-hidden="true">
        {kind === "denied" ? "🔒" : kind === "deletedHere" ? "🗑️" : "💌"}
      </div>
      <h1 className="text-2xl font-bold text-pink-600 mb-2">{title}</h1>
      <p className="text-slate-600 mb-6">{text}</p>
      <div className="flex flex-col gap-2">
        {kind === "denied" && (
          <Link
            to={`/c/${encodeURIComponent(slug)}?view=1`}
            className={`${btn} border border-pink-200 bg-white text-pink-600`}
          >
            View the card
          </Link>
        )}
        <Link
          to="/create"
          className={`${btn} bg-gradient-to-r from-pink-500 to-pink-600 text-white shadow-lg`}
        >
          Make a new card 💌
        </Link>
      </div>
    </div>
  );
}
