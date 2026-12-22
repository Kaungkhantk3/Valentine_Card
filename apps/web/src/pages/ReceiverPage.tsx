import { useEffect, useMemo, useRef, useState, Suspense, lazy } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { CSSProperties } from "react";
import { Heart, Sparkles } from "lucide-react";
// import { templates } from "./create/templates"; // [shared] via getTemplate()
import type { RevealType } from "./reveal";
import CardRenderer from "../components/CardRenderer";
import CardUnavailable from "../components/CardUnavailable";
import { surfaceFor } from "../components/themeSurface";
import { replyUrl } from "../lib/replyUrl";
import { themeForCard, type ThemeId } from "../themes";
import { ThemeProvider } from "../themes/ThemeProvider";
import { ParticleLayer } from "../themes/ParticleLayer";
import { usePrefersReducedMotion } from "../themes/usePrefersReducedMotion";
import { revealSkinFor } from "./reveal/skins";
import {
  CardError,
  getCard,
  // getTemplate, // [wp5]
  isAbortError,
  resolveCardTemplate,
  type Card,
} from "../lib/card";

// Lazy load reveal components - only loaded when needed
const RevealSelector = lazy(() => import("./reveal/RevealSelector"));
const FindTheRealHeart = lazy(() => import("./reveal/FindTheRealHeart"));
const BringTogether = lazy(() => import("./reveal/BringTogether"));
const ScratchCard = lazy(() => import("./reveal/ScratchCard"));
const BreakHeart = lazy(() => import("./reveal/BreakHeart"));

// Lazy load heavy animation components - only when needed
const ConfettiExplosion = lazy(() =>
  import("./AnimationComponents").then((m) => ({
    default: m.ConfettiExplosion,
  })),
);

/* [shared] now from lib/card.ts
const API = import.meta.env.VITE_API_URL as string;
const PREVIEW_W = 320;
*/


// [cleanup] unused types (animations moved to AnimationComponents)
// type Particle = {
//   id: number;
//   left: number;
//   size: number;
//   duration: number;
//   delay: number;
//   opacity: number;
// };
//
// type Confetti = {
//   id: number;
//   left: number;
//   delay: number;
//   duration: number;
//   type: "sparkle" | "heart" | "star";
// };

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
  x: number;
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
  revealType?: string | null;
  photos?: CardPhoto[];
  stickers?: CardSticker[];
  textLayers?: CardTextLayer[];
  createdAt: string;
};
*/


/* [shared] fontClass now comes from lib/card.ts
const fontClass = {
  handwritten: "font-handwritten",
  cursive: "font-cursive",
  modern: "font-modern",
  classic: "font-classic",
  elegant: "font-cursive",
} as const;
*/


// [wp5] seasonal bits of the receiver flow (valentine keeps its original look)
const CONFETTI: Record<ThemeId, [string, string, string] | undefined> = {
  valentine: undefined,
  christmas: ["❄️", "🎁", "⭐"],
  newyear: ["🎉", "✨", "🥂"],
};
const CARD_TITLE: Partial<Record<ThemeId, string>> = {
  christmas: "Your Christmas card is here! 🎄",
  newyear: "Your New Year card is here! 🎆",
};
const ENVELOPE: Partial<Record<ThemeId, { body: CSSProperties; flap: CSSProperties; label: string }>> = {
  christmas: {
    body: { background: "linear-gradient(160deg, #c81d32 0%, #8e0e20 100%)", border: "2px solid #e8b84a" },
    flap: {
      background: "linear-gradient(180deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 60%)",
      clipPath: "polygon(0 0, 100% 0, 50% 58%)",
    },
    label: "#fff4d6",
  },
  newyear: {
    body: { background: "linear-gradient(160deg, #2a1f6b 0%, #120c3a 100%)", border: "2px solid #f5c451" },
    flap: {
      background: "linear-gradient(180deg, rgba(245,196,81,0.35) 0%, rgba(245,196,81,0) 60%)",
      clipPath: "polygon(0 0, 100% 0, 50% 58%)",
    },
    label: "#f5c451",
  },
};

type Stage = "selector" | "reveal" | "envelope" | "opening" | "card";
type LoadStatus = "loading" | "notFound" | "ready" | "error";

const REVEAL_TYPES: readonly RevealType[] = [
  "findHeart",
  "bringTogether",
  "scratchCard",
  "breakHeart",
];

function isRevealType(v: unknown): v is RevealType {
  return typeof v === "string" && (REVEAL_TYPES as readonly string[]).includes(v);
}

export default function ReceiverPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const reducedMotion = usePrefersReducedMotion();

  const [stage, setStage] = useState<Stage>("selector");
  const [selectedReveal, setSelectedReveal] = useState<RevealType | null>(null);
  const [card, setCard] = useState<Card | null>(null);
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
  const boomTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Random burst direction, picked once (was Math.random() during every render).
  const [explodeVec] = useState(() => ({
    tx: Math.cos(Math.random() * Math.PI * 2) * 200,
    ty: Math.sin(Math.random() * Math.PI * 2) * 200,
  }));

  // Single fetch (aborted on unmount / slug change). Re-runs on retry.
  useEffect(() => {
    if (!slug) return;
    const key = `${slug}#${reloadKey}`;
    const ac = new AbortController();
    getCard(slug, { signal: ac.signal })
      .then((c) => {
        setCard(c);
        setLoaded({ key, status: "ready" });
        // If the creator set a (known) reveal type, use it; otherwise show selector
        if (isRevealType(c.revealType)) {
          setSelectedReveal(c.revealType);
          setStage("reveal");
        } else {
          setSelectedReveal(null);
          setStage("selector");
        }
      })
      .catch((e: unknown) => {
        if (isAbortError(e)) return;
        console.error("Failed to fetch card:", e);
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
  }, [slug, reloadKey]);

  // const tpl = useMemo(() => getTemplate(card?.templateId), [card?.templateId]); // [wp5]
  const tpl = useMemo(() => (card ? resolveCardTemplate(card) : undefined), [card]);

  // [view-only] now done inside CardRenderer
  // function getPhotoForFrame(frameIndex: number) {
  //   return card ? getPhotoForFrameShared(card, frameIndex) : null;
  // }

  // [receiver] replaced: two fetch effects (mount + "refetch when showing the
  // card") with no abort, no not-found/error state and an unvalidated revealType.
  // const [card, setCard] = useState<Card | null>(null);
  // const [cardLoading, setCardLoading] = useState(false);
  // const [cardFetched, setCardFetched] = useState(false);
  // const boomTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  //
  // // Fetch card data on mount
  // useEffect(() => {
  //   async function fetchCard() {
  //     try {
  //       setCardLoading(true);
  //       const res = await fetch(`${API}/cards/${slug}`);
  //       const json = await res.json();
  //       if (res.ok) {
  //         setCard(json);
  //         setCardFetched(true);
  //
  //         // If creator set a reveal type, use it directly; otherwise show selector
  //         if (json.revealType) {
  //           setSelectedReveal(json.revealType as RevealType);
  //           setStage("reveal");
  //         } else {
  //           setStage("selector");
  //         }
  //       }
  //     } catch (err) {
  //       console.error("Failed to fetch card:", err);
  //     } finally {
  //       setCardLoading(false);
  //     }
  //   }
  //
  //   fetchCard();
  // }, [slug]);
  //
  // // Refetch card data when showing the card (for backwards compatibility)
  // useEffect(() => {
  //   if (stage !== "card" || cardFetched) return;
  //
  //   async function fetchCard() {
  //     try {
  //       setCardLoading(true);
  //       const res = await fetch(`${API}/cards/${slug}`);
  //       const json = await res.json();
  //       if (res.ok) {
  //         setCard(json);
  //       }
  //     } catch (err) {
  //       console.error("Failed to fetch card:", err);
  //     } finally {
  //       setCardLoading(false);
  //     }
  //   }
  //
  //   fetchCard();
  // }, [stage, slug, cardFetched]);
  //
  // const tpl = useMemo(() => {
  //   if (!card) return templates.t1;
  //   const tid = card.templateId ?? "t1";
  //   return templates[tid] ?? templates.t1;
  // }, [card?.templateId]);
  //
  // function getPhotoForFrame(frameIndex: number) {
  //   if (!card) return null;
  //   const fromRel = card.photos?.find((p) => p.frameIndex === frameIndex);
  //   if (fromRel) return fromRel;
  //
  //   // legacy fallback = frame 0 only
  //   if (frameIndex !== 0) return null;
  //
  //   return {
  //     id: -1,
  //     frameIndex: 0,
  //     url: card.photoUrl,
  //     x: card.photoX ?? 0,
  //     y: card.photoY ?? 0,
  //     scale: card.photoScale ?? 1,
  //     rotate: card.photoRotate ?? 0,
  //     shape: (card.shape ?? "heart") as CardPhoto["shape"],
  //     fit: "cover",
  //   } satisfies CardPhoto;
  // }

  function handleRevealSelect(type: RevealType) {
    setSelectedReveal(type);
    setStage("reveal");
  }

  function handleRevealUnlock() {
    // After unlock, go to envelope (idempotent: reveals may call this twice)
    // setStage("envelope");
    setStage((s) => (s === "reveal" ? "envelope" : s));
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (boomTimeout.current) clearTimeout(boomTimeout.current);
    };
  }, []);

  // Reveal stages only run once the card has loaded.
  const activeStage: Stage | null = status === "ready" ? stage : null;

  // [wp5] reduced motion: no flap animation, so no 1.2s wait either
  function handleEnvelopeClick() {
    if (stage === "envelope") {
      setStage("opening");
      if (boomTimeout.current) clearTimeout(boomTimeout.current);
      boomTimeout.current = setTimeout(() => setStage("card"), reducedMotion ? 150 : 1200);
    }
  }

  // [wp5] theme of the loaded card (valentine look until it has loaded)
  const theme = card ? themeForCard(card) : null;
  const surface = theme ? surfaceFor(theme) : null;
  const skin = theme ? revealSkinFor(theme) : undefined;
  const themed = !!skin && !!surface;
  const loadingFallback = (label: string) => (
    <div
      className={`text-center ${themed ? "" : "text-pink-600"}`}
      style={themed ? { color: surface!.text } : undefined}
    >
      {label}
    </div>
  );

  const content = (
    <div
      className={`relative min-h-screen flex items-center justify-center overflow-x-hidden ${
        themed ? "" : "bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100"
      }`}
      style={themed ? surface!.page : undefined}
    >
      {/* [wp5] theme particles behind every stage (none under reduced motion) */}
      {status === "ready" && <ParticleLayer fixed count={activeStage === "card" ? 14 : 20} />}

      {/* Load states (before any reveal stage) */}
      {status === "loading" && (
        <div role="status" className="relative z-10 flex flex-col items-center gap-4 text-pink-600">
          <Heart className="w-12 h-12 fill-pink-500 text-pink-500 animate-pulse motion-reduce:animate-none" />
          <p className="font-semibold">Loading your card...</p>
        </div>
      )}

      {status === "notFound" && <CardUnavailable variant="notFound" />}

      {status === "error" && (
        <CardUnavailable
          variant="error"
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      )}

      {/* Only render confetti when card is shown - lazy load */}
      {activeStage === "card" && !reducedMotion && (
        <Suspense fallback={null}>
          <ConfettiExplosion show={true} emojis={theme ? CONFETTI[theme.id] : undefined} />
        </Suspense>
      )}

      {/* Stage 1: Reveal Selector - Lazy loaded */}
      {activeStage === "selector" && (
        <Suspense fallback={loadingFallback("Loading...")}>
          <div className="flex items-center justify-center">
            <RevealSelector
              onSelect={handleRevealSelect}
              skin={skin}
              heading={theme ? `A ${theme.name} card is waiting ${theme.emoji}` : undefined}
            />
          </div>
        </Suspense>
      )}

      {/* Stage 2: Reveal Mechanism - Lazy loaded */}
      {activeStage === "reveal" && selectedReveal === "findHeart" && (
        <Suspense fallback={loadingFallback("Loading animation...")}>
          <FindTheRealHeart
            onUnlock={handleRevealUnlock}
            config={{ id: "findHeart", count: 9 }}
            skin={skin}
          />
        </Suspense>
      )}

      {activeStage === "reveal" && selectedReveal === "bringTogether" && (
        <Suspense fallback={loadingFallback("Loading animation...")}>
          <BringTogether
            onUnlock={handleRevealUnlock}
            config={{ id: "bringTogether", snapDistance: 80 }}
            skin={skin}
          />
        </Suspense>
      )}

      {activeStage === "reveal" && selectedReveal === "scratchCard" && (
        <Suspense fallback={loadingFallback("Loading animation...")}>
          <ScratchCard onUnlock={handleRevealUnlock} skin={skin} />
        </Suspense>
      )}

      {activeStage === "reveal" && selectedReveal === "breakHeart" && (
        <Suspense fallback={loadingFallback("Loading animation...")}>
          <BreakHeart onUnlock={handleRevealUnlock} skin={skin} />
        </Suspense>
      )}

      {/* Stage 3: Envelope Appears ([wp5] a real, keyboard-accessible button) */}
      {activeStage === "envelope" && (
        <div className="relative z-10 flex flex-col items-center justify-center animate-fadeIn">
          <button
            type="button"
            onClick={handleEnvelopeClick}
            autoFocus
            aria-label="Open your card"
            data-testid="envelope"
            className="relative cursor-pointer group rounded-lg focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4"
            style={themed ? { outlineColor: surface!.heading } : { outlineColor: "#ec4899" }}
          >
            <div
              className="w-80 h-56 rounded-lg shadow-2xl overflow-hidden envelope-float transform transition-transform group-hover:scale-105 motion-reduce:group-hover:scale-100 relative"
              style={themed ? ENVELOPE[theme!.id]?.body : { background: "#fff" }}
            >
              {themed ? (
                <>
                  <div className="absolute inset-0" style={ENVELOPE[theme!.id]?.flap} />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <img
                        src={skin!.lock.target}
                        alt=""
                        className="w-20 h-20 mx-auto mb-3 drop-shadow-xl animate-pulse motion-reduce:animate-none"
                      />
                      <p className="font-bold" style={{ color: ENVELOPE[theme!.id]?.label }}>
                        Tap to open
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="absolute inset-0 bg-gradient-to-b from-pink-100 to-white">
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <Heart className="w-16 h-16 text-pink-500 fill-pink-500 mx-auto mb-4 animate-pulse motion-reduce:animate-none" />
                      <p className="text-pink-600 font-semibold">Click to open</p>
                    </div>
                  </div>
                </div>
              )}
              <div className="absolute -bottom-2 left-0 right-0 h-4 bg-gradient-to-b from-black/10 to-transparent rounded-full" />
            </div>
          </button>

          <p
            className={`mt-8 text-lg font-semibold animate-bounce motion-reduce:animate-none ${themed ? "" : "text-pink-600"}`}
            style={themed ? { color: surface!.heading } : undefined}
            aria-hidden="true"
          >
            ↑ {themed ? "Tap" : "Click"} the envelope ↑
          </p>
        </div>
      )}

      {/* Stage 4: Envelope Opening */}
      {activeStage === "opening" && (
        <div className="relative z-10 flex items-center justify-center" role="status" aria-label="Opening your card">
          <div className="relative w-96 max-w-[90vw] h-64">
            <div
              className="absolute inset-0 rounded-lg shadow-2xl envelope-open"
              style={themed ? ENVELOPE[theme!.id]?.body : { background: "#fff" }}
            />
            <div
              className={`absolute top-0 left-0 right-0 h-32 rounded-t-lg envelope-flap-open origin-top ${
                themed ? "" : "bg-gradient-to-b from-pink-100 to-white"
              }`}
              style={themed ? ENVELOPE[theme!.id]?.flap : undefined}
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles className="w-12 h-12 text-yellow-400 animate-spin motion-reduce:animate-none" />
            </div>
          </div>
        </div>
      )}

      {/* Stage 5: Card Appears */}
      {activeStage === "card" && (
        <div className="relative z-10 text-center px-6 py-8 animate-cardAppear">
          {themed ? (
            <h2
              className="font-theme-display text-4xl mb-6 leading-tight"
              style={{ color: surface!.heading }}
            >
              {CARD_TITLE[theme!.id] ?? "Your card is here!"}
            </h2>
          ) : (
            <h2 className="text-4xl font-bold text-pink-600 mb-6">
              Your Valentine Awaits! 💕
            </h2>
          )}

          <div className="relative mx-auto mb-8" style={{ width: "320px" }}>
            {themed && (
              <div
                aria-hidden="true"
                className="absolute -inset-6 rounded-[40px] blur-2xl"
                style={{ background: surface!.glow }}
              />
            )}
            {/* [view-only] card stage extracted to components/CardRenderer (old markup kept, commented, at the end of this file) */}
            {card && (
              <CardRenderer
                card={card}
                template={tpl}
                className="w-full aspect-[9/16] rounded-2xl shadow-2xl overflow-visible bg-white card-appear relative"
              />
            )}
          </div>

          <div className="mx-auto flex w-full max-w-sm flex-col items-stretch gap-3">
            <button
              type="button"
              // [view-only] always open the read-only page (even for the creator)
              onClick={() =>
                navigate(`/c/${encodeURIComponent(slug ?? "")}?view=1`)
              }
              className={`px-8 py-4 font-bold rounded-full shadow-xl hover:shadow-2xl transition-all hover:scale-105 motion-reduce:hover:scale-100 text-lg ${
                themed ? "" : "bg-gradient-to-r from-pink-500 to-pink-600 text-white"
              }`}
              style={themed ? surface!.primary : undefined}
            >
              {themed ? "Save or share this card ✨" : "View Full Card ✨"}
            </button>

            <Link
              to={replyUrl(slug ?? "")}
              data-testid="reply-link"
              className={`px-8 py-4 font-bold rounded-full shadow-xl hover:shadow-2xl transition-all hover:scale-105 motion-reduce:hover:scale-100 text-lg ${
                themed ? "" : "bg-white text-pink-600 border-2 border-pink-300"
              }`}
              style={themed ? surface!.secondary : undefined}
            >
              Reply with your own card ↩
            </Link>

            <button
              type="button"
              // [wp5] open the editor in the card's theme
              // onClick={() => navigate("/")}
              onClick={() => navigate(`/create?theme=${theme?.id ?? "valentine"}`)}
              data-testid="create-own"
              className={`mt-1 px-6 py-3 font-bold rounded-full transition-all text-base ${
                themed ? "underline-offset-4 hover:underline" : "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-xl hover:shadow-2xl hover:scale-105 motion-reduce:hover:scale-100"
              }`}
              style={themed ? { color: surface!.heading } : undefined}
            >
              {themed
                ? `Make your own ${theme!.name} card ${theme!.emoji}`
                : "Create your own card and send your love 💌"}
            </button>
          </div>
        </div>
      )}

      {/* Styles */}
      <style>{`
        @keyframes fall {
          0% { transform: translateY(-10vh) rotate(0deg); }
          100% { transform: translateY(110vh) rotate(360deg); }
        }

        @keyframes hopBeat {
          0%, 100% { transform: translateY(0) scale(1); }
          30% { transform: translateY(-10px) scale(1.06); }
          55% { transform: translateY(0) scale(0.98); }
          75% { transform: translateY(-6px) scale(1.03); }
        }

        @keyframes float {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-20px) scale(1.05); }
        }

        @keyframes explode {
          0% {
            transform: translate(0, 0) scale(1);
            opacity: 1;
          }
          100% {
            transform: translate(var(--tx), var(--ty)) scale(0);
            opacity: 0;
          }
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes cardAppear {
          0% {
            opacity: 0;
            transform: scale(0.8) rotateY(90deg);
          }
          100% {
            opacity: 1;
            transform: scale(1) rotateY(0deg);
          }
        }

        @keyframes envelopeOpen {
          0% {
            transform: rotateX(0deg);
          }
          100% {
            transform: rotateX(-120deg);
          }
        }

        @keyframes boom {
          0% {
            transform: scale(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: scale(2) rotate(180deg);
            opacity: 0;
          }
        }

        @keyframes boomWave {
          0% {
            transform: scale(1);
            box-shadow: 0 0 0 0 rgba(236, 72, 153, 0.7);
          }
          100% {
            transform: scale(1);
            box-shadow: 0 0 0 100px rgba(236, 72, 153, 0);
          }
        }

        @keyframes heartBurst {
          0% {
            transform: translate(0, 0) scale(1);
            opacity: 1;
          }
          100% {
            transform: translate(var(--tx), var(--ty)) scale(0);
            opacity: 0;
          }
        }

        .animate-fall {
          animation-name: fall;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
        }

        .animate-fadeIn {
          animation: fadeIn 0.6s ease-out;
        }

        .animate-explode {
          /* random per render -> now picked once per mount (explodeVec) */
          --tx: ${explodeVec.tx}px;
          --ty: ${explodeVec.ty}px;
          animation: explode 2s ease-out forwards;
        }

        .animate-heartBurst {
          animation: heartBurst 0.6s ease-out forwards;
        }

        .animate-cardAppear {
          animation: cardAppear 1s cubic-bezier(0.34, 1.56, 0.64, 1);
        }

        .animate-boom {
          animation: boom 0.6s ease-out forwards;
        }

        .boom-effect {
          position: absolute;
          width: 200px;
          height: 200px;
          border-radius: 50%;
          animation: boomWave 0.6s ease-out forwards;
        }

        .envelope-wrap {
          position: relative;
        }

        .envelope-bubble {
          width: 96px;
          height: 96px;
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.9);
          box-shadow: 0 18px 40px rgba(0, 0, 0, 0.12);
          display: flex;
          align-items: center;
          justify-content: center;
          animation: hopBeat 1.4s ease-in-out infinite;
          transform-origin: center;
          outline: 1px solid rgba(255, 105, 180, 0.15);
        }

        .envelope-float {
          animation: float 3s ease-in-out infinite;
        }

        .envelope-flap-open {
          animation: envelopeOpen 1.2s ease-in-out forwards;
        }

        .envelope-open {
          animation: fadeIn 1s ease-out;
        }

        .card-appear {
          animation: cardAppear 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) 0.4s backwards;
        }

        /* [wp5] reduced motion: no floating / flipping / flap animations */
        @media (prefers-reduced-motion: reduce) {
          .animate-fall, .animate-fadeIn, .animate-explode, .animate-heartBurst,
          .animate-cardAppear, .animate-boom, .boom-effect, .envelope-bubble,
          .envelope-float, .envelope-flap-open, .envelope-open, .card-appear {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );

  // [wp5] theme vars on <html> once the card (and its theme) is known
  return theme ? (
    <ThemeProvider theme={theme} target="document">
      {content}
    </ThemeProvider>
  ) : (
    content
  );
}

// [wp5] previous stage markup (envelope div, pink-only card stage, "/" CTA):
  // function handleEnvelopeClick() {
  //   if (stage === "envelope") {
  //     setStage("opening");
  //     // setTimeout(() => setStage("card"), 1200); // [receiver] now cleared on unmount
  //     if (boomTimeout.current) clearTimeout(boomTimeout.current);
  //     boomTimeout.current = setTimeout(() => setStage("card"), 1200);
  //   }
  // }
  //
  // return (
  //   <div className="relative min-h-screen bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100 flex items-center justify-center overflow-x-hidden">
  //     {/* Load states (before any reveal stage) */}
  //     {status === "loading" && (
  //       <div className="relative z-10 flex flex-col items-center gap-4 text-pink-600">
  //         <Heart className="w-12 h-12 fill-pink-500 text-pink-500 animate-pulse" />
  //         <p className="font-semibold">Loading your card...</p>
  //       </div>
  //     )}
  //
  //     {status === "notFound" && <CardUnavailable variant="notFound" />}
  //
  //     {status === "error" && (
  //       <CardUnavailable
  //         variant="error"
  //         onRetry={() => setReloadKey((k) => k + 1)}
  //       />
  //     )}
  //
  //     {/* Only render confetti when card is shown - lazy load */}
  //     {activeStage === "card" && (
  //       <Suspense fallback={null}>
  //         <ConfettiExplosion show={true} />
  //       </Suspense>
  //     )}
  //
  //     {/* Stage 1: Reveal Selector - Lazy loaded */}
  //     {activeStage === "selector" && (
  //       <Suspense
  //         fallback={<div className="text-center text-pink-600">Loading...</div>}
  //       >
  //         <div className="flex items-center justify-center">
  //           <RevealSelector onSelect={handleRevealSelect} />
  //         </div>
  //       </Suspense>
  //     )}
  //
  //     {/* Stage 2: Reveal Mechanism - Lazy loaded */}
  //     {activeStage === "reveal" && selectedReveal === "findHeart" && (
  //       <Suspense
  //         fallback={
  //           <div className="text-center text-pink-600">
  //             Loading animation...
  //           </div>
  //         }
  //       >
  //         <FindTheRealHeart
  //           onUnlock={handleRevealUnlock}
  //           config={{ id: "findHeart", count: 9 }}
  //         />
  //       </Suspense>
  //     )}
  //
  //     {activeStage === "reveal" && selectedReveal === "bringTogether" && (
  //       <Suspense
  //         fallback={
  //           <div className="text-center text-pink-600">
  //             Loading animation...
  //           </div>
  //         }
  //       >
  //         <BringTogether
  //           onUnlock={handleRevealUnlock}
  //           config={{ id: "bringTogether", snapDistance: 80 }}
  //         />
  //       </Suspense>
  //     )}
  //
  //     {activeStage === "reveal" && selectedReveal === "scratchCard" && (
  //       <Suspense
  //         fallback={
  //           <div className="text-center text-pink-600">
  //             Loading animation...
  //           </div>
  //         }
  //       >
  //         <ScratchCard onUnlock={handleRevealUnlock} />
  //       </Suspense>
  //     )}
  //
  //     {activeStage === "reveal" && selectedReveal === "breakHeart" && (
  //       <Suspense
  //         fallback={
  //           <div className="text-center text-pink-600">
  //             Loading animation...
  //           </div>
  //         }
  //       >
  //         <BreakHeart onUnlock={handleRevealUnlock} />
  //       </Suspense>
  //     )}
  //
  //     {/* Stage 3: Envelope Appears */}
  //     {activeStage === "envelope" && (
  //       <div className="relative z-10 flex flex-col items-center justify-center animate-fadeIn">
  //         <div
  //           onClick={handleEnvelopeClick}
  //           className="relative cursor-pointer group"
  //         >
  //           {/* Envelope */}
  //           <div className="w-80 h-56 bg-white rounded-lg shadow-2xl overflow-hidden envelope-float transform transition-transform group-hover:scale-105">
  //             {/* Envelope flap */}
  //             <div className="absolute inset-0 bg-gradient-to-b from-pink-100 to-white">
  //               <div className="absolute inset-0 flex items-center justify-center">
  //                 <div className="text-center">
  //                   <Heart className="w-16 h-16 text-pink-500 fill-pink-500 mx-auto mb-4 animate-pulse" />
  //                   <p className="text-pink-600 font-semibold">Click to open</p>
  //                 </div>
  //               </div>
  //             </div>
  //
  //             {/* Envelope shadow effect */}
  //             <div className="absolute -bottom-2 left-0 right-0 h-4 bg-gradient-to-b from-black/10 to-transparent rounded-full" />
  //           </div>
  //         </div>
  //
  //         <p className="mt-8 text-pink-600 text-lg font-semibold animate-bounce">
  //           ↑ Click the envelope ↑
  //         </p>
  //       </div>
  //     )}
  //
  //     {/* Stage 4: Envelope Opening */}
  //     {activeStage === "opening" && (
  //       <div className="relative z-10 flex items-center justify-center">
  //         <div className="relative w-96 h-64">
  //           {/* Envelope background */}
  //           <div className="absolute inset-0 bg-white rounded-lg shadow-2xl envelope-open" />
  //
  //           {/* Flap animation */}
  //           <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-pink-100 to-white rounded-t-lg envelope-flap-open origin-top" />
  //
  //           {/* Particle effects during opening */}
  //           <div className="absolute inset-0 flex items-center justify-center">
  //             <Sparkles className="w-12 h-12 text-yellow-400 animate-spin" />
  //           </div>
  //         </div>
  //       </div>
  //     )}
  //
  //     {/* Stage 5: Card Appears */}
  //     {activeStage === "card" && (
  //       <div className="relative z-10 text-center px-6 animate-cardAppear">
  //         <h2 className="text-4xl font-bold text-pink-600 mb-6">
  //           Your Valentine Awaits! 💕
  //         </h2>
  //
  //         <div className="mx-auto mb-8" style={{ width: "320px" }}>
  //           {/* [view-only] card stage extracted to components/CardRenderer (old markup kept, commented, at the end of this file) */}
  //           {card && (
  //             <CardRenderer
  //               card={card}
  //               template={tpl}
  //               className="w-full aspect-[9/16] rounded-2xl shadow-2xl overflow-visible bg-white card-appear relative"
  //             />
  //           )}
  //         </div>
  //
  //         <button
  //           // [view-only] always open the read-only page (even for the creator)
  //           // onClick={() => navigate(`/c/${slug}`)}
  //           onClick={() =>
  //             navigate(`/c/${encodeURIComponent(slug ?? "")}?view=1`)
  //           }
  //           className="px-8 py-4 bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold rounded-full shadow-xl hover:shadow-2xl transition-all hover:scale-105 text-lg"
  //         >
  //           View Full Card ✨
  //         </button>
  //
  //         <button
  //           onClick={() => navigate("/")}
  //           className="mt-4 px-8 py-4 bg-gradient-to-r from-purple-500 to-pink-500 text-white font-bold rounded-full shadow-xl hover:shadow-2xl transition-all hover:scale-105 text-lg"
  //         >
  //           Create your own card and send your love 💌
  //         </button>
  //       </div>
  //     )}

// [view-only] previous inline card stage, replaced by <CardRenderer /> above:
//             <div className="w-full aspect-[9/16] rounded-2xl shadow-2xl overflow-visible bg-white card-appear relative">
//               {status === "loading" ? (
//                 <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-300 via-pink-200 to-purple-300">
//                   <div className="text-white">Loading your card...</div>
//                 </div>
//               ) : card ? (
//                 <>
//                   <img
//                     src={tpl.backgroundSrc}
//                     alt="template"
//                     style={{
//                       position: "absolute",
//                       inset: 0,
//                       width: "100%",
//                       height: "100%",
//                       objectFit: "cover",
//                     }}
//                   />
//
//                   <svg
//                     viewBox="0 0 1080 1920"
//                     style={{
//                       position: "absolute",
//                       inset: 0,
//                       width: "100%",
//                       height: "100%",
//                     }}
//                   >
//                     <defs>
//                       {(tpl.frames ?? []).map((fr, i) => {
//                         const p = getPhotoForFrame(i);
//                         if (!p || fr.kind !== "path") return null;
//                         return (
//                           <clipPath key={i} id={`frameClip-${i}`}>
//                             <path
//                               d={SHAPES[p.shape].svgPath}
//                               transform={`translate(${fr.x}, ${fr.y}) scale(${
//                                 fr.w / 100
//                               }, ${fr.h / 100})`}
//                             />
//                           </clipPath>
//                         );
//                       })}
//                     </defs>
//
//                     {(tpl.frames ?? []).map((fr, i) => {
//                       const p = getPhotoForFrame(i);
//                       if (!p || fr.kind !== "path") return null;
//
//                       const fit: FitMode = (p.fit ?? "cover") as FitMode;
//                       const previewFactor = 1080 / PREVIEW_W;
//
//                       return (
//                         <image
//                           key={i}
//                           href={safeUrl(p.url)}
//                           x={fr.x}
//                           y={fr.y}
//                           width={fr.w}
//                           height={fr.h}
//                           preserveAspectRatio={
//                             fit === "contain"
//                               ? "xMidYMid meet"
//                               : "xMidYMid slice"
//                           }
//                           clipPath={`url(#frameClip-${i})`}
//                           style={{
//                             transformOrigin: `${fr.x + fr.w / 2}px ${
//                               fr.y + fr.h / 2
//                             }px`,
//                             transform: `translate(${p.x * previewFactor}px, ${
//                               p.y * previewFactor
//                             }px) rotate(${p.rotate}deg) scale(${p.scale})`,
//                           }}
//                         />
//                       );
//                     })}
//                   </svg>
//
//                   {/* SVG defs for free-placement photo shapes */}
//                   {(!tpl.frames || tpl.frames.length === 0) && (
//                     <svg
//                       style={{
//                         position: "absolute",
//                         width: 0,
//                         height: 0,
//                         pointerEvents: "none",
//                       }}
//                     >
//                       <defs>
//                         {card.photos?.map((p) => {
//                           const shape = SHAPES[p.shape];
//                           return (
//                             <clipPath
//                               key={`clip-${p.id}`}
//                               id={`freePlacementClip-${p.id}`}
//                             >
//                               <path d={shape.svgPath} transform="scale(2, 2)" />
//                             </clipPath>
//                           );
//                         })}
//                       </defs>
//                     </svg>
//                   )}
//
//                   {/* Free-placement photos (for templates without frames like t7, t8) */}
//                   {(!tpl.frames || tpl.frames.length === 0) &&
//                     card.photos
//                       ?.slice()
//                       .sort((a, b) => (a.frameIndex ?? 0) - (b.frameIndex ?? 0))
//                       .map((p) => {
//                         const previewFactor = 1080 / PREVIEW_W;
//                         return (
//                           <img
//                             key={p.id}
//                             src={safeUrl(p.url)}
//                             alt=""
//                             draggable={false}
//                             style={{
//                               position: "absolute",
//                               left: "50%",
//                               top: "50%",
//                               width: 200,
//                               height: 200,
//                               transform: `translate(calc(-50% + ${p.x * previewFactor}px), calc(-50% + ${p.y * previewFactor}px)) rotate(${p.rotate}deg) scale(${p.scale})`,
//                               transformOrigin: "center",
//                               pointerEvents: "none",
//                               zIndex: 15,
//                               objectFit: "cover",
//                               clipPath: `url(#freePlacementClip-${p.id})`,
//                             }}
//                           />
//                         );
//                       })}
//
//                   {/* Stickers */}
//                   {card.stickers
//                     ?.slice()
//                     .sort((a, b) => (a.z ?? 0) - (b.z ?? 0))
//                     .map((s) => {
//                       const previewFactor = 1080 / PREVIEW_W;
//                       return (
//                         <img
//                           key={s.id}
//                           src={safeUrl(s.src)}
//                           alt=""
//                           draggable={false}
//                           style={{
//                             position: "absolute",
//                             left: "50%",
//                             top: "50%",
//                             width: 110,
//                             height: 110,
//                             transform: `translate(calc(-50% + ${s.x / previewFactor}px), calc(-50% + ${s.y / previewFactor}px)) rotate(${s.rotate}deg) scale(${s.scale})`,
//                             transformOrigin: "center",
//                             pointerEvents: "none",
//                             zIndex: 20 + (s.z ?? 0),
//                           }}
//                         />
//                       );
//                     })}
//
//                   {/* Text layers */}
//                   {card.textLayers
//                     ?.slice()
//                     .sort((a, b) => (a.z ?? 0) - (b.z ?? 0))
//                     .map((t) => {
//                       const previewFactor = 1080 / PREVIEW_W;
//                       return (
//                         <div
//                           key={t.id}
//                           style={{
//                             position: "absolute",
//                             left: "50%",
//                             top: "50%",
//                             transform: `translate(calc(-50% + ${t.x / previewFactor}px), calc(-50% + ${t.y / previewFactor}px)) rotate(${t.rotate}deg) scale(${t.scale})`,
//                             transformOrigin: "center",
//                             textAlign: "center",
//                             color: t.color,
//                             fontSize: 16,
//                             fontWeight: 700,
//                             textShadow: "0 2px 10px rgba(0,0,0,0.6)",
//                             pointerEvents: "none",
//                             zIndex: 30 + (t.z ?? 0),
//                             maxWidth: "280px",
//                             wordWrap: "break-word",
//                             overflowWrap: "break-word",
//                             padding: "0 8px",
//                           }}
//                           className={
//                             fontClass[t.style as keyof typeof fontClass]
//                           }
//                         >
//                           {t.content}
//                         </div>
//                       );
//                     })}
//
//                   {/* Fallback message text (only if no text layers) */}
//                   {!card.textLayers || card.textLayers.length === 0 ? (
//                     <div
//                       style={{
//                         position: "absolute",
//                         left: 16,
//                         right: 16,
//                         bottom: 28,
//                         textAlign: "center",
//                         color: card.textColor ?? "white",
//                         fontSize: 16,
//                         fontWeight: 700,
//                         textShadow: "0 2px 10px rgba(0,0,0,0.6)",
//                         pointerEvents: "none",
//                       }}
//                       className={
//                         fontClass[
//                           (card.textStyle ?? "modern") as keyof typeof fontClass
//                         ]
//                       }
//                     >
//                       {card.message}
//                     </div>
//                   ) : null}
//                 </>
//               ) : (
//                 <div className="w-full h-full bg-gradient-to-br from-blue-300 via-pink-200 to-purple-300 flex items-center justify-center">
//                   <div className="text-center text-white">
//                     <p className="font-bold text-lg">Card not found</p>
//                   </div>
//                 </div>
//               )}
//             </div>

// [view-only] previous inline not-found / error screens, now <CardUnavailable />:
//       {status === "notFound" && (
//         <div className="relative z-10 max-w-sm mx-6 rounded-3xl bg-white/80 border border-white shadow-xl p-8 text-center animate-fadeIn">
//           <div className="text-5xl mb-4">💌</div>
//           <h2 className="text-2xl font-bold text-pink-600 mb-2">
//             This card isn&apos;t available
//           </h2>
//           <p className="text-slate-600 mb-6">
//             The link may be wrong, or the card has expired or been removed by
//             its creator.
//           </p>
//           <button
//             onClick={() => navigate("/")}
//             className="px-6 py-3 bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold rounded-full shadow-lg hover:shadow-xl transition-all hover:scale-105"
//           >
//             Create your own card 💌
//           </button>
//         </div>
//       )}
//
//       {status === "error" && (
//         <div className="relative z-10 max-w-sm mx-6 rounded-3xl bg-white/80 border border-white shadow-xl p-8 text-center animate-fadeIn">
//           <div className="text-5xl mb-4">📡</div>
//           <h2 className="text-2xl font-bold text-pink-600 mb-2">
//             Couldn&apos;t load the card
//           </h2>
//           <p className="text-slate-600 mb-6">
//             Please check your connection and try again.
//           </p>
//           <button
//             onClick={() => setReloadKey((k) => k + 1)}
//             className="px-6 py-3 bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold rounded-full shadow-lg hover:shadow-xl transition-all hover:scale-105"
//           >
//             Try again
//           </button>
//         </div>
//       )}
