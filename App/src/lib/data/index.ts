"use client";

/**
 * Read hooks for indexer data (trader stats, swaps, echo times, leaderboard).
 *
 * MOCK IN EVERY MODE, including NEXT_PUBLIC_MOCK=0: trader stats, recent
 * swaps, the echo histogram, the leaderboard and the Results totals need the
 * indexer, which isn't built yet. These hooks don't read MOCK on purpose;
 * swap their bodies for the indexer API once it exists (same return types).
 * Only the connected user's vault and its feed come from the chain
 * (lib/wallet.tsx, components/app/vault/useVaultFeed.ts).
 *
 * They return `undefined` until the page is on the client, which renders the
 * skeletons and keeps the clock out of prerendering.
 */
import { useMemo, useSyncExternalStore } from "react";
import * as mock from "./mock";
import type { Address } from "./types";

/* A clock that ticks once a second while anything is listening. */
let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribeClock(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}
const clockSnapshot = () => (now ||= Date.now());
const serverZero = () => 0;
const noopSubscribe = () => () => {};

/** Current time, updated every second. 0 on the server. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, clockSnapshot, serverZero);
}

/* Mock data is generated relative to one fixed moment per page load. */
let anchor = 0;
const anchorSnapshot = () => (anchor ||= Date.now());

/** The page-load moment mock data is generated from. 0 on the server. */
export function useAnchor(): number {
  return useSyncExternalStore(noopSubscribe, anchorSnapshot, serverZero);
}

/** False during prerender and the first hydration pass. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function useDemoTraders() {
  const t0 = useAnchor();
  return useMemo(() => (t0 ? mock.demoTraders(t0) : undefined), [t0]);
}

export function useLeaderboard() {
  const t0 = useAnchor();
  return useMemo(() => (t0 ? mock.leaderboard(t0) : undefined), [t0]);
}

export function useTraderStats(address: Address) {
  const t0 = useAnchor();
  return useMemo(() => (t0 ? mock.traderStats(address, t0) : undefined), [address, t0]);
}

export function useTraderSwaps(address: Address) {
  const t0 = useAnchor();
  return useMemo(() => (t0 ? mock.traderSwaps(address, t0) : undefined), [address, t0]);
}

export function useEchoHistogram(address: Address) {
  const t0 = useAnchor();
  return useMemo(() => (t0 && address ? mock.echoHistogram() : undefined), [address, t0]);
}

export function useVaultFeedSeed() {
  const t0 = useAnchor();
  return useMemo(() => (t0 ? mock.vaultFeed(t0) : undefined), [t0]);
}

export { traderProfile } from "./mock";
