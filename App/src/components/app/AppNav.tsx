"use client";

import { ConnectButton as RkConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { CHAIN_ID, CHAIN_NAME, MOCK } from "@/lib/contracts";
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

// MOCK is fixed at build time, so each picks one implementation for the whole app.
const NetworkPill = MOCK ? OnNetworkPill : ChainNetworkPill;

/** The account pill: raised fill, 40px, pill radius. */
export const ConnectButton = MOCK ? MockConnectButton : ChainConnectButton;

function OnNetworkPill() {
  return (
    <span className={`${styles.pill} ${styles.network}`}>
      <span className={styles.dot} style={{ background: "var(--gain)" }} />
      {CHAIN_NAME}
    </span>
  );
}

/** A connected wallet on another chain gets a switch button instead. */
function ChainNetworkPill() {
  const { status, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();
  if (status !== "connected" || chainId === CHAIN_ID) return <OnNetworkPill />;
  return (
    <button
      type="button"
      className={`${styles.pill} ${styles.network}`}
      disabled={isPending}
      onClick={() => switchChain({ chainId: CHAIN_ID })}
    >
      Switch to {CHAIN_NAME}
    </button>
  );
}

/** RainbowKit's ConnectButton.Custom, drawn as the same pill. */
function ChainConnectButton({ className }: { className?: string }) {
  const { vault } = useWallet();
  return (
    <RkConnectButton.Custom>
      {({ account, mounted, openConnectModal, openAccountModal }) => {
        if (!mounted || vault === undefined) {
          return <span className={styles.account} aria-hidden="true" style={{ width: 120 }} />;
        }
        if (!account) {
          return (
            <button
              type="button"
              className={`${styles.account} ${className ?? ""}`}
              onClick={openConnectModal}
            >
              Connect wallet
            </button>
          );
        }
        return (
          <button
            type="button"
            className={`${styles.account} ${className ?? ""}`}
            onClick={openAccountModal}
          >
            {shortAddress(account.address)}
          </button>
        );
      }}
    </RkConnectButton.Custom>
  );
}

/** Mock: connect/disconnect the test account. */
function MockConnectButton({ className }: { className?: string }) {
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
