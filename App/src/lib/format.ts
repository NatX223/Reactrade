/**
 * Formatting helpers. On-chain amounts stay bigint until the last step:
 * formatUnits turns them into an exact decimal string, and only that string
 * is handed to Intl for grouping and rounding.
 *
 * formatUnits matches viem's signature so it can be swapped for
 * `import { formatUnits } from "viem"` once viem is installed.
 */

export function formatUnits(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const s = abs.toString().padStart(decimals + 1, "0");
  const int = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return `${negative ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}

/** Inverse of formatUnits. Returns null for anything that isn't a plain decimal. */
export function parseUnits(input: string, decimals: number): bigint | null {
  const v = input.trim();
  if (!/^\d*\.?\d*$/.test(v) || v === "" || v === ".") return null;
  const [int = "", frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  return BigInt((int || "0") + frac.padEnd(decimals, "0"));
}

// Intl accepts exact decimal strings (Intl.NumberFormat v3), so no float
// rounding sneaks in between formatUnits and the screen.
type DecimalString = `${number}`;

const sig = new Intl.NumberFormat("en-US", {
  minimumSignificantDigits: 2,
  maximumSignificantDigits: 4,
});

/** Row amounts: "0.30", "861", "1,146", "0.0419". */
export function formatAmount(value: bigint, decimals: number): string {
  if (value === 0n) return "0";
  return sig.format(formatUnits(value, decimals) as DecimalString);
}

/** Fixed places, for balances: "0.1247", "742.60". */
export function formatFixed(value: bigint, decimals: number, places: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(formatUnits(value, decimals) as DecimalString);
}

export function formatInt(n: number): string {
  return n.toLocaleString("en-US");
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Lag is written with a sign and a space: "+1.2 s". */
export function formatLag(ms: number): string {
  return `+${(ms / 1000).toFixed(1)} s`;
}

/** A plain duration without the sign: "1.2 s". */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** Basis points as a percent: 100 → "1.0%". */
export function formatBps(bps: number, places = 1): string {
  return `${(bps / 100).toFixed(places)}%`;
}

/** "14:21:07" in local time. */
export function formatClock(at: number): string {
  return new Date(at).toLocaleTimeString("en-GB", { hour12: false });
}

/** "12 s ago", "2 min ago", "1 h ago". */
export function formatAgo(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** "~3 min" for cards. */
export function formatEvery(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return `~${m} min`;
}

/** "Swaps about every 3 minutes". */
export function formatEveryLong(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return `Swaps about every ${m === 1 ? "minute" : `${m} minutes`}`;
}

export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function isAddress(value: string): value is `0x${string}` {
  return ADDRESS_RE.test(value);
}
