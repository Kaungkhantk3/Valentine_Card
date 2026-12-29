import { useState } from "react";
import { Check, Copy } from "lucide-react";

type ManageLinkProps = {
  url: string;
};

/** Private "manage link" for the card creator (shown only when a token is stored locally). */
export default function ManageLink({ url }: ManageLinkProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  }

  return (
    <div className="w-full rounded-2xl bg-white/80 border border-white shadow-sm p-4">
      <div className="font-extrabold text-slate-700">Your private manage link</div>
      <p className="mt-1 text-xs text-slate-500">
        Save this link to edit later. Don&apos;t share it — anyone with it can
        change or delete your card.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={url}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-xl border-2 border-pink-200 bg-pink-50 px-3 py-2 text-xs text-slate-700"
        />
        <button
          type="button"
          onClick={handleCopy}
          className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white transition ${
            copied ? "bg-green-500" : "bg-pink-500 hover:bg-pink-600"
          }`}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>
  );
}
