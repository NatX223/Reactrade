import type { Address, TokenSymbol } from "./data/types";
import { isAddress } from "./format";

/** Base Sepolia only. */
export const CHAIN_ID = 84532;
export const CHAIN_NAME = "Base Sepolia";
export const EXPLORER = "https://sepolia.basescan.org";
/** Public RPC. Its eth_getLogs accepts at most LOGS_MAX_RANGE blocks per call. */
export const RPC_URL = "https://sepolia.base.org";
export const LOGS_MAX_RANGE = 200n;
/** Base Sepolia makes a block every 200 ms. */
export const BLOCK_MS = 200;

/** Mock data layer on unless explicitly turned off. */
export const MOCK = process.env.NEXT_PUBLIC_MOCK !== "0";

/** WalletConnect Cloud project id. Without it, only injected wallets are offered. */
export const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? "";

// NEXT_PUBLIC_* must be read with the literal name so Next inlines them.
const env = (v: string | undefined): Address | undefined =>
  v && isAddress(v) ? v : undefined;

export const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

const factoryEnv = env(process.env.NEXT_PUBLIC_FACTORY);
const musdcEnv = env(process.env.NEXT_PUBLIC_MUSDC);

if (!MOCK && (!factoryEnv || !musdcEnv)) {
  throw new Error(
    "NEXT_PUBLIC_MOCK=0 needs NEXT_PUBLIC_FACTORY and NEXT_PUBLIC_MUSDC (see .env.example).",
  );
}

/** Zero address in mock mode, where nothing reads them. */
export const FACTORY: Address = factoryEnv ?? ZERO_ADDRESS;
export const MUSDC: Address = musdcEnv ?? ZERO_ADDRESS;
export const WETH: Address =
  env(process.env.NEXT_PUBLIC_WETH) ?? "0x4200000000000000000000000000000000000006";

export const TOKEN_ADDRESS: Record<TokenSymbol, Address> = {
  WETH,
  mUSDC: MUSDC,
};

/** WETH or mUSDC for a token address; undefined for anything else. */
export function tokenSymbol(address: string): TokenSymbol | undefined {
  const a = address.toLowerCase();
  if (a === WETH.toLowerCase()) return "WETH";
  if (a === MUSDC.toLowerCase()) return "mUSDC";
  return undefined;
}

/** Estimated callback cost per copy. Tune after the first testnet runs. */
export const COPY_GAS_COST_ETH = 0.00008;
export const COPY_GAS_COST_WEI = 80_000_000_000_000n;

/** Tank size that fills the gas bar. */
export const TANK_BAR_FULL_WEI = 30_000_000_000_000_000n;

/** Below this many copies left, the tank bar turns loss. */
export const LOW_TANK_COPIES = 20;

/**
 * The setup form only asks for caps in mUSDC. WETH caps are derived from a
 * fixed reference price: WETH cap = mUSDC cap ÷ this.
 */
export const WETH_PER_USDC_REFERENCE = 3000n;

/** Mock fallbacks, used until NEXT_PUBLIC_DEMO_TRADERS is set. */
const MOCK_DEMO_TRADERS: { name: string; address: Address }[] = [
  { name: "Steady", address: "0x5e1a7c3d92b04f8e61a5d7c20b9e3f4a8c1d09bc" },
  { name: "Swing", address: "0x3b9c4f02a8d1e6c75b3a90f1d24e8c6b7a1fe104" },
  { name: "Scalper", address: "0xa07d2e91c4b85f03d6a719e2b84c0f5d3a6e7f31" },
];

function parseDemoTraders(raw: string | undefined) {
  if (!raw) return MOCK_DEMO_TRADERS;
  const list = raw
    .split(",")
    .map((pair) => {
      const [name, address] = pair.split(":").map((s) => s.trim());
      return name && address && isAddress(address) ? { name, address } : null;
    })
    .filter((x): x is { name: string; address: Address } => x !== null);
  return list.length ? list : MOCK_DEMO_TRADERS;
}

export const DEMO_TRADERS = parseDemoTraders(process.env.NEXT_PUBLIC_DEMO_TRADERS);

export function demoTraderFor(address: string) {
  const a = address.toLowerCase();
  return DEMO_TRADERS.find((t) => t.address.toLowerCase() === a);
}
