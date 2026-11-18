"use client";

import { useRef } from "react";
import { useInView } from "motion/react";
import styles from "./LagCost.module.css";

// Bar lengths are placeholders (share of an 80 bps scale) until the lag-cost run is finished.
const SCALE = 80;
const BARS = [
  { name: "Reactrade, about 1 s", value: "[X] bps", share: 12, mine: true },
  { name: "Legacy reactive loop, 7 s", value: "[Y] bps", share: 31, mine: false },
  { name: "Copy bot, 10 s", value: "[Y] bps", share: 48, mine: false },
  { name: "Copy bot, 15 s", value: "[Y] bps", share: 71, mine: false },
];

export function LagCost() {
  const barsRef = useRef<HTMLDivElement>(null);
  // Draw once the section's top passes 80% of the viewport height.
  const drawn = useInView(barsRef, { once: true, margin: "0px 0px -20% 0px" });

  return (
    <section id="cost" className={styles.section}>
      <div className={styles.intro}>
        <h2 className={styles.headline}>Every second you lag costs you.</h2>
        <p className={styles.lead}>
          You always trade after them. The longer your echo, the further the
          price has moved, and you pay the difference. Copy bots that poll every
          few seconds make you pay it on every trade.
        </p>
      </div>

      <div ref={barsRef} className={styles.bars}>
        {BARS.map((bar, i) => (
          <div
            key={bar.name}
            className={`${styles.bar} ${bar.mine ? styles.mine : ""}`}
          >
            <div className={styles.barHead}>
              <span className={styles.barName}>{bar.name}</span>
              <span className={styles.barValue}>{bar.value}</span>
            </div>
            <div className={styles.track}>
              <div
                className={styles.fill}
                style={{
                  width: drawn ? `${(bar.share / SCALE) * 100}%` : "0%",
                  transitionDelay: `${i * 0.12}s`,
                }}
              />
            </div>
          </div>
        ))}
        <p className={styles.note}>
          Slippage against the trader&apos;s own fill, in basis points, on a
          simulated testnet market. Values and bar lengths are placeholders
          until the lag-cost run is finished.
        </p>
      </div>
    </section>
  );
}
