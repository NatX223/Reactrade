"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { shortAddress } from "@/lib/format";
import { useWallet } from "@/lib/wallet";
import styles from "./AppNav.module.css";

export function AppNav({
  tab,
  extra,
}: {
  tab: "discover" | "vault";
  /** Extra pill before the network pill, e.g. the gas estimate on Your copy. */
  extra?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <nav aria-label="Main" className={styles.nav}>
        <Link href="/app" className={styles.wordmark}>
          <span aria-hidden="true" className={styles.wordmarkEcho}>
            Reactrade
          </span>
          <span className={styles.wordmarkSolid}>Reactrade</span>
        </Link>
        <div className={styles.tabs}>
          <Link
            href="/app"
            className={styles.tab}
            aria-current={tab === "discover" ? "page" : undefined}
          >
            Discover
          </Link>
          <Link
            href="/app/vault"
            className={styles.tab}
            aria-current={tab === "vault" ? "page" : undefined}
          >
            Your copy
          </Link>
        </div>
        <div className={styles.right}>
          {extra}
          <NetworkPill />
          <ConnectButton />
        </div>
      </nav>
    </header>
  );
}

export function GasPill({ children }: { children: ReactNode }) {
  return (
    <span className={`${styles.pill} ${styles.gasPill}`}>
      <span className={styles.dot} style={{ background: "var(--pollen)" }} />
      {children}
    </span>
  );
}

function NetworkPill() {
  // The mock wallet is always on Base Sepolia. With wagmi, a wrong chain
  // renders a button: "Switch to Base Sepolia", calling switchChain(84532).
  return (
    <span className={`${styles.pill} ${styles.network}`}>
      <span className={styles.dot} style={{ background: "var(--gain)" }} />
      Base Sepolia
    </span>
  );
}

/**
 * The account pill. Stands in for RainbowKit's ConnectButton.Custom with the
 * same look: raised fill, 40px, pill radius.
 */
export function ConnectButton({ className }: { className?: string }) {
  const { account, connect, disconnect, vault } = useWallet();
  if (vault === undefined) {
    return <span className={styles.account} aria-hidden="true" style={{ width: 120 }} />;
  }
  if (!account) {
    return (
      <button type="button" className={`${styles.account} ${className ?? ""}`} onClick={connect}>
        Connect wallet
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.account} ${className ?? ""}`}
      onClick={disconnect}
    >
      {shortAddress(account)}
    </button>
  );
}
