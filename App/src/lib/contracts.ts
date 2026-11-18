import type { Address, TokenSymbol } from "./data/types";
import { isAddress } from "./format";

/** Base Sepolia only. */
export const CHAIN_ID = 84532;
export const EXPLORER = "https://sepolia.basescan.org";

/** Mock data layer on unless explicitly turned off. */
export const MOCK = process.env.NEXT_PUBLIC_MOCK !== "0";

const env = (v: string | undefined): Address | undefined =>
  v && isAddress(v) ? v : undefined;

export const FACTORY = env(process.env.NEXT_PUBLIC_FACTORY);
export const MUSDC = env(process.env.NEXT_PUBLIC_MUSDC);
export const WETH =
  env(process.env.NEXT_PUBLIC_WETH) ?? "0x4200000000000000000000000000000000000006";

export const TOKEN_ADDRESS: Partial<Record<TokenSymbol, Address>> = {
  WETH,
  mUSDC: MUSDC,
};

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
