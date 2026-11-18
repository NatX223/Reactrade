/**
 * Shapes shared by the mock layer and the future indexer API.
 * Amounts are raw token units (bigint); format them with lib/format.
 * Times are unix milliseconds. Echo times are wall-clock differences
 * measured by the indexer, never derived from block timestamps.
 */

export type Address = `0x${string}`;
export type Hash = `0x${string}`;

export type TokenSymbol = "WETH" | "mUSDC";

export const TOKEN_DECIMALS: Record<TokenSymbol, number> = {
  WETH: 18,
  mUSDC: 6,
};

/** Which disc colour a trader gets. Token names, resolved in CSS. */
export type TraderTone = "ink" | "pollen" | "echo" | "muted";

export type TraderProfile = {
  address: Address;
  /** Demo name, or the shortened address. */
  name: string;
  demo: boolean;
  tone: TraderTone;
  /** One-line description, demo traders only. */
  blurb?: string;
};

export type TraderStats = {
  address: Address;
  peopleCopying: number;
  copiesMade: number;
  medianEchoMs: number;
  swapsLastDay: number;
  swapsLast7Days: number;
  /** Typical gap between their swaps. */
  intervalSeconds: number;
  lastSwapAt: number;
  tokens: TokenSymbol[];
};

export type SkipReasonKey =
  | "Paused"
  | "NotFollowing"
  | "TokenNotAllowed"
  | "NoPool"
  | "NotASwap"
  | "Cooldown"
  | "ZeroSize"
  | "PerTradeCap"
  | "DailyCap"
  | "InsufficientBalance"
  | "Slippage"
  | "SwapFailed";

/** SkipReason enum order from ReactradeTypes.sol, 1-based. */
export const SKIP_REASONS: SkipReasonKey[] = [
  "Paused",
  "NotFollowing",
  "TokenNotAllowed",
  "NoPool",
  "NotASwap",
  "Cooldown",
  "ZeroSize",
  "PerTradeCap",
  "DailyCap",
  "InsufficientBalance",
  "Slippage",
  "SwapFailed",
];

/** Short labels for aggregated skip counts on the Trader screen. */
export const SKIP_REASON_SHORT: Record<SkipReasonKey, string> = {
  Paused: "paused",
  NotFollowing: "not following",
  TokenNotAllowed: "token not allowed",
  NoPool: "pair not supported",
  NotASwap: "not a swap",
  Cooldown: "cooldown",
  ZeroSize: "too small",
  PerTradeCap: "per-trade limit",
  DailyCap: "daily cap",
  InsufficientBalance: "balance",
  Slippage: "slippage",
  SwapFailed: "swap failed",
};

export type SwapWithEchoes = {
  originTxHash: Hash;
  at: number;
  tokenIn: TokenSymbol;
  tokenOut: TokenSymbol;
  amountIn: bigint;
  amountOut: bigint;
  /** Median echo across the vaults that copied it. */
  medianEchoMs: number;
  copiedBy: number;
  skipped: number;
  /** Most common skip reason, when skipped > 0. */
  skipReason?: SkipReasonKey;
};

export type LeaderboardRow = {
  rank: number;
  address: Address;
  peopleCopying: number;
  copiesMade: number;
  medianEchoMs: number;
  lastSwapAt: number;
};

export type EchoHistogram = {
  /** Number of copies the histogram covers. */
  sample: number;
  binStartMs: number;
  binWidthMs: number;
  /** Relative heights, 0–100. */
  bins: number[];
  medianMs: number;
  p90Ms: number;
  slowestMs: number;
};

/* ---------- Your vault ---------- */

export type Limits = {
  sizeBps: number;
  maxSlippageBps: number;
  cooldown: number;
};

export type TokenRule = {
  allowed: boolean;
  maxPerTrade: bigint;
  maxPerDay: bigint;
};

export type VaultState = {
  address: Address;
  trader: Address | null;
  paused: boolean;
  limits: Limits;
  rules: Record<TokenSymbol, TokenRule>;
  lastCopyAt: number;
  /** Gas tank, in wei. */
  tank: bigint;
  /** What the tank owes the Reactive proxy, in wei. */
  debt: bigint;
  balances: Record<TokenSymbol, bigint>;
  spentToday: bigint;
};

type FeedBase = {
  id: string;
  originTxHash: Hash;
  at: number;
  tokenIn: TokenSymbol;
  tokenOut: TokenSymbol;
  traderAmountIn: bigint;
  traderAmountOut: bigint;
  /** True for rows that arrived while the page was open. */
  fresh?: boolean;
};

export type FeedRow =
  | (FeedBase & { status: "waiting" })
  | (FeedBase & {
      status: "filled";
      amountIn: bigint;
      amountOut: bigint;
      echoMs: number;
      txHash: Hash;
    })
  | (FeedBase & {
      status: "skipped";
      reason: SkipReasonKey;
      echoMs: number;
      txHash: Hash;
      /** Indexer extras that make the note more specific. */
      observedSlippageBps?: number;
      secondsLeft?: number;
      token?: TokenSymbol;
    });

export type VaultResults = {
  copies: number;
  skipped: number;
  medianEchoMs: number;
  avgSlippageBps: number;
};
