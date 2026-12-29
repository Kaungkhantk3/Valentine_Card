// [wp5] "Report this card" for visitors (never on the owner page):
// confirm dialog -> POST /cards/:slug/report -> thanks.

import { useState } from "react";
import { Flag } from "lucide-react";
import Dialog from "./Dialog";
import { surfaceFor } from "./themeSurface";
import type { Theme } from "../themes";
import { CardError, reportCard } from "../lib/card";

type Props = { slug: string; theme: Theme };
type Phase = "confirm" | "sending" | "done" | "error";

export default function ReportCardButton({ slug, theme }: Props) {
  const surface = surfaceFor(theme);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("confirm");
  const [error, setError] = useState("");

  function send() {
    setPhase("sending");
    reportCard(slug).then(
      () => setPhase("done"),
      (e: unknown) => {
        setError(
          e instanceof CardError && e.status === 429
            ? e.message
            : e instanceof CardError && e.kind === "notFound"
              ? "This card is no longer available."
              : "Couldn't send the report. Check your connection and try again.",
        );
        setPhase("error");
      },
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPhase((p) => (p === "done" ? p : "confirm"));
          setOpen(true);
        }}
        data-testid="report-card"
        className="mx-auto inline-flex items-center gap-1.5 text-xs font-semibold opacity-70 hover:opacity-100 underline-offset-4 hover:underline"
        style={{ color: surface.muted }}
      >
        <Flag size={13} aria-hidden="true" />
        Report this card
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={phase === "done" ? "Thanks for letting us know" : "Report this card?"}
        description={
          phase === "done"
            ? "We'll take a look. Cards that get several reports are hidden."
            : "Report it if it's abusive, hateful or uses someone's photos without permission."
        }
        panelStyle={surface.sheet}
        dataTheme={theme.id}
        testId="report-dialog"
      >
        {phase === "error" && (
          <p role="alert" className="mb-3 text-sm font-semibold" style={{ color: surface.dark ? "#ffd4d4" : "#be123c" }}>
            {error}
          </p>
        )}
        {phase === "done" ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full rounded-2xl px-4 py-3 font-bold"
            style={surface.primary}
          >
            Close
          </button>
        ) : (
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-2xl px-4 py-3 font-bold"
              style={surface.secondary}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={send}
              disabled={phase === "sending"}
              aria-busy={phase === "sending"}
              data-testid="report-confirm"
              className="flex-1 rounded-2xl px-4 py-3 font-bold text-white disabled:opacity-60"
              style={{ background: "#dc2626" }}
            >
              {phase === "sending" ? "Sending..." : phase === "error" ? "Try again" : "Report"}
            </button>
          </div>
        )}
      </Dialog>
    </>
  );
}
