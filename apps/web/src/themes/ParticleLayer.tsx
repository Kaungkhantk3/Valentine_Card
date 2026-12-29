// Decorative falling/rising particles for a theme (hearts, snow, confetti,
// fireworks). CSS-only animation of transform/opacity, at most 30 elements,
// pointer-events: none, and nothing at all under prefers-reduced-motion.

import { useMemo, type CSSProperties } from "react";
import { useTheme } from "./useTheme";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import type { ParticleKind } from "./types";

export const MAX_PARTICLES = 30;

type Props = {
  /** Defaults to the current theme's particles.kind. */
  kind?: ParticleKind;
  /** Defaults to the current theme's particles.colors. */
  colors?: string[];
  /** Number of particles (default 18, capped at 30). */
  count?: number;
  /** position: fixed over the viewport instead of absolute in the parent. */
  fixed?: boolean;
  className?: string;
  /** Stable seed so layouts don't jump between renders. */
  seed?: number;
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HEART_PATH =
  "M12 21C6 17 2 13.5 2 8.8C2 5.6 4.4 3.5 7.2 3.5C9.2 3.5 10.9 4.6 12 6.3C13.1 4.6 14.8 3.5 16.8 3.5C19.6 3.5 22 5.6 22 8.8C22 13.5 18 17 12 21Z";

const KEYFRAMES = `
@keyframes pl-fall { from { transform: translate3d(0,-12vh,0) rotate(0deg); } to { transform: translate3d(0,112vh,0) rotate(var(--pl-spin,0deg)); } }
@keyframes pl-rise { 0% { transform: translate3d(0,0,0) scale(.8); opacity: 0; } 15% { opacity: var(--pl-o,.8); } 85% { opacity: var(--pl-o,.8); } 100% { transform: translate3d(0,-112vh,0) scale(1.1); opacity: 0; } }
@keyframes pl-sway { 0%,100% { transform: translateX(-12px); } 50% { transform: translateX(12px); } }
@keyframes pl-burst { 0%,55% { transform: scale(.1); opacity: 0; } 60% { opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
@keyframes pl-twinkle { 0%,100% { opacity: .15; transform: scale(.6); } 50% { opacity: 1; transform: scale(1); } }
`;

type P = {
  key: number;
  left: number; // %
  top: number; // %
  size: number; // px
  delay: number; // s (negative = already in flight)
  dur: number; // s
  color: string;
  opacity: number;
  spin: number; // deg
};

function makeParticles(n: number, colors: string[], seed: number, kind: ParticleKind): P[] {
  const r = rng(seed);
  const palette = colors.length ? colors : ["#ffffff"];
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const dur =
      kind === "snow" ? 9 + r() * 9 : kind === "fireworks" ? 2.6 + r() * 2 : 7 + r() * 7;
    out.push({
      key: i,
      left: r() * 100,
      top: kind === "fireworks" ? 5 + r() * 55 : r() * 100,
      size:
        kind === "snow"
          ? 3 + r() * 6
          : kind === "hearts"
            ? 10 + r() * 14
            : kind === "fireworks"
              ? 70 + r() * 90
              : 6 + r() * 6,
      delay: -r() * dur,
      dur,
      color: palette[Math.floor(r() * palette.length)],
      opacity: 0.45 + r() * 0.5,
      spin: (r() > 0.5 ? 1 : -1) * (180 + r() * 540),
    });
  }
  return out;
}

/** Box-shadow ring for a firework burst (one element per burst). */
function burstShadow(size: number, color: string): string {
  const n = 12;
  const r = size / 2;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    parts.push(`${(Math.cos(a) * r).toFixed(1)}px ${(Math.sin(a) * r).toFixed(1)}px 0 1px ${color}`);
  }
  return parts.join(",");
}

export function ParticleLayer({ kind, colors, count = 18, fixed = false, className, seed = 7 }: Props) {
  const theme = useTheme();
  const reduced = usePrefersReducedMotion();
  const k = kind ?? theme.particles.kind;
  const cols = colors ?? theme.particles.colors;
  const n = Math.max(0, Math.min(MAX_PARTICLES, Math.round(count)));
  const colorKey = cols.join(",");
  const particles = useMemo(
    () => makeParticles(n, colorKey.split(","), seed, k),
    [n, colorKey, seed, k],
  );

  if (reduced || n === 0) return null;

  const wrap: CSSProperties = {
    position: fixed ? "fixed" : "absolute",
    inset: 0,
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: 0,
    contain: "strict",
  };

  return (
    <div aria-hidden="true" className={className} style={wrap} data-particles={k}>
      <style>{KEYFRAMES}</style>
      {particles.map((p) => {
        if (k === "fireworks") {
          // alternate: burst rings and twinkling stars
          if (p.key % 3 === 2) {
            return (
              <span
                key={p.key}
                style={{
                  position: "absolute",
                  left: `${p.left}%`,
                  top: `${p.top + 20}%`,
                  width: 4,
                  height: 4,
                  borderRadius: "50%",
                  background: p.color,
                  boxShadow: `0 0 6px 2px ${p.color}`,
                  animation: `pl-twinkle ${p.dur * 0.8}s ease-in-out ${p.delay}s infinite`,
                  willChange: "transform, opacity",
                }}
              />
            );
          }
          return (
            <span
              key={p.key}
              style={{
                position: "absolute",
                left: `${p.left}%`,
                top: `${p.top}%`,
                width: 4,
                height: 4,
                borderRadius: "50%",
                color: p.color,
                background: "#fff",
                boxShadow: burstShadow(p.size, p.color),
                animation: `pl-burst ${p.dur}s ease-out ${p.delay}s infinite`,
                willChange: "transform, opacity",
              }}
            />
          );
        }

        if (k === "hearts") {
          return (
            <span
              key={p.key}
              style={
                {
                  position: "absolute",
                  left: `${p.left}%`,
                  bottom: -30,
                  width: p.size,
                  height: p.size,
                  "--pl-o": p.opacity.toFixed(2),
                  opacity: 0,
                  animation: `pl-rise ${p.dur}s linear ${p.delay}s infinite`,
                  willChange: "transform, opacity",
                } as CSSProperties
              }
            >
              <svg viewBox="0 0 24 24" width="100%" height="100%" style={{ display: "block" }}>
                <path d={HEART_PATH} fill={p.color} />
              </svg>
            </span>
          );
        }

        // snow + confetti fall from the top; inner element sways / is shaped
        const inner: CSSProperties =
          k === "snow"
            ? {
                display: "block",
                width: p.size,
                height: p.size,
                borderRadius: "50%",
                background: p.color,
                opacity: p.opacity,
                animation: `pl-sway ${3 + (p.key % 4)}s ease-in-out ${p.delay}s infinite`,
              }
            : {
                display: "block",
                width: p.size,
                height: p.size * (p.key % 2 ? 0.45 : 1),
                borderRadius: p.key % 3 === 0 ? "50%" : 2,
                background: p.color,
                opacity: Math.min(1, p.opacity + 0.2),
              };
        return (
          <span
            key={p.key}
            style={
              {
                position: "absolute",
                left: `${p.left}%`,
                top: 0,
                "--pl-spin": k === "confetti" ? `${p.spin}deg` : "0deg",
                animation: `pl-fall ${p.dur}s linear ${p.delay}s infinite`,
                willChange: "transform",
              } as CSSProperties
            }
          >
            <span style={inner} />
          </span>
        );
      })}
    </div>
  );
}

export default ParticleLayer;
