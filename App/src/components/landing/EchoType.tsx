"use client";

import { Fragment, type CSSProperties } from "react";
import { motion, useTransform, type MotionValue } from "motion/react";
import styles from "./EchoType.module.css";

type EchoTypeProps = {
  lines: string[];
  tone: "ink" | "onViolet";
  /** Multiplies the echo offsets. 1 is the resting position. */
  spread: MotionValue<number>;
  /** Run the load sequence: solid first, echoes at 0.45s, 0.85s and 1.3s. */
  animateIn?: boolean;
  as?: "h1" | "h2";
  className?: string;
};

// Farthest first, so the solid layer paints last.
const LAYERS = [
  { step: 3, wdth: 92, opacity: "var(--echo-3)", delay: styles.d3 },
  { step: 2, wdth: 82, opacity: "var(--echo-2)", delay: styles.d2 },
  { step: 1, wdth: 72, opacity: "var(--echo-1)", delay: styles.d1 },
] as const;

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));
}

function EchoLayer({
  lines,
  step,
  wdth,
  opacity,
  delay,
  spread,
  animateIn,
}: (typeof LAYERS)[number] & {
  lines: string[];
  spread: MotionValue<number>;
  animateIn: boolean;
}) {
  const transform = useTransform(
    spread,
    (s) =>
      `translate(${(0.045 * step * s).toFixed(3)}em, ${(0.03 * step * s).toFixed(3)}em)`,
  );
  return (
    <motion.span
      aria-hidden="true"
      className={styles.echo}
      style={{ transform, fontVariationSettings: `'wdth' ${wdth}` }}
    >
      <span
        className={animateIn ? `${styles.echoIn} ${delay}` : styles.echoStatic}
        style={{ "--o": opacity } as CSSProperties}
      >
        <Lines lines={lines} />
      </span>
    </motion.span>
  );
}

export function EchoType({
  lines,
  tone,
  spread,
  animateIn = false,
  as: Tag = "h2",
  className,
}: EchoTypeProps) {
  return (
    <Tag
      className={`${styles.root} ${tone === "onViolet" ? styles.onViolet : styles.ink} ${className ?? ""}`}
    >
      {LAYERS.map((layer) => (
        <EchoLayer
          key={layer.step}
          {...layer}
          lines={lines}
          spread={spread}
          animateIn={animateIn}
        />
      ))}
      <span className={`${styles.solid} ${animateIn ? styles.solidIn : ""}`}>
        <Lines lines={lines} />
      </span>
    </Tag>
  );
}
