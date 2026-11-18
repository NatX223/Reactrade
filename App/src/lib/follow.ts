/**
 * The copy-setup form and its conversion to contract arguments.
 * Shared by the setup screen and, later, the wagmi writes.
 */
import { COPY_GAS_COST_WEI, WETH_PER_USDC_REFERENCE } from "./contracts";
import type { Limits, TokenRule, TokenSymbol } from "./data/types";
import { parseUnits } from "./format";

export type PresetKey = "careful" | "balanced" | "bold";

export type LimitValues = {
  size: string;
  slip: string;
  cool: string;
  perTrade: string;
  perDay: string;
};

export const PRESETS: Record<PresetKey, LimitValues & { name: string; blurb: string }> = {
  careful: {
    name: "Careful",
    blurb: "Small copies, tight price limit. Good for a first try.",
    size: "5",
    slip: "0.5",
    cool: "120",
    perTrade: "100",
    perDay: "500",
  },
  balanced: {
    name: "Balanced",
    blurb: "A tenth of their size. Most people start here.",
    size: "10",
    slip: "1.0",
    cool: "60",
    perTrade: "200",
    perDay: "1000",
  },
  bold: {
    name: "Bold",
    blurb: "A quarter of their size and a looser price limit.",
    size: "25",
    slip: "2.0",
    cool: "30",
    perTrade: "500",
    perDay: "3000",
  },
};

export const PRESET_KEYS: PresetKey[] = ["careful", "balanced", "bold"];

/** "12.5" → 1250. Null if it isn't a number with at most two decimals. */
function percentToBps(v: string): number | null {
  const bps = parseUnits(v, 2);
  return bps === null ? null : Number(bps);
}

export type FollowForm = LimitValues & {
  tokens: Record<TokenSymbol, boolean>;
  amount: string;
  gasPct: number;
};

export type FollowArgs = {
  limits: Limits;
  rules: Record<TokenSymbol, TokenRule>;
  /** ETH sent, in wei. */
  amount: bigint;
  /** Part of amount kept as gas, in wei. The rest is wrapped to WETH. */
  gasPortion: bigint;
};

export type FollowErrors = Partial<Record<keyof LimitValues | "amount", true>>;

export function buildFollowArgs(form: FollowForm): { args?: FollowArgs; errors: FollowErrors } {
  const errors: FollowErrors = {};
  const sizeBps = percentToBps(form.size);
  if (sizeBps === null || sizeBps <= 0 || sizeBps > 10_000) errors.size = true;
  const maxSlippageBps = percentToBps(form.slip);
  if (maxSlippageBps === null || maxSlippageBps > 10_000) errors.slip = true;
  const cooldown = /^\d+$/.test(form.cool.trim()) ? Number(form.cool.trim()) : null;
  if (cooldown === null || cooldown > 0xffffffff) errors.cool = true;
  const perTrade = parseUnits(form.perTrade, 6);
  if (perTrade === null) errors.perTrade = true;
  const perDay = parseUnits(form.perDay, 6);
  if (perDay === null) errors.perDay = true;
  const amount = form.amount.trim() === "" ? 0n : parseUnits(form.amount, 18);
  if (amount === null) errors.amount = true;

  if (Object.keys(errors).length) return { errors };

  const usdcRule: TokenRule = form.tokens.mUSDC
    ? { allowed: true, maxPerTrade: perTrade!, maxPerDay: perDay! }
    : { allowed: false, maxPerTrade: 0n, maxPerDay: 0n };
  // mUSDC has 6 decimals, WETH 18: scale up by 1e12, then divide by the price.
  const toWeth = (usdc: bigint) => (usdc * 10n ** 12n) / WETH_PER_USDC_REFERENCE;
  const wethRule: TokenRule = form.tokens.WETH
    ? { allowed: true, maxPerTrade: toWeth(perTrade!), maxPerDay: toWeth(perDay!) }
    : { allowed: false, maxPerTrade: 0n, maxPerDay: 0n };

  return {
    errors,
    args: {
      limits: { sizeBps: sizeBps!, maxSlippageBps: maxSlippageBps!, cooldown: cooldown! },
      rules: { mUSDC: usdcRule, WETH: wethRule },
      amount: amount!,
      gasPortion: (amount! * BigInt(form.gasPct)) / 100n,
    },
  };
}

/** Name of the preset these limits came from, or "Custom". */
export function presetName(limits: Limits, usdcRule: TokenRule): string {
  for (const key of PRESET_KEYS) {
    const p = PRESETS[key];
    if (
      percentToBps(p.size) === limits.sizeBps &&
      percentToBps(p.slip) === limits.maxSlippageBps &&
      Number(p.cool) === limits.cooldown &&
      parseUnits(p.perDay, 6) === usdcRule.maxPerDay &&
      parseUnits(p.perTrade, 6) === usdcRule.maxPerTrade
    ) {
      return p.name;
    }
  }
  return "Custom";
}

export function copiesFor(tankWei: bigint): number {
  return Number(tankWei / COPY_GAS_COST_WEI);
}
