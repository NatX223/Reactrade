"use client";

import { useRef } from "react";
import Form from "next/form";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { EchoType } from "./EchoType";
import { clamp01, useElementProgress } from "./useElementProgress";
import styles from "./Hero.module.css";

// p: how far the hero has scrolled past, 0 → 1 over 75% of its height.
const heroProgress = (rect: DOMRect) => clamp01(-rect.top / (rect.height * 0.75));

export function Hero() {
  // Measure an unshifted wrapper so the parallax doesn't feed back into p.
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const p = useElementProgress(ref, heroProgress);

  const opacity = useTransform(p, (v) => 1 - 0.9 * v);
  const y = useTransform(p, (v) => -80 * v);
  const spread = useTransform(p, (v) => 1 + 5 * v);
  const still = useMotionValue(1);

  return (
    <div ref={ref}>
      <motion.section
        id="top"
        className={styles.hero}
        style={{ opacity, y: reduceMotion ? 0 : y }}
      >
        <EchoType
          as="h1"
          lines={["Copy any", "wallet."]}
          tone="ink"
          spread={reduceMotion ? still : spread}
          animateIn
          className={styles.headline}
        />

        <div className={styles.grid}>
          <div className={styles.intro}>
            <p className={styles.lead}>
              Paste a trader&apos;s address. Their swaps are copied into your own
              vault, inside limits you set. No bot to keep running, no shared
              pool, and they never have to sign up.
            </p>
            <Form action="/app" className={styles.form}>
              <label htmlFor="wallet" className="sr-only">
                Wallet address to copy
              </label>
              <input
                id="wallet"
                name="wallet"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste any wallet address"
                className={styles.input}
              />
              <button type="submit" className={`pill ${styles.follow}`}>
                Follow wallet
              </button>
            </Form>
          </div>

          <div className={styles.timeline}>
            <div className={styles.row}>
              <span className={styles.muted}>Their swap</span>
              <span className={styles.time}>14:02:11.0</span>
            </div>
            <div className={`${styles.row} ${styles.yours}`}>
              <span>Your copy</span>
              <span className={styles.time}>14:02:12.3, 1.3 seconds later</span>
            </div>
            <span className={styles.note}>
              An example run on Base Sepolia testnet.
            </span>
          </div>
        </div>
      </motion.section>
    </div>
  );
}
