import type { CSSProperties, ReactNode } from "react";
import type { TraderTone } from "@/lib/data/types";
import { formatLag } from "@/lib/format";
import ui from "./ui.module.css";

const TONE: Record<TraderTone, string> = {
  ink: "var(--ink)",
  pollen: "var(--pollen)",
  echo: "var(--echo-ink)",
  muted: "var(--ink-muted)",
};

/**
 * A trader's disc: the solid moment with two violet echoes trailing down and
 * right. `single` is the lookup row's smaller version with one echo.
 */
export function EchoDisc({
  size,
  tone,
  single = false,
}: {
  size: number;
  tone: TraderTone;
  single?: boolean;
}) {
  const disc = (left: number, top: number, bg: string, opacity = 1): CSSProperties => ({
    position: "absolute",
    left,
    top,
    width: size,
    height: size,
    borderRadius: "var(--radius-pill)",
    background: bg,
    opacity,
  });
  if (single) {
    const w = size + 8;
    return (
      <span aria-hidden="true" style={{ position: "relative", width: w, height: w, flex: "none" }}>
        <span style={disc(8, 6, "var(--echo)", 0.5)} />
        <span style={disc(0, 0, TONE[tone])} />
      </span>
    );
  }
  const x = Math.round(size * 0.37);
  const y = Math.round(size * 0.22);
  return (
    <span
      aria-hidden="true"
      style={{ position: "relative", width: size + x, height: size + y, flex: "none" }}
    >
      <span style={disc(x, y, "var(--echo)", 0.3)} />
      <span style={disc(Math.round(x / 2), Math.round(y / 2), "var(--echo)", 0.6)} />
      <span style={disc(0, 0, TONE[tone])} />
    </span>
  );
}

export function LiveDot({ off = false }: { off?: boolean }) {
  return <span aria-hidden="true" className={`${ui.live} ${off ? ui.liveOff : ""}`} />;
}

export function LagChip({ ms, skipped = false }: { ms: number; skipped?: boolean }) {
  return <span className={`${ui.chip} ${skipped ? ui.chipSkipped : ""}`}>{formatLag(ms)}</span>;
}

export function DemoTag({ small = false }: { small?: boolean }) {
  return <span className={`${ui.tag} ${small ? ui.tagSmall : ""}`}>Demo trader</span>;
}

export function StatTile({
  label,
  children,
  echo = false,
  valueStyle,
}: {
  label: string;
  children: ReactNode;
  /** The violet tile: value set with one echo layer behind it. */
  echo?: boolean;
  valueStyle?: CSSProperties;
}) {
  return (
    <div className={`${ui.tile} ${echo ? ui.tileEcho : ""}`}>
      <div className={ui.tileLabel}>{label}</div>
      <div className={ui.tileValue} style={valueStyle}>
        {echo && (
          <span aria-hidden="true" className={ui.tileValueEcho}>
            {children}
          </span>
        )}
        <span className={ui.tileValueSolid}>{children}</span>
      </div>
    </div>
  );
}

/** A loading block the size of what it stands in for. */
export function Skeleton({
  width = "100%",
  height,
  radius,
  style,
}: {
  width?: number | string;
  height: number | string;
  radius?: number | string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={ui.skeleton}
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

/** Inline loading text: keeps line height, hides the placeholder. */
export function SkeletonText({ chars = 4 }: { chars?: number }) {
  return (
    <span aria-hidden="true" className={ui.skeletonText}>
      {"0".repeat(chars)}
    </span>
  );
}

/** Echo line offset: the slower the copy, the further right it sits. */
export function echoIndent(ms: number) {
  return `${Math.min(160, (ms / 100) * 8)}px`;
}
