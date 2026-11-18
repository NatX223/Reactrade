"use client";

import { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import { clamp01, useElementProgress } from "./useElementProgress";
import styles from "./HowItWorks.module.css";

const STAGE_MAX = 860;

// q: progress through the section while the inner stage is pinned.
const stageProgress = (rect: DOMRect, vh: number) =>
  clamp01(-rect.top / Math.max(1, rect.height - Math.min(vh, STAGE_MAX)));

/** 0 outside [a, d], ramps up a→b, holds b→c, ramps down c→d. */
const trap = (q: number, a: number, b: number, c: number, d: number) => {
  if (q < a || q > d) return 0;
  if (q < b) return (q - a) / (b - a);
  if (q <= c) return 1;
  return 1 - (q - c) / (d - c);
};

const beatOpacity = [
  (q: number) => (q <= 0.28 ? 1 : trap(q, 0.28, 0.28, 0.28, 0.36)),
  (q: number) => trap(q, 0.28, 0.36, 0.6, 0.68),
  (q: number) => (q >= 0.68 ? 1 : trap(q, 0.6, 0.68, 0.68, 0.68)),
];

/** Entering beats rise from +40px; leaving beats move to −40px. */
const beatLeaving = [() => true, (q: number) => q > 0.48, () => false];

// Your dot travels 1.3 s of a 3 s axis.
const LAG = 1.3;
const AXIS = 3;
const move = (q: number) => clamp01((q - 0.62) / 0.3);
const youLeft = (q: number) => (LAG / AXIS) * 100 * move(q);
const pct = (v: number) => `${Math.max(0, v).toFixed(2)}%`;
const trailing = (q: number) => {
  const m = move(q);
  return m > 0 && m < 1 ? 1 : m >= 1 ? 0.35 : 0;
};

const BEATS = [
  {
    title: "They swap.",
    body: "The trader you follow swaps on any DEX, from their own wallet. They don't know you're following and never need to.",
  },
  {
    title: "Reactive hears it.",
    body: "A contract on Reactive Network sees one token leave their wallet and another arrive in the same transaction, and reads it as a swap. No bot is watching.",
  },
  {
    title: "You echo it.",
    body: "Your vault swaps your share of their trade on the same Uniswap pool. If it breaks one of your limits, it's skipped and you see why.",
  },
];

const TICKS = [
  { left: "0%", label: "0 s" },
  { left: "33.33%", label: "1 s" },
  { left: "66.66%", label: "2 s" },
  { left: "100%", label: "3 s" },
];

const GHOSTS = [
  { offset: 7.2, opacity: 0.15 },
  { offset: 4.8, opacity: 0.3 },
  { offset: 2.4, opacity: 0.5 },
];

function Beat({
  index,
  q,
  still,
}: {
  index: number;
  q: MotionValue<number>;
  still: boolean;
}) {
  const opacity = useTransform(q, beatOpacity[index]);
  const y = useTransform(
    q,
    (v) => (1 - beatOpacity[index](v)) * (beatLeaving[index](v) ? -40 : 40),
  );
  const { title, body } = BEATS[index];
  return (
    <motion.div className={styles.beat} style={{ opacity, y: still ? 0 : y }}>
      <h2 className={styles.beatTitle}>{title}</h2>
      <p className={styles.beatBody}>{body}</p>
    </motion.div>
  );
}

function Ghost({
  q,
  offset,
  opacity,
}: {
  q: MotionValue<number>;
  offset: number;
  opacity: number;
}) {
  const left = useTransform(q, (v) => pct(youLeft(v) - offset));
  const o = useTransform(q, (v) => opacity * trailing(v));
  return (
    <motion.span
      className={`${styles.dot} ${styles.you}`}
      style={{ left, opacity: o, x: "-50%", y: "-50%" }}
    />
  );
}

export function HowItWorks() {
  const ref = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const q = useElementProgress(ref, stageProgress);

  const ringOpacity = useTransform(q, (v) => (v > 0.3 ? 1 : 0));
  const ringScale = useTransform(q, (v) => (v > 0.3 && v < 0.62 ? 1.25 : 1));
  const youX = useTransform(q, (v) => pct(youLeft(v)));
  const youOpacity = useTransform(q, (v) => (move(v) > 0 ? 1 : 0));
  const readout = useTransform(q, (v) => `+${(LAG * move(v)).toFixed(1)} s`);

  return (
    <section id="how" ref={ref} className={styles.section} data-ground="echo">
      <div className={styles.stage}>
        <p className={styles.kicker}>How a copy happens, in about a second</p>

        <div className={styles.beats}>
          {BEATS.map((_, i) => (
            <Beat key={i} index={i} q={q} still={reduceMotion} />
          ))}
        </div>

        <div className={styles.bottom}>
          <div
            className={styles.axis}
            role="img"
            aria-label="Timeline: the trader swaps at 0 seconds, Reactive picks it up, your copy lands about 1.3 seconds later"
          >
            <div className={styles.axisLine} />
            {TICKS.map((tick) => (
              <div
                key={tick.label}
                className={styles.tick}
                style={{ left: tick.left }}
              >
                <span className={styles.tickMark} />
                <span className={styles.tickLabel}>{tick.label}</span>
              </div>
            ))}
            <span
              className={`${styles.dot} ${styles.theirs}`}
              style={{ left: "0%", transform: "translate(-50%, -50%)" }}
            />
            <motion.span
              className={`${styles.dot} ${styles.ring}`}
              style={{
                left: "21.6%",
                x: "-50%",
                y: "-50%",
                scale: ringScale,
                opacity: ringOpacity,
              }}
            />
            {GHOSTS.map((g) => (
              <Ghost key={g.offset} q={q} {...g} />
            ))}
            <motion.span
              className={`${styles.dot} ${styles.you}`}
              style={{ left: youX, opacity: youOpacity, x: "-50%", y: "-50%" }}
            />
          </div>

          <div className={styles.footer}>
            <div className={styles.legend}>
              <span className={styles.legendItem}>
                <span className={`${styles.swatch} ${styles.theirs}`} />
                Their swap
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.swatch} ${styles.ring}`} />
                Reactive
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.swatch} ${styles.you}`} />
                Your copy
              </span>
            </div>
            <motion.span className={styles.readout}>{readout}</motion.span>
          </div>
        </div>
      </div>
    </section>
  );
}
