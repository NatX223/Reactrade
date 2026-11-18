"use client";

import { useCallback, useState } from "react";
import type { VaultState } from "@/lib/data/types";
import { useWallet, type TxPhase } from "@/lib/wallet";

/** One contract write: how it changes the vault, and ETH in or out of the wallet. */
export type TxStep = {
  apply: (v: VaultState | null) => VaultState | null;
  walletDelta?: bigint;
};

/**
 * Runs one or more writes in order and tracks where they are, so every button
 * can show its pending, success and error state.
 */
export function useTx() {
  const { write } = useWallet();
  const [phase, setPhase] = useState<TxPhase>("idle");
  const [step, setStep] = useState<{ i: number; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (steps: TxStep[]): Promise<boolean> => {
      setError(null);
      try {
        for (let i = 0; i < steps.length; i++) {
          setStep(steps.length > 1 ? { i: i + 1, n: steps.length } : null);
          await write(steps[i].apply, setPhase, steps[i].walletDelta ?? 0n);
        }
        setStep(null);
        return true;
      } catch (err) {
        setPhase("error");
        setStep(null);
        setError(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [write],
  );

  const busy = phase === "confirm" || phase === "pending";

  /** Button text for the current phase. */
  const label = (idle: string, pending: string) => {
    if (!busy) return idle;
    if (step) return `Step ${step.i} of ${step.n}`;
    return phase === "confirm" ? "Confirm in your wallet" : pending;
  };

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
    setStep(null);
  }, []);

  return { phase, busy, error, run, label, reset };
}
