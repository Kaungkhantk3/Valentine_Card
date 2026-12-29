// [wp5] Accessible modal dialog / bottom sheet: role="dialog", aria-modal,
// focus moves in on open, Tab is trapped inside, Escape and the backdrop
// close it, and focus returns to whatever had it before (the trigger).

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** "sheet": bottom sheet on phones, centred card from `sm` up. */
  variant?: "sheet" | "center";
  /** Selector of the element to focus first (defaults to the first focusable). */
  initialFocus?: string;
  panelStyle?: CSSProperties;
  panelClassName?: string;
  /** For theming (e.g. the ThemeProvider data-theme). */
  dataTheme?: string;
  testId?: string;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  variant = "center",
  initialFocus,
  panelStyle,
  panelClassName = "",
  dataTheme,
  testId,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    const focusables = () =>
      panel
        ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
            (el) => el.offsetParent !== null || el === document.activeElement,
          )
        : [];

    const first =
      (initialFocus && panel?.querySelector<HTMLElement>(initialFocus)) ||
      focusables()[0] ||
      panel;
    first?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const list = focusables();
      if (list.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const firstEl = list[0];
      const lastEl = list[list.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === firstEl || !panel.contains(active))) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && (active === lastEl || !panel.contains(active))) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      // Return focus to the trigger (if it is still in the page).
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, initialFocus]);

  if (!open || typeof document === "undefined") return null;

  const sheet = variant === "sheet";

  return createPortal(
    <div
      data-theme={dataTheme}
      className={`fixed inset-0 z-[1000] flex justify-center ${
        sheet ? "items-end sm:items-center sm:p-6" : "items-center p-5"
      }`}
    >
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px] dialog-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        data-testid={testId}
        style={panelStyle}
        className={`relative w-full outline-none shadow-2xl dialog-panel ${
          sheet
            ? "max-w-md rounded-t-[28px] sm:rounded-[28px] max-h-[92vh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            : "max-w-sm rounded-[24px]"
        } ${panelClassName}`}
      >
        {sheet && (
          <div className="sm:hidden flex justify-center pt-2.5" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-current opacity-20" />
          </div>
        )}
        <div className="flex items-start gap-3 px-5 pt-4 sm:pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-xl font-extrabold leading-tight">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-sm opacity-75">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            data-dialog-close
            className="-mr-1 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full transition hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <X size={20} />
          </button>
        </div>
        <div className="px-5 pb-5 pt-4">{children}</div>
      </div>
      <style>{`
        @keyframes dlgFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes dlgUp { from { opacity: 0; transform: translateY(24px) } to { opacity: 1; transform: none } }
        .dialog-backdrop { animation: dlgFade .18s ease-out }
        .dialog-panel { animation: dlgUp .22s cubic-bezier(.2,.8,.2,1) }
        @media (prefers-reduced-motion: reduce) {
          .dialog-backdrop, .dialog-panel { animation: none }
        }
      `}</style>
    </div>,
    document.body,
  );
}
