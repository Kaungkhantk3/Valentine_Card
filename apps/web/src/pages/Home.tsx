// [wp5] Landing page = theme picker. The hero features the seasonal theme
// (lib/seasonalTheme; `?theme=` overrides), three occasion cards link to
// /create?theme=<id>, and the feature grid from the old page is reused.
// The previous (valentine-only) page is kept commented at the end.
import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Download,
  Gift,
  Heart,
  Image as ImageIcon,
  MessageSquareHeart,
  Send,
  Zap,
} from "lucide-react";
import { THEME_LIST, findTemplate, type Theme } from "../themes";
import { ThemeProvider } from "../themes/ThemeProvider";
import { ParticleLayer } from "../themes/ParticleLayer";
import { surfaceFor } from "../components/themeSurface";
import { landingThemeId, seasonalThemeId } from "../lib/seasonalTheme";

function previewSrc(theme: Theme, index = 0): string {
  const tpl = theme.templates[index] ?? findTemplate(theme.defaultTemplateId);
  return tpl?.backgroundSrc ?? "/templates/t1.png";
}

const Home: React.FC = () => {
  const [params] = useSearchParams();
  const activeId = landingThemeId(params);
  const inSeason = seasonalThemeId();
  const theme = THEME_LIST.find((t) => t.id === activeId) ?? THEME_LIST[0];
  const surface = surfaceFor(theme);
  const createHref = (t: Theme) => `/create?theme=${t.id}`;

  return (
    <ThemeProvider theme={theme} target="document">
      <div
        className="relative min-h-screen flex flex-col overflow-x-hidden"
        style={surface.page}
        data-home-theme={theme.id}
      >
        <ParticleLayer fixed count={22} />

        {/* Top bar: brand + occasion switcher */}
        <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 pt-5">
          <span className="font-theme-display text-xl" style={{ color: surface.heading }}>
            Card Studio
          </span>
          <nav aria-label="Occasion" className="flex gap-1 rounded-full p-1" style={surface.panel}>
            {THEME_LIST.map((t) => {
              const active = t.id === theme.id;
              return (
                <Link
                  key={t.id}
                  to={`/?theme=${t.id}`}
                  replace
                  aria-current={active ? "page" : undefined}
                  aria-label={t.name}
                  className="rounded-full px-3 py-1.5 text-sm font-bold transition"
                  style={active ? surface.primary : { color: surface.text }}
                >
                  <span aria-hidden="true">{t.emoji}</span>
                  <span className="hidden sm:inline"> {t.id === "valentine" ? "Valentine" : t.name}</span>
                </Link>
              );
            })}
          </nav>
        </header>

        {/* Hero */}
        <main className="relative z-10 mx-auto grid w-full max-w-5xl items-center gap-10 px-6 pt-10 pb-12 md:grid-cols-[1.1fr_1fr] md:pt-16">
          <div className="text-center md:text-left">
            <p
              className="mb-3 text-xs font-bold uppercase tracking-[0.25em]"
              style={{ color: surface.muted }}
            >
              {theme.emoji} {theme.id === inSeason ? "In season now" : `${theme.name} cards`}
            </p>
            <h1
              className="font-theme-display text-5xl leading-[1.1] sm:text-6xl"
              style={{ color: surface.heading }}
            >
              {theme.copy.homeTitle}
            </h1>
            <p className="mx-auto mt-5 max-w-md text-lg font-medium md:mx-0" style={{ color: surface.muted }}>
              {theme.copy.homeSubtitle}
            </p>

            <div className="mt-8 flex flex-col items-center gap-4 md:items-start">
              <Link
                to={createHref(theme)}
                data-testid="hero-cta"
                className="group inline-flex w-full max-w-sm items-center justify-center rounded-full px-8 py-4 text-lg font-bold transition active:scale-95 hover:brightness-110"
                style={surface.primary}
              >
                {theme.copy.cta}
                <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
              </Link>
              <div
                className="flex items-center gap-6 py-1 text-[10px] font-semibold uppercase tracking-widest"
                style={{ color: surface.muted }}
              >
                <span className="flex items-center gap-1">
                  <Zap className="h-3 w-3 text-yellow-400" aria-hidden="true" /> Instant
                </span>
                <span className="flex items-center gap-1">
                  <Heart className="h-3 w-3 text-pink-400" aria-hidden="true" /> Free
                </span>
                <span className="flex items-center gap-1">
                  <Send className="h-3 w-3 text-sky-400" aria-hidden="true" /> No Login
                </span>
              </div>
            </div>
          </div>

          {/* Fanned template previews */}
          <div className="relative mx-auto h-[360px] w-[260px] sm:h-[420px] sm:w-[300px]" aria-hidden="true">
            <div className="absolute -inset-8 rounded-full blur-3xl" style={{ background: surface.glow }} />
            <img
              src={previewSrc(theme, 1)}
              alt=""
              className="absolute left-0 top-6 aspect-[9/16] w-[62%] -rotate-[9deg] rounded-2xl object-cover shadow-2xl"
              style={{ border: "4px solid rgba(255,255,255,0.85)" }}
            />
            <img
              src={previewSrc(theme, 2)}
              alt=""
              className="absolute right-0 top-6 aspect-[9/16] w-[62%] rotate-[9deg] rounded-2xl object-cover shadow-2xl"
              style={{ border: "4px solid rgba(255,255,255,0.85)" }}
            />
            <img
              src={previewSrc(theme, 0)}
              alt=""
              className="absolute left-1/2 top-0 aspect-[9/16] w-[66%] -translate-x-1/2 rounded-2xl object-cover shadow-2xl"
              style={{ border: "4px solid #fff" }}
            />
          </div>
        </main>

        {/* Occasion picker */}
        <section aria-labelledby="occasions" className="relative z-10 mx-auto w-full max-w-5xl px-5 pb-12">
          <h2
            id="occasions"
            className="mb-5 text-center text-2xl font-extrabold"
            style={{ color: surface.heading }}
          >
            Pick your occasion
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {THEME_LIST.map((t) => {
              const s = surfaceFor(t);
              return (
                <li key={t.id}>
                  <Link
                    to={createHref(t)}
                    data-testid={`theme-card-${t.id}`}
                    className="group flex h-full items-center gap-4 overflow-hidden rounded-3xl p-3 shadow-xl transition hover:-translate-y-1 motion-reduce:hover:translate-y-0 sm:flex-col sm:items-stretch sm:p-4 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2"
                    style={{
                      ...s.page,
                      outlineColor: s.heading,
                      boxShadow: t.id === theme.id ? `0 0 0 3px ${s.heading}, 0 20px 40px rgba(0,0,0,.25)` : undefined,
                    }}
                  >
                    <div className="relative w-24 shrink-0 sm:w-full">
                      <img
                        src={previewSrc(t, 0)}
                        alt=""
                        loading="lazy"
                        className="aspect-[9/16] w-full rounded-2xl object-cover shadow-lg sm:aspect-[4/5] sm:object-top"
                      />
                      {t.id === inSeason && (
                        <span
                          className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                          style={s.primary}
                        >
                          In season
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 sm:text-center">
                      <p className="font-theme-display text-2xl" style={{ color: s.heading, fontFamily: t.fonts.display }}>
                        {t.emoji} {t.name}
                      </p>
                      <p className="mt-1 text-sm" style={{ color: s.muted }}>
                        {t.templates.length} templates · {t.stickers.length} stickers
                      </p>
                      <span
                        className="mt-3 inline-flex items-center gap-1 rounded-full px-4 py-2 text-sm font-bold"
                        style={s.primary}
                      >
                        {t.copy.cta}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Feature grid (from the previous page, plus share + reveal) */}
        <section className="relative z-10 mx-auto w-full max-w-5xl px-5 pb-12">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { Icon: ImageIcon, title: "Photo Layouts", text: "Smart templates that fit your memories perfectly." },
              { Icon: Gift, title: "Secret Reveal", text: "They unwrap it with a little game before the card appears." },
              { Icon: Download, title: "Download & Share", text: "Save a full-size image or share it straight to your apps." },
              { Icon: MessageSquareHeart, title: "Reply with a Card", text: "They can answer with a card of their own." },
            ].map(({ Icon, title, text }) => (
              <div
                key={title}
                className="flex flex-col items-center space-y-3 rounded-3xl p-5 text-center shadow-sm"
                style={surface.panel}
              >
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{ background: surface.dark ? "rgba(255,255,255,0.1)" : "#fce7f3" }}
                >
                  <Icon className="h-6 w-6" style={{ color: surface.heading }} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-xs font-bold" style={{ color: surface.text }}>
                    {title}
                  </h3>
                  <p className="mt-1 text-[11px]" style={{ color: surface.muted }}>
                    {text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer className="relative z-10 p-8 text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: surface.muted }}>
            Made with &hearts; for every celebration
          </p>
        </footer>
      </div>
    </ThemeProvider>
  );
};

export default Home;

// [wp5] previous landing page (valentine only):
// import React, { useMemo } from "react";
// import { useNavigate } from "react-router-dom";
// import {
//   Heart,
//   Sparkles,
//   Send,
//   ArrowRight,
//   Zap,
//   Image as ImageIcon,
//   MessageSquareHeart,
// } from "lucide-react";
//
// const FallingDecorations: React.FC = () => {
//   const particles = useMemo(() => {
//     return Array.from({ length: 20 }).map((_, i) => ({
//       id: i,
//       left: Math.random() * 100,
//       size: 10 + Math.random() * 25,
//       duration: 8 + Math.random() * 12,
//       delay: Math.random() * 10,
//       type: Math.random() > 0.5 ? "heart" : "sparkle",
//       opacity: 0.1 + Math.random() * 0.3,
//     }));
//   }, []);
//
//   return (
//     <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
//       {particles.map((p) => (
//         <div
//           key={p.id}
//           className="absolute animate-fall"
//           style={{
//             left: `${p.left}%`,
//             width: `${p.size}px`,
//             height: `${p.size}px`,
//             animationDuration: `${p.duration}s`,
//             animationDelay: `-${p.delay}s`,
//             opacity: p.opacity,
//           }}
//         >
//           {p.type === "heart" ? (
//             <Heart className="w-full h-full text-pink-300 fill-pink-300" />
//           ) : (
//             <Sparkles className="w-full h-full text-pink-200" />
//           )}
//         </div>
//       ))}
//     </div>
//   );
// };
//
// const Home: React.FC = () => {
//   const navigate = useNavigate();
//   // [cleanup] `scrolled` was never read; the listener only caused re-renders on scroll.
//   // const [scrolled, setScrolled] = useState(false);
//   //
//   // useEffect(() => {
//   //   const handleScroll = () => setScrolled(window.scrollY > 20);
//   //   window.addEventListener("scroll", handleScroll);
//   //   return () => window.removeEventListener("scroll", handleScroll);
//   // }, []);
//
//   return (
//     <div className="relative min-h-screen flex flex-col bg-[#FFF9FB] text-slate-800 overflow-x-hidden">
//       <FallingDecorations />
//
//       {/* Hero Section */}
//       <main className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 text-center pt-20">
//         <div className="relative mb-8">
//           <div className="absolute inset-0 bg-pink-200 blur-3xl rounded-full opacity-30 animate-pulse"></div>
//           <div className="relative glass p-6 rounded-[2.5rem] bg-white/40 border border-white/60 shadow-2xl">
//             <Heart className="w-20 h-20 text-pink-500 fill-pink-500 drop-shadow-lg" />
//             <div className="absolute -top-2 -right-2 bg-yellow-400 p-2 rounded-full shadow-lg animate-bounce">
//               <Sparkles className="w-5 h-5 text-white" />
//             </div>
//           </div>
//         </div>
//
//         <div className="max-w-md mx-auto space-y-6">
//           <h1 className="text-5xl font-accent bg-gradient-to-br from-pink-600 to-rose-400 bg-clip-text text-transparent leading-tight">
//             Valentine Card <br /> Studio
//           </h1>
//           <p className="text-lg text-slate-500 font-medium px-4">
//             Create stunning, personalized love letters & cards in seconds.
//             Simple. Elegant. Eternal.
//           </p>
//         </div>
//
//         <div className="w-full max-w-sm mt-12 space-y-4">
//           <button
//             onClick={() => navigate("/create")}
//             className="group relative w-full overflow-hidden rounded-full p-0.5 focus:outline-none focus:ring-2 focus:ring-pink-400 focus:ring-offset-2"
//           >
//             <span className="absolute inset-[-1000%] animate-[spin_2s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,#FF4B91_0%,#FFD1D1_50%,#FF4B91_100%)]" />
//             <span className="inline-flex h-full w-full cursor-pointer items-center justify-center rounded-full bg-pink-500 px-8 py-4 text-lg font-bold text-white backdrop-blur-3xl group-active:scale-95 transition-transform duration-200">
//               Start Designing
//               <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
//             </span>
//           </button>
//
//           <div className="flex items-center justify-center gap-6 text-slate-400 font-semibold text-[10px] tracking-widest uppercase py-4">
//             <span className="flex items-center gap-1">
//               <Zap className="w-3 h-3 text-yellow-500" /> Instant
//             </span>
//             <span className="flex items-center gap-1">
//               <Heart className="w-3 h-3 text-pink-400" /> Free
//             </span>
//             <span className="flex items-center gap-1">
//               <Send className="w-3 h-3 text-blue-400" /> No Login
//             </span>
//           </div>
//         </div>
//       </main>
//
//       {/* Feature Grid */}
//       <section className="relative z-10 px-8 pb-12">
//         <div className="grid grid-cols-2 gap-4">
//           <div className="glass p-5 rounded-3xl bg-white/60 border border-white shadow-sm flex flex-col items-center text-center space-y-3">
//             <div className="w-12 h-12 rounded-2xl bg-pink-100 flex items-center justify-center">
//               <ImageIcon className="w-6 h-6 text-pink-500" />
//             </div>
//             <div>
//               <h3 className="text-xs font-bold text-slate-700">
//                 Photo Layouts
//               </h3>
//               <p className="text-[10px] text-slate-400 mt-1">
//                 Smart templates that fit your memories perfectly.
//               </p>
//             </div>
//           </div>
//
//           <div className="glass p-5 rounded-3xl bg-white/60 border border-white shadow-sm flex flex-col items-center text-center space-y-3">
//             <div className="w-12 h-12 rounded-2xl bg-rose-100 flex items-center justify-center">
//               <MessageSquareHeart className="w-6 h-6 text-rose-500" />
//             </div>
//             <div>
//               <h3 className="text-xs font-bold text-slate-700">
//                 Live Feedback
//               </h3>
//               <p className="text-[10px] text-slate-400 mt-1">
//                 Real-time reactions when they open your card.
//               </p>
//             </div>
//           </div>
//         </div>
//       </section>
//
//       {/* Footer Branding */}
//       <footer className="relative z-10 p-8 text-center">
//         <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">
//           Made with &hearts; for the romantically inclined
//         </p>
//       </footer>
//     </div>
//   );
// };
//
// export default Home;
