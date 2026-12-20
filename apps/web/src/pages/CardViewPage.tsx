import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Heart } from "lucide-react";
import CardRenderer from "../components/CardRenderer";
import type { Card } from "../lib/card";
import type { Template } from "./create/templates";
import { downloadCardImage } from "../lib/renderCard";

type CardViewPageProps = {
  card: Card;
  template: Template;
};

/**
 * Read-only card page for visitors (no edit token on this device):
 * the card, a PNG download (1080x1920) and a "create your own" CTA.
 * No editor link, no share upload, no manage link.
 */
export default function CardViewPage({ card, template }: CardViewPageProps) {
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadCardImage(card, { template });
    } catch (e: unknown) {
      setDownloadError(
        e instanceof Error ? e.message : "Couldn't create the image.",
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-100 via-pink-50 to-purple-100 flex flex-col items-center px-6 py-8">
      <h2 className="text-sm font-semibold tracking-[2px] uppercase text-pink-500 mb-2">
        Valentine Card
      </h2>
      <h1 className="text-3xl font-bold text-pink-600 mb-6 text-center">
        A Valentine for you 💕
      </h1>

      <div className="mx-auto mb-8" style={{ width: "320px" }}>
        <CardRenderer card={card} template={template} />
      </div>

      <div className="w-full max-w-sm flex flex-col gap-4">
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          aria-busy={downloading}
          className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-white text-pink-600 font-bold border-2 border-pink-400 shadow-sm hover:bg-pink-50 transition disabled:opacity-60 disabled:cursor-wait"
        >
          <Download size={20} />
          {downloading ? "Preparing image..." : "Download image"}
        </button>

        {downloadError && (
          <p role="alert" className="text-sm font-semibold text-rose-600 text-center">
            {downloadError}
          </p>
        )}

        <button
          type="button"
          onClick={() => navigate("/create")}
          className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold shadow-xl hover:shadow-2xl transition-all hover:scale-[1.02]"
        >
          <Heart size={20} className="fill-white" />
          Create your own card
        </button>
      </div>
    </div>
  );
}
