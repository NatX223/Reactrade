"use client";

import { useRef } from "react";
import Link from "next/link";
import { useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { EchoType } from "./EchoType";
import { clamp01, useElementProgress } from "./useElementProgress";
import styles from "./ClosingCta.module.css";

// c: 0 → 1 as the section scrolls into view.
const ctaProgress = (rect: DOMRect, vh: number) => clamp01(1 - rect.top / vh);

export function ClosingCta() {
  const ref = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const c = useElementProgress(ref, ctaProgress);
  // The echoes pull together as you arrive.
  const spread = useTransform(c, (v) => 1 + 6 * (1 - v));
  const still = useMotionValue(1);

  return (
    <section id="cta" ref={ref} className={styles.section} data-ground="echo">
      <div className={styles.inner}>
        <EchoType
          lines={["Be the closest", "echo."]}
          tone="onViolet"
          spread={reduceMotion ? still : spread}
          className={styles.headline}
        />
        <div className={styles.actions}>
          <Link href="/app" className={`pill ${styles.primary}`}>
            Paste a wallet
          </Link>
          <a href="#cta" className={`pill ${styles.secondary}`}>
            Watch the demo [LINK]
          </a>
        </div>
      </div>
    </section>
  );
}
