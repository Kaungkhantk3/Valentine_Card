// [wp5] Themed view-only page: share (native / sheet), download, reply,
// create-your-own and report. Previous version kept commented at the end.
import { Link } from "react-router-dom";
import { PenLine, Reply } from "lucide-react";
import CardRenderer from "../components/CardRenderer";
import ShareActions from "../components/ShareActions";
import ReportCardButton from "../components/ReportCardButton";
import { cardForYouTitle, surfaceFor } from "../components/themeSurface";
import type { Card } from "../lib/card";
import type { Template } from "./create/templates";
import { replyUrl } from "../lib/replyUrl";
import { useTheme } from "../themes/useTheme";
import { ParticleLayer } from "../themes/ParticleLayer";

type CardViewPageProps = {
  card: Card;
  template: Template;
};

/**
 * Read-only card page for visitors (no edit token on this device):
 * the card, share + PNG download (1080x1920), reply / create CTAs and a
 * report link. No editor link, no manage link. Theme comes from the
 * surrounding ThemeProvider (CardPage).
 */
export default function CardViewPage({ card, template }: CardViewPageProps) {
  const theme = useTheme();
  const surface = surfaceFor(theme);

  return (
    <div
      className="relative min-h-screen overflow-x-hidden flex flex-col items-center px-5 pt-8 pb-10"
      style={surface.page}
    >
      <ParticleLayer fixed count={18} />

      <div className="relative z-10 flex w-full flex-col items-center">
        <p
          className="text-xs font-bold tracking-[0.25em] uppercase mb-2"
          style={{ color: surface.muted }}
        >
          {theme.emoji} {theme.name}
        </p>
        <h1
          className="font-theme-display text-[26px] sm:text-4xl leading-tight mb-6 text-center text-balance"
          style={{ color: surface.heading }}
        >
          {cardForYouTitle(theme)}
        </h1>

        <div className="relative mx-auto mb-8" style={{ width: "320px" }}>
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-[40px] blur-2xl"
            style={{ background: surface.glow }}
          />
          <CardRenderer
            card={card}
            template={template}
            className="w-full aspect-[9/16] rounded-2xl shadow-2xl overflow-visible bg-white relative"
          />
        </div>

        <div className="w-full max-w-sm flex flex-col gap-3">
          <ShareActions card={card} template={template} theme={theme} />

          <div className="my-2 h-px w-full" style={{ background: surface.dark ? "rgba(255,255,255,0.15)" : "rgba(219,39,119,0.15)" }} />

          <Link
            to={replyUrl(card.slug)}
            data-testid="reply-link"
            className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl font-bold transition hover:brightness-105 active:scale-[0.98]"
            style={surface.secondary}
          >
            <Reply size={20} aria-hidden="true" />
            Reply with your own card
          </Link>
          <Link
            to={`/create?theme=${theme.id}`}
            data-testid="create-own-link"
            className="mx-auto inline-flex items-center gap-2 py-2 text-sm font-bold underline-offset-4 hover:underline"
            style={{ color: surface.heading }}
          >
            <PenLine size={16} aria-hidden="true" />
            Make your own {theme.name} card
          </Link>

          <div className="mt-4 flex justify-center">
            <ReportCardButton slug={card.slug} theme={theme} />
          </div>
        </div>
      </div>
    </div>
  );
}

// [wp5] previous view-only page (pink only, download-only):
// import { useState } from "react";
// import { useNavigate } from "react-router-dom";
// import { Download, Heart } from "lucide-react";
// import CardRenderer from "../components/CardRenderer";
// import type { Card } from "../lib/card";
// import type { Template } from "./create/templates";
// import { downloadCardImage } from "../lib/renderCard";
//
// type CardViewPageProps = {
//   card: Card;
//   template: Template;
// };
//
// /**
//  * Read-only card page for visitors (no edit token on this device):
//  * the card, a PNG download (1080x1920) and a "create your own" CTA.
//  * No editor link, no share upload, no manage link.
//  */
// export default function CardViewPage({ card, template }: CardViewPageProps) {
//   const navigate = useNavigate();
//   const [downloading, setDownloading] = useState(false);
//   const [downloadError, setDownloadError] = useState("");
//
//   async function handleDownload() {
//     if (downloading) return;
//     setDownloading(true);
//     setDownloadError("");
//     try {
//       await downloadCardImage(card, { template });
//     } catch (e: unknown) {
//       setDownloadError(
//         e instanceof Error ? e.message : "Couldn't create the image.",
//       );
//     } finally {
//       setDownloading(false);
//     }
//   }
//
//   return (
//     <div className="min-h-screen bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100 flex flex-col items-center px-6 py-8">
//       <h2 className="text-sm font-semibold tracking-[2px] uppercase text-pink-500 mb-2">
//         Valentine Card
//       </h2>
//       <h1 className="text-3xl font-bold text-pink-600 mb-6 text-center">
//         A Valentine for you 💕
//       </h1>
//
//       <div className="mx-auto mb-8" style={{ width: "320px" }}>
//         <CardRenderer card={card} template={template} />
//       </div>
//
//       <div className="w-full max-w-sm flex flex-col gap-4">
//         <button
//           type="button"
//           onClick={handleDownload}
//           disabled={downloading}
//           aria-busy={downloading}
//           className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-white text-pink-600 font-bold border-2 border-pink-400 shadow-sm hover:bg-pink-50 transition disabled:opacity-60 disabled:cursor-wait"
//         >
//           <Download size={20} />
//           {downloading ? "Preparing image..." : "Download image"}
//         </button>
//
//         {downloadError && (
//           <p role="alert" className="text-sm font-semibold text-rose-600 text-center">
//             {downloadError}
//           </p>
//         )}
//
//         <button
//           type="button"
//           onClick={() => navigate("/create")}
//           className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold shadow-xl hover:shadow-2xl transition-all hover:scale-[1.02]"
//         >
//           <Heart size={20} className="fill-white" />
//           Create your own card
//         </button>
//       </div>
//     </div>
//   );
// }
