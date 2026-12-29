// [owner] "Edit card" / "Delete card" on the owner page (only rendered when
// this device holds the card's edit token). Delete asks first in an
// accessible dialog, then DELETE /cards/:slug with the token.

import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import Dialog from "./Dialog";
import { surfaceFor } from "./themeSurface";
import type { Theme } from "../themes";
import { OwnerError, deleteCard, ownerErrorMessage } from "../lib/ownerApi";

type Props = {
  slug: string;
  token: string;
  theme: Theme;
  /** Called after the card is gone (deleted now, or already deleted). */
  onDeleted: () => void;
  /** Called when the API refuses the token (401/403). */
  onUnauthorized?: () => void;
};

type Phase = "confirm" | "deleting" | "error";

export default function OwnerActions({ slug, token, theme, onDeleted, onUnauthorized }: Props) {
  const surface = surfaceFor(theme);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("confirm");
  const [error, setError] = useState("");

  function remove() {
    setPhase("deleting");
    deleteCard(slug, token).then(
      () => {
        setOpen(false);
        onDeleted();
      },
      (e: unknown) => {
        const kind = e instanceof OwnerError ? e.kind : "server";
        // already deleted / unknown: the outcome the owner asked for
        if (kind === "gone" || kind === "notFound") {
          setOpen(false);
          onDeleted();
          return;
        }
        if (kind === "unauthorized" && onUnauthorized) {
          setOpen(false);
          onUnauthorized();
          return;
        }
        setError(e instanceof Error && e.message ? e.message : ownerErrorMessage("server"));
        setPhase("error");
      },
    );
  }

  const btn =
    "flex flex-1 min-h-11 items-center justify-center gap-2 rounded-2xl px-4 py-3 font-bold transition hover:brightness-105 active:scale-[0.98] motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

  return (
    <>
      <div className="flex gap-3" data-testid="owner-actions">
        <Link
          to={`/create?edit=${encodeURIComponent(slug)}&theme=${encodeURIComponent(theme.id)}`}
          className={btn}
          style={surface.secondary}
          data-testid="edit-card"
        >
          <Pencil size={16} aria-hidden="true" />
          Edit card
        </Link>
        <button
          type="button"
          onClick={() => {
            setPhase("confirm");
            setError("");
            setOpen(true);
          }}
          className={btn}
          style={{ ...surface.secondary, color: surface.dark ? "#fecaca" : "#be123c" }}
          data-testid="delete-card"
        >
          <Trash2 size={16} aria-hidden="true" />
          Delete card
        </button>
      </div>

      <Dialog
        open={open}
        onClose={() => {
          if (phase !== "deleting") setOpen(false);
        }}
        title="Delete this card?"
        description="Anyone with the link will no longer be able to open it. This can't be undone."
        panelStyle={surface.sheet}
        dataTheme={theme.id}
        testId="delete-dialog"
        initialFocus="[data-delete-cancel]"
      >
        {phase === "error" && (
          <p
            role="alert"
            className="mb-3 text-sm font-semibold"
            style={{ color: surface.dark ? "#ffd4d4" : "#be123c" }}
          >
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={phase === "deleting"}
            data-delete-cancel
            className="flex-1 rounded-2xl px-4 py-3 font-bold disabled:opacity-60"
            style={surface.secondary}
          >
            Keep it
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={phase === "deleting"}
            aria-busy={phase === "deleting"}
            data-testid="delete-confirm"
            className="flex-1 rounded-2xl px-4 py-3 font-bold text-white disabled:opacity-60"
            style={{ background: "#dc2626" }}
          >
            {phase === "deleting" ? "Deleting..." : phase === "error" ? "Try again" : "Delete"}
          </button>
        </div>
      </Dialog>
    </>
  );
}
