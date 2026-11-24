"use client";

/**
 * Wallet and vault state for the app screens.
 *
 * Two implementations behind one context shape, chosen by MOCK (contracts.ts):
 * - MockWalletProvider (NEXT_PUBLIC_MOCK=1): a connected test account, an
 *   in-browser vault, and writes that resolve after a short delay so every
 *   pending state is visible.
 * - ChainWalletProvider (NEXT_PUBLIC_MOCK=0): wagmi reads of the factory and
 *   the account's vault on Base Sepolia, and real writes.
 * The screens only use the context shape below.
 */
import "@rainbow-me/rainbowkit/styles.css";
import {
  darkTheme,
  RainbowKitProvider,
  useConnectModal,
} from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  BaseError,
  ContractFunctionRevertedError,
  erc20Abi,
  UserRejectedRequestError,
  type Abi,
  type ContractFunctionArgs,
  type ContractFunctionName,
} from "viem";
import {
  useAccount,
  useBalance,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useReadContracts,
  useSendTransaction,
  useSwitchChain,
  useWriteContract,
  WagmiProvider,
} from "wagmi";
import { vaultAbi, vaultFactoryAbi } from "./abis";
import { CHAIN_ID, FACTORY, MOCK, MUSDC, WETH, ZERO_ADDRESS } from "./contracts";
import { useHydrated } from "./data";
import { MOCK_ACCOUNT, MOCK_VAULT, MOCK_VAULT_SEED } from "./data/mock";
import type { Address, Limits, TokenRule, TokenSymbol, VaultState } from "./data/types";
import { wagmiConfig } from "./wagmi";

/** Where a write is. "confirm" = waiting on the wallet, "pending" = mining. */
export type TxPhase = "idle" | "confirm" | "pending" | "success" | "error";

/**
 * The on-chain call behind a write. A contract call, or a plain ETH transfer
 * when there's no abi (the vault's receive() tops up the gas tank).
 * Build contract calls with txCall() so args are type-checked against the abi.
 */
export type TxCall =
  | {
      address: Address;
      abi: Abi;
      functionName: string;
      args?: readonly unknown[];
      value?: bigint;
    }
  | { address: Address; abi?: undefined; value: bigint };

type Writable = "nonpayable" | "payable";

/** A typed contract call for a TxStep. */
export function txCall<
  const abi extends Abi,
  fn extends ContractFunctionName<abi, Writable>,
>(c: {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, Writable, fn>;
  value?: bigint;
}): TxCall {
  return c as TxCall;
}

/** A readable reason for a failed write: the custom error's name when it reverted. */
export function txErrorMessage(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      return revert.data?.errorName ?? revert.reason ?? revert.shortMessage;
    }
    if (err.walk((e) => e instanceof UserRejectedRequestError)) {
      return "Rejected in your wallet";
    }
    return err.shortMessage;
  }
  return err instanceof Error ? err.message : String(err);
}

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
  /**
   * Runs a write through the confirm → pending phases. Mock: applies `apply`.
   * Chain: sends `call`, waits for the receipt, then refetches every read.
   */
  write: (
    apply: (v: VaultState | null) => VaultState | null,
    onPhase?: (p: TxPhase) => void,
    /** ETH leaving (negative) or reaching (positive) the wallet, in wei. */
    walletDelta?: bigint,
    call?: TxCall,
  ) => Promise<void>;
  /** Mock only: apply an on-chain event (a copy landing) with no transaction. No-op on chain. */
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

/** Mock or chain, fixed at build time by NEXT_PUBLIC_MOCK. */
export function WalletProvider({ children }: { children: ReactNode }) {
  return MOCK ? (
    <MockWalletProvider>{children}</MockWalletProvider>
  ) : (
    <ChainProviders>{children}</ChainProviders>
  );
}

function MockWalletProvider({ children }: { children: ReactNode }) {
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

/* ---------- Chain (wagmi) ---------- */

const REFETCH_MS = 10_000;
/** The public RPC is load-balanced; a second refetch catches a node that lagged the receipt. */
const SETTLE_REFETCH_MS = 2_000;

const rkTheme = darkTheme({
  accentColor: "var(--pollen)",
  accentColorForeground: "var(--on-pollen)",
  borderRadius: "large",
});

function ChainProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rkTheme} initialChain={CHAIN_ID} modalSize="compact">
          <ChainWalletProvider>{children}</ChainWalletProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

function ChainWalletProvider({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const { address: account, status, chainId } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { disconnect: wagmiDisconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const { sendTransactionAsync } = useSendTransaction();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const queryClient = useQueryClient();

  const connected = status === "connected" && !!account;
  // Between hydration and wagmi's reconnect, show skeletons rather than "Connect".
  const settling = !hydrated || status === "reconnecting" || status === "connecting";
  const poll = { refetchInterval: REFETCH_MS } as const;

  const vaultOf = useReadContract({
    chainId: CHAIN_ID,
    address: FACTORY,
    abi: vaultFactoryAbi,
    functionName: "vaultOf",
    args: [account ?? ZERO_ADDRESS],
    query: { enabled: connected, ...poll },
  });
  const vaultAddress =
    vaultOf.data && vaultOf.data !== ZERO_ADDRESS ? vaultOf.data : undefined;

  const v = { chainId: CHAIN_ID, address: vaultAddress ?? ZERO_ADDRESS, abi: vaultAbi } as const;
  const vaultReads = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...v, functionName: "trader" },
      { ...v, functionName: "paused" },
      { ...v, functionName: "limits" },
      { ...v, functionName: "lastCopyAt" },
      { ...v, functionName: "gasStatus" },
      { ...v, functionName: "tokenRule", args: [MUSDC] },
      { ...v, functionName: "tokenRule", args: [WETH] },
      { ...v, functionName: "spentToday", args: [MUSDC] },
      {
        chainId: CHAIN_ID,
        address: WETH,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [vaultAddress ?? ZERO_ADDRESS],
      },
      {
        chainId: CHAIN_ID,
        address: MUSDC,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [vaultAddress ?? ZERO_ADDRESS],
      },
    ],
    query: { enabled: !!vaultAddress, ...poll },
  });

  const f = { chainId: CHAIN_ID, address: FACTORY, abi: vaultFactoryAbi } as const;
  const grantReads = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...f, functionName: "grantEnabled" },
      { ...f, functionName: "hasClaimedGrant", args: [account ?? ZERO_ADDRESS] },
      { ...f, functionName: "gasGrant" },
      { ...f, functionName: "starterTokens" },
    ],
    query: { enabled: connected, ...poll },
  });
  const factoryEth = useBalance({ chainId: CHAIN_ID, address: FACTORY, query: poll });
  const walletBalance = useBalance({
    chainId: CHAIN_ID,
    address: account,
    query: { enabled: connected, ...poll },
  });

  const vault = useMemo<VaultState | null | undefined>(() => {
    if (settling) return undefined;
    if (!connected) return null;
    if (vaultOf.data === undefined) return undefined;
    if (!vaultAddress) return null;
    const d = vaultReads.data;
    if (!d) return undefined;
    const [trader, paused, limits, lastCopyAt, [tank, debt], usdcRule, wethRule, spentToday, weth, usdc] = d;
    return {
      address: vaultAddress,
      trader: trader === ZERO_ADDRESS ? null : trader,
      paused,
      limits: {
        sizeBps: limits.sizeBps,
        maxSlippageBps: limits.maxSlippageBps,
        cooldown: limits.cooldown,
      },
      rules: {
        mUSDC: { ...usdcRule },
        WETH: { ...wethRule },
      },
      // Contract stores block.timestamp (seconds); VaultState uses ms.
      lastCopyAt: Number(lastCopyAt) * 1000,
      tank,
      debt,
      balances: { WETH: weth, mUSDC: usdc },
      spentToday,
    };
  }, [settling, connected, vaultOf.data, vaultAddress, vaultReads.data]);

  const grant = useMemo<Grant | undefined>(() => {
    const g = grantReads.data;
    if (!g || factoryEth.data === undefined) return undefined;
    const [enabled, claimed, gas, starterUsdc] = g;
    return { willPay: enabled && !claimed && factoryEth.data.value >= gas, gas, starterUsdc };
  }, [grantReads.data, factoryEth.data]);

  const connect = useCallback(() => openConnectModal?.(), [openConnectModal]);
  const disconnect = useCallback(() => wagmiDisconnect(), [wagmiDisconnect]);

  const write = useCallback<WalletContextValue["write"]>(
    async (_apply, onPhase, _walletDelta, call) => {
      if (!call) throw new Error("This action has no on-chain call");
      if (!publicClient) throw new Error("No connection to Base Sepolia");
      onPhase?.("confirm");
      if (chainId !== CHAIN_ID) await switchChainAsync({ chainId: CHAIN_ID });
      const hash = call.abi
        ? await writeContractAsync({
            chainId: CHAIN_ID,
            address: call.address,
            abi: call.abi,
            functionName: call.functionName,
            args: call.args,
            value: call.value,
          } as Parameters<typeof writeContractAsync>[0])
        : await sendTransactionAsync({ chainId: CHAIN_ID, to: call.address, value: call.value });
      onPhase?.("pending");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      await queryClient.invalidateQueries();
      setTimeout(() => void queryClient.invalidateQueries(), SETTLE_REFETCH_MS);
      onPhase?.("success");
    },
    [publicClient, chainId, switchChainAsync, writeContractAsync, sendTransactionAsync, queryClient],
  );

  const simulate = useCallback<WalletContextValue["simulate"]>(() => {}, []);

  const value = useMemo<WalletContextValue>(
    () => ({
      connected,
      account: connected ? account : undefined,
      walletEth: connected ? walletBalance.data?.value : undefined,
      connect,
      disconnect,
      vault,
      grant,
      write,
      simulate,
    }),
    [connected, account, walletBalance.data, connect, disconnect, vault, grant, write, simulate],
  );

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
