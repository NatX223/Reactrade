"use client";

/**
 * The copy feed for your vault.
 *
 * Mock: the sample rows from the design, plus a new trader swap every 7 s
 * that waits for its echo for the real lag, then lands. With wagmi this
 * becomes getLogs + watchContractEvent for CopyExecuted / CopySkipped on the
 * vault; the waiting row comes from the indexer's push of the trader's swap
 * and is replaced when the event with the same originTxHash arrives.
 */
import { useEffect, useRef, useState } from "react";
import { COPY_GAS_COST_WEI } from "@/lib/contracts";
import { useVaultFeedSeed } from "@/lib/data";
import { liveEcho, liveEchoDelay, liveSwap } from "@/lib/data/mock";
import type { FeedRow, VaultState } from "@/lib/data/types";
import { useWallet } from "@/lib/wallet";

const LIVE_EVERY_MS = 7000;
const SKIP_GAS_WEI = 60_000_000_000_000n; // a skip's callback still costs gas
const TANK_FLOOR_WEI = 2_000_000_000_000_000n; // keep the mock tank from emptying

export function useVaultFeed(vault: VaultState | null | undefined): FeedRow[] | undefined {
  const seed = useVaultFeedSeed();
  const { simulate } = useWallet();
  const [live, setLive] = useState<FeedRow[]>([]);

  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = !!vault?.paused;
  }, [vault?.paused]);

  const following = vault?.trader ?? null;

  useEffect(() => {
    if (!following) return;
    let tick = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const interval = setInterval(() => {
      const t = tick++;
      const waiting = liveSwap(t, Date.now());
      setLive((rows) => [waiting, ...rows].slice(0, 4));

      const timer = setTimeout(() => {
        timers.delete(timer);
        const echo = liveEcho(t, waiting, pausedRef.current);
        setLive((rows) => rows.map((r) => (r.id === waiting.id ? echo : r)));
        simulate((v) => {
          const cost = echo.status === "filled" ? COPY_GAS_COST_WEI : SKIP_GAS_WEI;
          const tank = v.tank - cost > TANK_FLOOR_WEI ? v.tank - cost : TANK_FLOOR_WEI;
          return {
            ...v,
            tank,
            lastCopyAt: echo.status === "filled" ? Date.now() : v.lastCopyAt,
          };
        });
      }, liveEchoDelay(t));
      timers.add(timer);
    }, LIVE_EVERY_MS);

    return () => {
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [following, simulate]);

  return seed && [...live, ...seed];
}
