import { useId } from "react";
import { SHAPES } from "../pages/create/shapes";
import type { Template } from "../pages/create/templates";
import { safeUrl } from "../lib/safeUrl";
import {
  EXPORT_H,
  EXPORT_W,
  PREVIEW_FACTOR,
  customBackground,
  fontClassFor,
  getPhotoForFrame,
  // getTemplate, // [wp5] resolveCardTemplate (theme + custom templates)
  resolveCardTemplate,
  stickerSrc,
  type Card,
  type FitMode,
} from "../lib/card";

type CardRendererProps = {
  card: Card;
  /** Defaults to the card's template. */
  template?: Template;
  /** Classes for the 9:16 card box (it is always 320px wide via its parent). */
  className?: string;
};

function shapeOf(shape: string | undefined) {
  return SHAPES[shape as keyof typeof SHAPES] ?? SHAPES.heart;
}

/**
 * Read-only card stage (320px preview), extracted from ReceiverPage.
 * Same geometry as the editor preview and lib/renderCard (the PNG export).
 */
export default function CardRenderer({
  card,
  template,
  className = "w-full aspect-[9/16] rounded-2xl shadow-2xl overflow-visible bg-white relative",
}: CardRendererProps) {
  // const tpl = template ?? getTemplate(card.templateId); // [wp5]
  const tpl = template ?? resolveCardTemplate(card);
  const customBg = customBackground(card);
  // Unique per instance so two cards on one page don't share clipPath ids.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const previewFactor = PREVIEW_FACTOR;
  const frames = tpl.frames ?? [];
  const freePlacement = frames.length === 0;

  return (
    <div className={className} data-card-stage={card.slug}>
      {/* [wp5] custom uploads use the same placement math as lib/renderCard */}
      {customBg ? (
        <div
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: "inherit" }}
        >
          <img
            src={customBg.src}
            alt=""
            draggable={false}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transformOrigin: "center",
              transform: `translate(${(customBg.x / EXPORT_W) * 100}%, ${(customBg.y / EXPORT_H) * 100}%) scale(${customBg.scale})`,
            }}
          />
        </div>
      ) : (
        <img
          src={tpl.backgroundSrc}
          alt="template"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      )}

      <svg
        viewBox="0 0 1080 1920"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
      >
        <defs>
          {frames.map((fr, i) => {
            const p = getPhotoForFrame(card, i);
            if (!p || fr.kind !== "path") return null;
            return (
              <clipPath key={i} id={`frameClip-${uid}-${i}`}>
                <path
                  d={shapeOf(p.shape).svgPath}
                  transform={`translate(${fr.x}, ${fr.y}) scale(${
                    fr.w / 100
                  }, ${fr.h / 100})`}
                />
              </clipPath>
            );
          })}
        </defs>

        {frames.map((fr, i) => {
          const p = getPhotoForFrame(card, i);
          const href = p ? safeUrl(p.url) : undefined;
          if (!p || !href || fr.kind !== "path") return null;

          const fit: FitMode = p.fit === "contain" ? "contain" : "cover";

          return (
            <image
              key={i}
              href={href}
              x={fr.x}
              y={fr.y}
              width={fr.w}
              height={fr.h}
              preserveAspectRatio={
                fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"
              }
              clipPath={`url(#frameClip-${uid}-${i})`}
              style={{
                transformOrigin: `${fr.x + fr.w / 2}px ${fr.y + fr.h / 2}px`,
                transform: `translate(${p.x * previewFactor}px, ${
                  p.y * previewFactor
                }px) rotate(${p.rotate}deg) scale(${p.scale})`,
              }}
            />
          );
        })}
      </svg>

      {/* SVG defs for free-placement photo shapes */}
      {freePlacement && (
        <svg
          style={{
            position: "absolute",
            width: 0,
            height: 0,
            pointerEvents: "none",
          }}
        >
          <defs>
            {card.photos?.map((p) => (
              <clipPath key={`clip-${p.id}`} id={`freeClip-${uid}-${p.id}`}>
                <path d={shapeOf(p.shape).svgPath} transform="scale(2, 2)" />
              </clipPath>
            ))}
          </defs>
        </svg>
      )}

      {/* Free-placement photos (templates without frames like t7, t8) */}
      {freePlacement &&
        card.photos
          ?.slice()
          .sort((a, b) => (a.frameIndex ?? 0) - (b.frameIndex ?? 0))
          .map((p) => {
            const src = safeUrl(p.url);
            if (!src) return null;
            return (
              <img
                key={p.id}
                src={src}
                alt=""
                draggable={false}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 200,
                  height: 200,
                  transform: `translate(calc(-50% + ${p.x * previewFactor}px), calc(-50% + ${p.y * previewFactor}px)) rotate(${p.rotate}deg) scale(${p.scale})`,
                  transformOrigin: "center",
                  pointerEvents: "none",
                  zIndex: 15,
                  objectFit: "cover",
                  clipPath: `url(#freeClip-${uid}-${p.id})`,
                }}
              />
            );
          })}

      {/* Stickers (x/y in 1080 units -> divide by the preview factor) */}
      {card.stickers
        ?.slice()
        .sort((a, b) => (a.z ?? 0) - (b.z ?? 0))
        .map((s) => {
          // const src = safeUrl(s.src); // [wp5] falls back to the theme sticker
          const src = stickerSrc(s);
          if (!src) return null;
          return (
            <img
              key={s.id}
              src={src}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 110,
                height: 110,
                transform: `translate(calc(-50% + ${s.x / previewFactor}px), calc(-50% + ${s.y / previewFactor}px)) rotate(${s.rotate}deg) scale(${s.scale})`,
                transformOrigin: "center",
                pointerEvents: "none",
                zIndex: 20 + (s.z ?? 0),
              }}
            />
          );
        })}

      {/* Text layers */}
      {card.textLayers
        ?.slice()
        .sort((a, b) => (a.z ?? 0) - (b.z ?? 0))
        .map((t) => (
          <div
            key={t.id}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: `translate(calc(-50% + ${t.x / previewFactor}px), calc(-50% + ${t.y / previewFactor}px)) rotate(${t.rotate}deg) scale(${t.scale})`,
              transformOrigin: "center",
              textAlign: "center",
              color: t.color,
              fontSize: 16,
              fontWeight: 700,
              textShadow: "0 2px 10px rgba(0,0,0,0.6)",
              pointerEvents: "none",
              zIndex: 30 + (t.z ?? 0),
              maxWidth: "280px",
              wordWrap: "break-word",
              overflowWrap: "break-word",
              padding: "0 8px",
            }}
            className={fontClassFor(t.style)}
          >
            {t.content}
          </div>
        ))}

      {/* Fallback message text (only if no text layers) */}
      {!card.textLayers || card.textLayers.length === 0 ? (
        <div
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: 28,
            textAlign: "center",
            color: card.textColor ?? "white",
            fontSize: 16,
            fontWeight: 700,
            textShadow: "0 2px 10px rgba(0,0,0,0.6)",
            pointerEvents: "none",
          }}
          className={fontClassFor(card.textStyle)}
        >
          {card.message}
        </div>
      ) : null}
    </div>
  );
}
