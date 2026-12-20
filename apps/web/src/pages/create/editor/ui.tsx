// [wp3] Small shared editor UI pieces.

import type { ReactNode } from "react";
import { TEXT_COLORS } from "./options";

export function PanelHeader({
  eyebrow,
  title,
  aside,
}: {
  eyebrow: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-pink-300">
          {eyebrow}
        </div>
        <h2 className="truncate text-lg font-black text-slate-700">{title}</h2>
      </div>
      {aside && (
        <div className="shrink-0 text-xs font-bold text-slate-400">{aside}</div>
      )}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 mt-4 text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
      {children}
    </div>
  );
}


export function ColorSwatches({
  value,
  onChange,
  size = "md",
}: {
  value: string;
  onChange: (c: string) => void;
  size?: "md" | "sm";
}) {
  const dim = size === "md" ? "h-11 w-11" : "h-9 w-9";
  return (
    <div
      role="radiogroup"
      aria-label="Text color"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 scrollbar-hide lg:flex-wrap lg:overflow-visible"
    >
      {TEXT_COLORS.map((c) => {
        const selected = c.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Color ${c}`}
            onClick={() => onChange(c)}
            className={[
              dim,
              "shrink-0 rounded-full border-2 shadow-sm transition active:scale-90 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-500",
              selected
                ? "border-white ring-2 ring-pink-500"
                : "border-white/80 ring-1 ring-slate-200",
            ].join(" ")}
            style={{ background: c }}
          />
        );
      })}
    </div>
  );
}
