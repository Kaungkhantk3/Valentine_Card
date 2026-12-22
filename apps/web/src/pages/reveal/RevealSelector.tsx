import { Heart, Users, Sparkles, Lock } from "lucide-react";
import type { RevealType } from "./types";
import type { RevealSkin } from "./skins";

interface RevealSelectorProps {
  onSelect: (type: RevealType) => void;
  /** [wp5] seasonal look; undefined = original valentine selector. */
  skin?: RevealSkin;
  /** [wp5] heading for the skinned selector, e.g. "A Christmas card is waiting 🎄". */
  heading?: string;
}

const SKIN_ORDER: RevealType[] = ["findHeart", "bringTogether", "scratchCard", "breakHeart"];

function SkinnedSelector({ onSelect, skin, heading }: Required<Pick<RevealSelectorProps, "onSelect" | "skin">> & { heading?: string }) {
  const icon: Record<RevealType, string> = {
    findHeart: skin.find.item,
    bringTogether: skin.bring.right,
    scratchCard: skin.scratch.revealImage,
    breakHeart: skin.lock.target,
  };
  return (
    <div className="relative z-10 w-full max-w-4xl px-5 py-10 animate-fadeIn">
      <div className="text-center mb-10">
        <h1 className="text-4xl sm:text-5xl font-bold mb-4 leading-tight" style={{ color: skin.title, fontFamily: skin.font }}>
          {heading ?? "A card is waiting"}
        </h1>
        <p className="text-lg sm:text-xl" style={{ color: skin.muted }}>
          Choose how you&apos;d like to reveal it
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4 sm:gap-6">
        {SKIN_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onSelect(t)}
            data-reveal={t}
            className="group relative rounded-2xl p-5 sm:p-7 text-left sm:text-center flex sm:flex-col items-center gap-4 transition-all duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ background: skin.panel, border: `1px solid ${skin.panelBorder}`, backdropFilter: "blur(8px)", color: skin.text }}
          >
            <span
              className="grid place-items-center w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-full transition-transform duration-300 group-hover:scale-110"
              style={{ background: "rgba(255,255,255,0.1)", boxShadow: `inset 0 0 0 1px ${skin.panelBorder}` }}
            >
              <img src={icon[t]} alt="" className="w-11 h-11 sm:w-14 sm:h-14 object-contain" draggable={false} />
            </span>
            <span className="min-w-0">
              <span className="block text-xl sm:text-2xl font-bold mb-1" style={{ color: skin.title }}>
                {skin.labels[t]}
              </span>
              <span className="block text-sm" style={{ color: skin.muted }}>
                {skin.hints[t]}
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="text-center text-sm mt-8" style={{ color: skin.muted }}>
        Pick your favourite way to unwrap this special moment ✨
      </p>
      <style>{`
        @keyframes fadeIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fadeIn { animation: fadeIn 0.6s ease-out; }
        @media (prefers-reduced-motion: reduce) { .animate-fadeIn { animation: none; } }
      `}</style>
    </div>
  );
}

export default function RevealSelector({ onSelect, skin, heading }: RevealSelectorProps) {
  if (skin) return <SkinnedSelector onSelect={onSelect} skin={skin} heading={heading} />;
  return (
    <div className="relative z-10 w-full max-w-4xl px-6 animate-fadeIn">
      <div className="text-center mb-12">
        <h1 className="text-5xl font-bold text-pink-600 mb-4 font-accent">
          A card is waiting 💌
        </h1>
        <p className="text-slate-600 text-xl">
          Choose how you'd like to reveal it
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Find the Real Heart */}
        <button
          onClick={() => onSelect("findHeart")}
          className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer border-2 border-transparent hover:border-pink-300"
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-gradient-to-br from-pink-400 to-pink-600 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
              <Heart className="w-10 h-10 text-white fill-white" />
            </div>

            <h3 className="text-2xl font-bold text-pink-600 mb-2">
              Find the Real Heart
            </h3>

            <p className="text-slate-600 text-sm mb-4">
              Tap to find the one true heart among many
            </p>

            <div className="flex gap-2 mt-2">
              <Heart className="w-6 h-6 text-pink-300 fill-pink-300 opacity-50" />
              <Heart className="w-6 h-6 text-pink-400 fill-pink-400 opacity-70" />
              <Heart className="w-6 h-6 text-pink-500 fill-pink-500" />
            </div>
          </div>

          <div className="absolute inset-0 bg-gradient-to-br from-pink-50 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
        </button>

        {/* Bring Together */}
        <button
          onClick={() => onSelect("bringTogether")}
          className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer border-2 border-transparent hover:border-purple-300"
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-gradient-to-br from-purple-400 to-purple-600 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
              <Users className="w-10 h-10 text-white" />
            </div>

            <h3 className="text-2xl font-bold text-purple-600 mb-2">
              Bring Together
            </h3>

            <p className="text-slate-600 text-sm mb-4">
              Drag two hearts together to unlock the magic
            </p>

            <div className="flex gap-8 mt-2 items-center">
              <Heart className="w-6 h-6 text-pink-500 fill-pink-500" />
              <span className="text-2xl">→</span>
              <Heart className="w-6 h-6 text-purple-500 fill-purple-500" />
            </div>
          </div>

          <div className="absolute inset-0 bg-gradient-to-br from-purple-50 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
        </button>

        {/* Scratch Card */}
        <button
          onClick={() => onSelect("scratchCard")}
          className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer border-2 border-transparent hover:border-rose-300"
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-gradient-to-br from-rose-400 to-rose-600 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
              <Sparkles className="w-10 h-10 text-white" />
            </div>

            <h3 className="text-2xl font-bold text-rose-600 mb-2">
              Scratch to Reveal
            </h3>

            <p className="text-slate-600 text-sm mb-4">
              Scratch the screen to uncover your card
            </p>

            <div className="flex gap-2 mt-2">
              <span className="text-2xl">💕</span>
              <span className="text-2xl opacity-50">💕</span>
              <span className="text-2xl opacity-30">💕</span>
            </div>
          </div>

          <div className="absolute inset-0 bg-gradient-to-br from-rose-50 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
        </button>

        {/* Break Heart Lock */}
        <button
          onClick={() => onSelect("breakHeart")}
          className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer border-2 border-transparent hover:border-red-300"
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-gradient-to-br from-red-400 to-red-600 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
              <Lock className="w-10 h-10 text-white" />
            </div>

            <h3 className="text-2xl font-bold text-red-600 mb-2">
              Unlock the Heart Lock
            </h3>

            <p className="text-slate-600 text-sm mb-4">
              Drag the key to the heart and reveal
            </p>

            <div className="flex gap-2 mt-2 items-center">
              <Heart className="w-6 h-6 text-red-500 fill-red-500" />
              <Lock className="w-5 h-5 text-red-400" />
              <span className="text-xl">❤️</span>
            </div>
          </div>

          <div className="absolute inset-0 bg-gradient-to-br from-red-50 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
        </button>
      </div>

      <p className="text-center text-slate-400 text-sm mt-8">
        Pick your favorite way to unwrap this special moment ✨
      </p>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .animate-fadeIn {
          animation: fadeIn 0.6s ease-out;
        }
      `}</style>
    </div>
  );
}
