/**
 * Sample data from the designs, shaped like the indexer will return it.
 * Every function takes `now` so relative times stay consistent and nothing
 * reads the clock during prerendering.
 */
import { DEMO_TRADERS, demoTraderFor } from "../contracts";
import { shortAddress } from "../format";
import type {
  Address,
  EchoHistogram,
  FeedRow,
  Hash,
  LeaderboardRow,
  SkipReasonKey,
  SwapWithEchoes,
  TokenSymbol,
  TraderProfile,
  TraderStats,
  TraderTone,
  VaultResults,
} from "./types";

const WETH = (v: string) => units(v, 18);
const USDC = (v: string) => units(v, 6);

function units(v: string, decimals: number): bigint {
  const [i, f = ""] = v.split(".");
  return BigInt(i + f.padEnd(decimals, "0"));
}

/** Deterministic fake tx hashes, so links are stable between renders. */
export function fakeHash(seed: string): Hash {
  let h = 0x811c9dc5;
  let out = "";
  for (let round = 0; out.length < 64; round++) {
    for (const c of seed + round) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return `0x${out.slice(0, 64)}`;
}

const DEMO_COPY: Record<string, { tone: TraderTone; blurb: string }> = {
  Steady: {
    tone: "ink",
    blurb: "Small buys and sells of WETH, spaced out. Good for a calm first test.",
  },
  Swing: {
    tone: "pollen",
    blurb: "Rotates between WETH and mUSDC in medium sizes. The default pick.",
  },
  Scalper: {
    tone: "echo",
    blurb: "Many quick trades. Shows cooldowns and daily caps doing their job.",
  },
};

export function traderProfile(address: Address): TraderProfile {
  const demo = demoTraderFor(address);
  if (!demo) {
    return { address, name: shortAddress(address), demo: false, tone: "muted" };
  }
  const copy = DEMO_COPY[demo.name];
  return {
    address: demo.address,
    name: demo.name,
    demo: true,
    tone: copy?.tone ?? "ink",
    blurb: copy?.blurb,
  };
}

type StatSeed = Omit<TraderStats, "address" | "lastSwapAt"> & { lastSwapAgo: number };

const STATS_BY_NAME: Record<string, StatSeed> = {
  Steady: {
    peopleCopying: 14,
    copiesMade: 612,
    medianEchoMs: 1300,
    swapsLastDay: 288,
    swapsLast7Days: 1990,
    intervalSeconds: 300,
    lastSwapAgo: 120_000,
    tokens: ["WETH", "mUSDC"],
  },
  Swing: {
    peopleCopying: 22,
    copiesMade: 1284,
    medianEchoMs: 1200,
    swapsLastDay: 473,
    swapsLast7Days: 3310,
    intervalSeconds: 180,
    lastSwapAgo: 40_000,
    tokens: ["WETH", "mUSDC"],
  },
  Scalper: {
    peopleCopying: 9,
    copiesMade: 2019,
    medianEchoMs: 1400,
    swapsLastDay: 1402,
    swapsLast7Days: 9810,
    intervalSeconds: 60,
    lastSwapAgo: 12_000,
    tokens: ["WETH", "mUSDC"],
  },
};

const OTHER_STATS: Record<string, StatSeed> = {
  "0x9f4e61b03d7ac829e5f104b6a73d2c9e81f5c2d8": {
    peopleCopying: 11,
    copiesMade: 203,
    medianEchoMs: 1300,
    swapsLastDay: 14,
    swapsLast7Days: 96,
    intervalSeconds: 6000,
    lastSwapAgo: 18 * 60_000,
    tokens: ["WETH", "mUSDC"],
  },
  "0x41bb07e39c5ad2f86b14e03c7a95f1d24e6b8a60": {
    peopleCopying: 4,
    copiesMade: 57,
    medianEchoMs: 1500,
    swapsLastDay: 6,
    swapsLast7Days: 41,
    intervalSeconds: 14400,
    lastSwapAgo: 3_600_000,
    tokens: ["WETH", "mUSDC"],
  },
};

/** Any other pasted wallet. */
const UNKNOWN_STATS: StatSeed = {
  peopleCopying: 2,
  copiesMade: 31,
  medianEchoMs: 1300,
  swapsLastDay: 9,
  swapsLast7Days: 58,
  intervalSeconds: 9600,
  lastSwapAgo: 25 * 60_000,
  tokens: ["WETH", "mUSDC"],
};

export function traderStats(address: Address, now: number): TraderStats {
  const demo = demoTraderFor(address);
  const seed =
    (demo && STATS_BY_NAME[demo.name]) ??
    OTHER_STATS[address.toLowerCase()] ??
    UNKNOWN_STATS;
  const { lastSwapAgo, ...rest } = seed;
  return { ...rest, address, lastSwapAt: now - lastSwapAgo };
}

export function demoTraders(now: number) {
  return DEMO_TRADERS.map((t) => ({
    profile: traderProfile(t.address),
    stats: traderStats(t.address, now),
  }));
}

export function leaderboard(now: number): LeaderboardRow[] {
  const order: Address[] = [
    ...DEMO_TRADERS.map((t) => t.address),
    ...(Object.keys(OTHER_STATS) as Address[]),
  ];
  return order
    .map((address) => traderStats(address, now))
    .sort((a, b) => b.peopleCopying - a.peopleCopying)
    .map((s, i) => ({
      rank: i + 1,
      address: s.address,
      peopleCopying: s.peopleCopying,
      copiesMade: s.copiesMade,
      medianEchoMs: s.medianEchoMs,
      lastSwapAt: s.lastSwapAt,
    }));
}

/** Seconds before the latest swap, then every ~3 minutes. */
const SWAP_SEEDS: [string, string, string, string, number, number, number, SwapWithEchoes["skipReason"]?][] = [
  ["WETH", "0.30", "mUSDC", "861", 1200, 22, 0],
  ["mUSDC", "1200", "WETH", "0.42", 1300, 21, 1, "DailyCap"],
  ["WETH", "0.25", "mUSDC", "716", 1100, 21, 0],
  ["mUSDC", "900", "WETH", "0.31", 1500, 20, 2, "Slippage"],
  ["WETH", "0.40", "mUSDC", "1146", 1200, 20, 0],
  ["mUSDC", "1500", "WETH", "0.52", 1400, 19, 1, "Cooldown"],
];

const amountOf = (sym: string, v: string) => (sym === "WETH" ? WETH(v) : USDC(v));

export function traderSwaps(address: Address, now: number): SwapWithEchoes[] {
  const { lastSwapAt, intervalSeconds } = traderStats(address, now);
  return SWAP_SEEDS.map(([tin, ain, tout, aout, echo, copied, skipped, reason], i) => ({
    originTxHash: fakeHash(`${address}-${i}`),
    at: lastSwapAt - i * intervalSeconds * 1000 - (i * 7919) % 9000,
    tokenIn: tin as SwapWithEchoes["tokenIn"],
    tokenOut: tout as SwapWithEchoes["tokenOut"],
    amountIn: amountOf(tin, ain),
    amountOut: amountOf(tout, aout),
    medianEchoMs: echo,
    copiedBy: copied,
    skipped,
    skipReason: reason,
  }));
}

export function echoHistogram(): EchoHistogram {
  return {
    sample: 200,
    binStartMs: 800,
    binWidthMs: 1600 / 12,
    bins: [4, 10, 26, 58, 92, 100, 64, 30, 14, 6, 3, 2],
    medianMs: 1200,
    p90Ms: 1600,
    slowestMs: 2300,
  };
}

/* ---------- Your vault ---------- */

export const MOCK_ACCOUNT: Address = "0x71C29b4ed03a6f81c5e72a94b0d63e18f7c53f2A";
export const MOCK_VAULT: Address = "0xc4e83a6f1d92b7e05c4a8f13d6b92e70a5c191a2";

/** Balances a freshly seeded mock vault shows, from the Activity design. */
export const MOCK_VAULT_SEED = {
  balances: { WETH: WETH("0.1247"), mUSDC: USDC("742.60") },
  tank: WETH("0.0118"),
  spentToday: USDC("420"),
};

export const MOCK_RESULTS_BASE: VaultResults = {
  copies: 19,
  skipped: 3,
  medianEchoMs: 1200,
  avgSlippageBps: 20,
};

type FeedSeed = {
  ago: number;
  tin: "WETH" | "mUSDC";
  ain: string;
  tout: "WETH" | "mUSDC";
  aout: string;
  echoMs: number;
} & (
  | { yin: string; yout: string }
  | {
      skip: {
        reason: SkipReasonKey;
        observedSlippageBps?: number;
        secondsLeft?: number;
        token?: TokenSymbol;
      };
    }
);

const FEED_SEEDS: FeedSeed[] = [
  { ago: 40_000, tin: "WETH", ain: "0.30", tout: "mUSDC", aout: "861", echoMs: 1200, yin: "0.030", yout: "85.93" },
  { ago: 225_000, tin: "mUSDC", ain: "1200", tout: "WETH", aout: "0.42", echoMs: 1300, yin: "120", yout: "0.04192" },
  { ago: 401_000, tin: "WETH", ain: "0.25", tout: "mUSDC", aout: "716", echoMs: 1100, yin: "0.025", yout: "71.53" },
  {
    ago: 588_000,
    tin: "mUSDC",
    ain: "900",
    tout: "WETH",
    aout: "0.31",
    echoMs: 1500,
    skip: { reason: "Slippage", observedSlippageBps: 140 },
  },
  { ago: 765_000, tin: "WETH", ain: "0.40", tout: "mUSDC", aout: "1146", echoMs: 1200, yin: "0.040", yout: "114.4" },
];

function feedRow(seed: FeedSeed, at: number, id: string): FeedRow {
  const base = {
    id,
    originTxHash: fakeHash(`origin-${id}`),
    at,
    tokenIn: seed.tin,
    tokenOut: seed.tout,
    traderAmountIn: amountOf(seed.tin, seed.ain),
    traderAmountOut: amountOf(seed.tout, seed.aout),
  };
  if ("yin" in seed) {
    return {
      ...base,
      status: "filled",
      amountIn: amountOf(seed.tin, seed.yin),
      amountOut: amountOf(seed.tout, seed.yout),
      echoMs: seed.echoMs,
      txHash: fakeHash(`copy-${id}`),
    };
  }
  return {
    ...base,
    status: "skipped",
    reason: seed.skip.reason,
    observedSlippageBps: seed.skip.observedSlippageBps,
    secondsLeft: seed.skip.secondsLeft,
    token: seed.skip.token,
    echoMs: seed.echoMs,
    txHash: fakeHash(`copy-${id}`),
  };
}

export function vaultFeed(now: number): FeedRow[] {
  return FEED_SEEDS.map((s, i) => feedRow(s, now - s.ago, `seed-${i}`));
}

/** What the live mock emits, in turn, every few seconds. */
const LIVE_SEEDS: FeedSeed[] = [
  { ago: 0, tin: "WETH", ain: "0.28", tout: "mUSDC", aout: "804", echoMs: 1200, yin: "0.028", yout: "80.32" },
  { ago: 0, tin: "mUSDC", ain: "700", tout: "WETH", aout: "0.24", echoMs: 1300, yin: "70", yout: "0.02395" },
  {
    ago: 0,
    tin: "WETH",
    ain: "0.35",
    tout: "mUSDC",
    aout: "1004",
    echoMs: 1100,
    skip: { reason: "Cooldown", secondsLeft: 22 },
  },
];

/** The trader's swap, before the echo lands. */
export function liveSwap(tick: number, now: number): FeedRow {
  const seed = LIVE_SEEDS[tick % LIVE_SEEDS.length];
  const row = feedRow(seed, now, `live-${tick}-${now}`);
  return {
    id: row.id,
    originTxHash: row.originTxHash,
    at: row.at,
    tokenIn: row.tokenIn,
    tokenOut: row.tokenOut,
    traderAmountIn: row.traderAmountIn,
    traderAmountOut: row.traderAmountOut,
    status: "waiting",
    fresh: true,
  };
}

/** The echo for a waiting row: the CopyExecuted or CopySkipped that answers it. */
export function liveEcho(tick: number, waiting: FeedRow, paused: boolean): FeedRow {
  const seed = LIVE_SEEDS[tick % LIVE_SEEDS.length];
  const full = feedRow(seed, waiting.at, waiting.id);
  if (paused) {
    return {
      ...waiting,
      status: "skipped",
      reason: "Paused",
      echoMs: seed.echoMs,
      txHash: fakeHash(`copy-${waiting.id}`),
    };
  }
  return { ...full, originTxHash: waiting.originTxHash, fresh: true };
}

export function liveEchoDelay(tick: number): number {
  return LIVE_SEEDS[tick % LIVE_SEEDS.length].echoMs;
}
