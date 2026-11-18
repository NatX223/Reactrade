"use client";

/**
 * Wallet and vault state for the app screens.
 *
 * This is the mock implementation (NEXT_PUBLIC_MOCK=1): a connected test
 * account, an in-browser vault, and writes that resolve after a short delay so
 * every pending state is visible. The real implementation replaces the body of
 * this provider with wagmi reads and writes; the screens only use the context
 * shape below.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MOCK_ACCOUNT, MOCK_VAULT, MOCK_VAULT_SEED } from "./data/mock";
import type { Address, Limits, TokenRule, TokenSymbol, VaultState } from "./data/types";

/** Where a write is. "confirm" = waiting on the wallet, "pending" = mining. */
export type TxPhase = "idle" | "confirm" | "pending" | "success" | "error";

export type Grant = {
  /** True only when every check says the grant will pay. */
  willPay: boolean;
  gas: bigint;
  starterUsdc: bigint;
};

type WalletContextValue = {
  connected: boolean;
  account: Address | undefined;
  walletEth: bigint | undefined;
  connect: () => void;
  disconnect: () => void;
  /** undefined while loading, null when the account has no vault. */
  vault: VaultState | null | undefined;
  grant: Grant | undefined;
  /** Runs a write through the confirm → pending phases, then applies it. */
  write: (
    apply: (v: VaultState | null) => VaultState | null,
    onPhase?: (p: TxPhase) => void,
    /** ETH leaving (negative) or reaching (positive) the wallet, in wei. */
    walletDelta?: bigint,
  ) => Promise<void>;
  /** Mock only: apply an on-chain event (a copy landing) with no transaction. */
  simulate: (apply: (v: VaultState) => VaultState) => void;
};

const WalletContext = createContext<WalletContextValue | null>(null);

const STORAGE_KEY = "reactrade.mock.v1";
const GAS_GRANT = 3_000_000_000_000_000n; // 0.003 ETH
const STARTER_USDC = 1_000_000_000n; // 1,000 mUSDC
const WALLET_ETH = 248_000_000_000_000_000n; // 0.248 ETH

type Persisted = {
  connected: boolean;
  vault: VaultState | null;
  grantClaimed: boolean;
  walletEth: bigint;
};

const INITIAL: Persisted = {
  connected: true,
  vault: null,
  grantClaimed: false,
  walletEth: WALLET_ETH,
};

const toJson = (p: Persisted) =>
  JSON.stringify(p, (_k, v) => (typeof v === "bigint" ? `${v}n` : v));
const fromJson = (s: string): Persisted =>
  JSON.parse(s, (_k, v) => (typeof v === "string" && /^-?\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v));

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...INITIAL, ...fromJson(raw) } : INITIAL;
  } catch {
    return INITIAL;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function WalletProvider({ children }: { children: ReactNode }) {
  // null until loaded on the client: screens show skeletons meanwhile.
  const [state, setState] = useState<Persisted | null>(null);

  useEffect(() => {
    // Browser storage only exists after mount; this is the load, not a sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(load());
  }, []);

  useEffect(() => {
    if (!state) return;
    try {
      localStorage.setItem(STORAGE_KEY, toJson(state));
    } catch {
      /* storage blocked: state lives for this page only */
    }
  }, [state]);

  const connect = useCallback(() => setState((s) => s && { ...s, connected: true }), []);
  const disconnect = useCallback(() => setState((s) => s && { ...s, connected: false }), []);

  const write = useCallback<WalletContextValue["write"]>(async (apply, onPhase, walletDelta = 0n) => {
    onPhase?.("confirm");
    await wait(900);
    onPhase?.("pending");
    await wait(1300);
    setState((s) => {
      if (!s) return s;
      const before = s.vault;
      const vault = apply(before);
      // Creating a vault pays the starter grant once.
      const grantClaimed = s.grantClaimed || (!before && !!vault);
      return { ...s, vault, grantClaimed, walletEth: s.walletEth + walletDelta };
    });
    onPhase?.("success");
  }, []);

  const simulate = useCallback<WalletContextValue["simulate"]>(
    (apply) => setState((s) => (s?.vault ? { ...s, vault: apply(s.vault) } : s)),
    [],
  );

  const value = useMemo<WalletContextValue>(() => {
    const connected = !!state?.connected;
    return {
      connected,
      account: connected ? MOCK_ACCOUNT : undefined,
      walletEth: state && connected ? state.walletEth : undefined,
      connect,
      disconnect,
      vault: state ? (connected ? state.vault : null) : undefined,
      grant: state
        ? { willPay: !state.grantClaimed, gas: GAS_GRANT, starterUsdc: STARTER_USDC }
        : undefined,
      write,
      simulate,
    };
  }, [state, connect, disconnect, write, simulate]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet needs <WalletProvider>");
  return ctx;
}

/** A new mock vault: the design's sample balances plus what the form chose. */
export function mockCreateVault(args: {
  trader: Address;
  limits: Limits;
  rules: Record<TokenSymbol, TokenRule>;
}): VaultState {
  return {
    address: MOCK_VAULT,
    trader: args.trader,
    paused: false,
    limits: args.limits,
    rules: args.rules,
    lastCopyAt: 0,
    tank: MOCK_VAULT_SEED.tank,
    debt: 0n,
    balances: { ...MOCK_VAULT_SEED.balances },
    spentToday: MOCK_VAULT_SEED.spentToday,
  };
}
