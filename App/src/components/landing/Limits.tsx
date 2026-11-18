"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "./Limits.module.css";

const TRUSTING = [
  "Reactive Network's validators and callback proxy to deliver the copy on time.",
  "Swap detection: one token out and one in through the same Uniswap pool, in the same transaction. Anything else is skipped, not copied.",
  "The list of supported token pairs, which we maintain.",
  "Your vault's gas tank: plain ETH you send it pays for each copy's callback.",
  "Native ETH swaps aren't copied yet. Trade WETH.",
  "The demo traders are our own scripted wallets on testnet.",
];

// The example trade the verdict line is checked against.
const EXAMPLE_SLIP = 1.8;

function PauseToggle() {
  const [on, setOn] = useState(true);
  const [pausing, setPausing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const toggle = () => {
    const next = !on;
    setOn(next);
    setPausing(!next);
    clearTimeout(timer.current);
    if (!next) timer.current = setTimeout(() => setPausing(false), 900);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
      className={`${styles.toggle} ${on ? styles.on : ""}`}
    >
      <span className={styles.track}>
        <span className={styles.knob} />
      </span>
      {on ? "Copying" : pausing ? "Pausing" : "Paused"}
    </button>
  );
}

export function Limits() {
  const [slip, setSlip] = useState("1.0");
  const [perTrade, setPerTrade] = useState("200");
  const [daily, setDaily] = useState("1000");

  const slipValue = Number(slip);
  const copied = slipValue >= EXAMPLE_SLIP;
  const prevent = (e: FormEvent) => e.preventDefault();

  return (
    <section id="limits" data-theme="dark" className={styles.section}>
      <div className={styles.inner}>
        <div className={styles.copy}>
          <h2 className={styles.headline}>Your vault. Your limits.</h2>
          <p className={styles.lead}>
            Your vault is yours alone. Only you can withdraw, at any time, even
            while paused. The only other thing that can touch it is a verified
            Reactive callback, inside the limits you set here. There is no admin
            key.
          </p>
          <div className={styles.trusting}>
            <h3 className={styles.trustingTitle}>What you&apos;re trusting</h3>
            <ul className={styles.list}>
              {TRUSTING.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <form onSubmit={prevent} className={styles.panel}>
          <div className={styles.panelHead}>
            <span className={styles.panelTitle}>Limits for 0x8f2a…41c9</span>
            <PauseToggle />
          </div>

          <div className={styles.field}>
            <div className={styles.slipHead}>
              <label htmlFor="slip" className={styles.label}>
                Max slippage
              </label>
              <span className={styles.figure}>{slipValue.toFixed(1)}%</span>
            </div>
            <input
              id="slip"
              type="range"
              min="0.1"
              max="3"
              step="0.1"
              value={slip}
              aria-valuetext={`${slipValue.toFixed(1)}%`}
              onChange={(e) => setSlip(e.target.value)}
              className={styles.range}
            />
            <p
              className={`${styles.verdict} ${copied ? "" : styles.skipped}`}
              aria-live="polite"
            >
              {copied
                ? "A trade that slips 1.8% would be copied."
                : "A trade that slips 1.8% would be skipped, and you would see why."}
            </p>
          </div>

          <div className={styles.amounts}>
            <div className={styles.amount}>
              <label htmlFor="pertrade" className={styles.label}>
                Per trade, up to
              </label>
              <input
                id="pertrade"
                type="text"
                inputMode="decimal"
                value={perTrade}
                onChange={(e) => setPerTrade(e.target.value)}
                className={styles.input}
              />
            </div>
            <div className={styles.amount}>
              <label htmlFor="daily" className={styles.label}>
                Per day, up to
              </label>
              <input
                id="daily"
                type="text"
                inputMode="decimal"
                value={daily}
                onChange={(e) => setDaily(e.target.value)}
                className={styles.input}
              />
            </div>
          </div>
          <p className={styles.help}>
            Amounts in USDC. Only tokens you allow are copied.
          </p>
          <button type="submit" className={`pill ${styles.save}`}>
            Save limits
          </button>
        </form>
      </div>
    </section>
  );
}
