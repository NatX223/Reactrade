#!/usr/bin/env node
// Reactrade echo timer: how long after a trader's swap does each copy land?
//
// Echo = Base block time (ms) of the vault's CopyExecuted/CopySkipped
//      - Base block time (ms) of the trader's swap.
// Base Sepolia makes a block every 200 ms; block.timestamp is whole seconds, but the RPC also returns
// `timestampMs` on blocks and `blockTimestampMs` on logs. Those are used here. If an RPC doesn't
// return them, the record falls back to whole seconds and is marked precision "s" (and the report
// says so), so second-precision numbers are never shown as milliseconds.
//
//   node echo.mjs backfill [fromBlock]   measure every copy since fromBlock (default: FROM_BLOCK env)
//   node echo.mjs watch                  print each copy live as it lands, and record it
//   node echo.mjs report                 stats + the full-loop table from what's recorded
//
// Env: BASE_SEPOLIA_RPC, FACTORY, FROM_BLOCK (the factory's deploy block)
//      VAULTS=0x..,0x.. skips the factory scan and times only these vaults (fewer RPC calls)
// Optional: LASNA_RPC + REACTIVE (+ LASNA_FROM_BLOCK) to add the Lasna tx to each loop,
//           CHUNK (blocks per getLogs call, default 5000), POLL_MS (default 1000)

import { createPublicClient, http, parseAbi, decodeEventLog, encodeEventTopics, formatUnits, pad, toHex } from "viem";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, "results");
const RECORDS = join(OUT_DIR, "echoes.jsonl");
const REPORT = join(OUT_DIR, "report.md");

const SKIP = ["None", "Paused", "NotFollowing", "TokenNotAllowed", "NoPool", "NotASwap", "Cooldown", "ZeroSize",
  "PerTradeCap", "DailyCap", "InsufficientBalance", "Slippage", "SwapFailed"];

const ABI = parseAbi([
  "event VaultCreated(address indexed owner, address indexed vault, address indexed trader)",
  "event CopyExecuted(address indexed trader, uint256 indexed originTxHash, address tokenIn, address tokenOut, uint256 traderAmountIn, uint256 traderAmountOut, uint256 amountIn, uint256 amountOut, uint256 originBlock)",
  "event CopySkipped(address indexed trader, uint256 indexed originTxHash, uint8 reason)",
  "event CopyRequested(address indexed trader, address indexed vault, uint256 indexed originTxHash)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
]);
const T = (name) => encodeEventTopics({ abi: ABI, eventName: name })[0];

const env = (k, d) => process.env[k] ?? d;
const need = (k) => { const v = process.env[k]; if (!v) { console.error(`Set ${k}`); process.exit(1); } return v; };
const hexToNum = (h) => (h == null ? undefined : Number(BigInt(h)));

const base = createPublicClient({ transport: http(need("BASE_SEPOLIA_RPC")) });
const lasna = process.env.LASNA_RPC && process.env.REACTIVE ? createPublicClient({ transport: http(process.env.LASNA_RPC) }) : null;
const FACTORY = need("FACTORY");
const CHUNK = BigInt(env("CHUNK", "5000"));

// ── raw RPC helpers (raw so the Base-only ms fields survive) ───────────────────

const blockCache = new Map();
async function blockTime(number) {
  const n = BigInt(number);
  if (blockCache.has(n)) return blockCache.get(n);
  const b = await base.request({ method: "eth_getBlockByNumber", params: [toHex(n), false] });
  const t = b.timestampMs != null
    ? { ms: hexToNum(b.timestampMs), precision: "ms" }
    : { ms: hexToNum(b.timestamp) * 1000, precision: "s" };
  blockCache.set(n, t);
  return t;
}

async function logTime(log) {
  if (log.blockTimestampMs != null) return { ms: hexToNum(log.blockTimestampMs), precision: "ms" };
  return blockTime(log.blockNumber);
}

async function getLogs(client, address, topics, from, to) {
  const out = [];
  for (let a = BigInt(from); a <= BigInt(to); a += CHUNK) {
    const b = a + CHUNK - 1n < BigInt(to) ? a + CHUNK - 1n : BigInt(to);
    const params = [{ address, topics, fromBlock: toHex(a), toBlock: toHex(b) }];
    for (let tries = 0; ; tries++) {
      try { out.push(...await client.request({ method: "eth_getLogs", params })); break; }
      catch (e) { if (tries >= 4) throw e; await new Promise((r) => setTimeout(r, 500 * 2 ** tries)); }
    }
  }
  return out;
}

const tokenCache = new Map();
async function token(addr) {
  if (!tokenCache.has(addr)) {
    const [decimals, symbol] = await Promise.all([
      base.readContract({ address: addr, abi: ABI, functionName: "decimals" }).catch(() => 18),
      base.readContract({ address: addr, abi: ABI, functionName: "symbol" }).catch(() => addr.slice(0, 6)),
    ]);
    tokenCache.set(addr, { decimals, symbol });
  }
  return tokenCache.get(addr);
}

// ── measuring ──────────────────────────────────────────────────────────────────

// Vaults are found from the factory's VaultCreated logs, scanned once and then only for new blocks.
const vaultList = [];
let vaultsScannedTo = BigInt(env("FROM_BLOCK", "0")) - 1n;
async function vaults(to) {
  if (process.env.VAULTS) return process.env.VAULTS.split(",").map((v) => v.trim());
  if (BigInt(to) > vaultsScannedTo) {
    const logs = await getLogs(base, FACTORY, [T("VaultCreated")], vaultsScannedTo + 1n, to);
    for (const l of logs) vaultList.push(decodeEventLog({ abi: ABI, ...l }).args.vault);
    vaultsScannedTo = BigInt(to);
  }
  return vaultList;
}

async function lasnaTx(originTxHash) {
  if (!lasna) return undefined;
  try {
    const latest = await lasna.getBlockNumber();
    const from = process.env.LASNA_FROM_BLOCK ?? String(latest > 50000n ? latest - 50000n : 0n);
    const logs = await getLogs(lasna, process.env.REACTIVE, [T("CopyRequested"), null, null, pad(toHex(originTxHash), { size: 32 })], from, latest);
    return logs[0]?.transactionHash;
  } catch { return undefined; }
}

async function measure(log) {
  const ev = decodeEventLog({ abi: ABI, ...log });
  const a = ev.args;
  const originTx = pad(toHex(a.originTxHash), { size: 32 });
  const copy = await logTime(log);

  let originBlock = a.originBlock;
  if (originBlock == null) originBlock = (await base.getTransactionReceipt({ hash: originTx })).blockNumber;
  const origin = await blockTime(originBlock);

  const rec = {
    vault: log.address,
    trader: a.trader,
    status: ev.eventName === "CopyExecuted" ? "filled" : "skipped",
    reason: ev.eventName === "CopySkipped" ? SKIP[a.reason] ?? `#${a.reason}` : undefined,
    originTx,
    copyTx: log.transactionHash,
    logIndex: hexToNum(log.logIndex),
    originBlock: Number(originBlock),
    copyBlock: hexToNum(log.blockNumber),
    blocksBehind: hexToNum(log.blockNumber) - Number(originBlock),
    originMs: origin.ms,
    copyMs: copy.ms,
    lagMs: copy.ms - origin.ms,
    precision: origin.precision === "ms" && copy.precision === "ms" ? "ms" : "s",
    lasnaTx: await lasnaTx(a.originTxHash),
  };
  if (rec.status === "filled") {
    const [tin, tout] = await Promise.all([token(a.tokenIn), token(a.tokenOut)]);
    rec.copied = `${formatUnits(a.amountIn, tin.decimals)} ${tin.symbol} → ${formatUnits(a.amountOut, tout.decimals)} ${tout.symbol}`;
    rec.traderSwap = `${formatUnits(a.traderAmountIn, tin.decimals)} ${tin.symbol} → ${formatUnits(a.traderAmountOut, tout.decimals)} ${tout.symbol}`;
  }
  return rec;
}

// ── storage ────────────────────────────────────────────────────────────────────

function load() {
  if (!existsSync(RECORDS)) return [];
  return readFileSync(RECORDS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
const key = (r) => `${r.copyTx}:${r.logIndex}`;
function save(rec, seen) {
  if (seen.has(key(rec))) return false;
  mkdirSync(OUT_DIR, { recursive: true });
  appendFileSync(RECORDS, JSON.stringify(rec) + "\n");
  seen.add(key(rec));
  return true;
}

const short = (h) => `${h.slice(0, 6)}…${h.slice(-4)}`;
const secs = (ms) => `+${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
function line(r) {
  const what = r.status === "filled" ? `copied ${r.copied}` : `skipped: ${r.reason}`;
  const p = r.precision === "s" ? " (whole-second timestamps)" : "";
  return `${secs(r.lagMs)}${p}  ${r.blocksBehind} block${r.blocksBehind === 1 ? "" : "s"} behind  ${what}  vault ${short(r.vault)}  origin ${short(r.originTx)}`;
}

async function collect(from, to, seen) {
  const vs = await vaults(to);
  if (!vs.length) return [];
  const logs = await getLogs(base, vs, [[T("CopyExecuted"), T("CopySkipped")]], from, to);
  const out = [];
  for (const l of logs) {
    const r = await measure(l);
    if (save(r, seen)) out.push(r);
  }
  return out;
}

// ── report ─────────────────────────────────────────────────────────────────────

function pct(sorted, p) {
  if (!sorted.length) return NaN;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

function report() {
  const all = load();
  const filled = all.filter((r) => r.status === "filled");
  const lags = filled.map((r) => r.lagMs).sort((a, b) => a - b);
  const msOnly = filled.every((r) => r.precision === "ms");
  const behind = filled.map((r) => r.blocksBehind);
  const within = (n) => behind.filter((b) => b <= n).length;
  const reasons = {};
  for (const r of all.filter((r) => r.status === "skipped")) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;

  const s = [];
  s.push(`# Reactrade echo times`, ``);
  s.push(`Generated ${new Date().toISOString()} from ${all.length} copies (${filled.length} filled, ${all.length - filled.length} skipped).`, ``);
  s.push(msOnly
    ? `Echo = Base block time (ms, from \`timestampMs\`) of the copy minus that of the trader's swap. Base Sepolia blocks are 200 ms apart.`
    : `**Some records only have whole-second block timestamps (±1 s).** Those lags are not millisecond-accurate.`, ``);
  if (filled.length) {
    s.push(`| Filled copies | Median | 90% within | Fastest | Slowest |`, `|---|---|---|---|---|`);
    s.push(`| ${filled.length} | ${secs(pct(lags, 50))} | ${secs(pct(lags, 90))} | ${secs(lags[0])} | ${secs(lags.at(-1))} |`, ``);
    s.push(`Blocks behind the trader: median ${pct([...behind].sort((a, b) => a - b), 50)}; within 5 blocks (1 s): ${within(5)}/${filled.length}; within 10 blocks (2 s): ${within(10)}/${filled.length}.`, ``);
  }
  if (Object.keys(reasons).length) {
    s.push(`Skipped: ${Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(", ")}.`, ``);
  }
  s.push(`## Full loops`, ``, `| Trader swap (Base) | Reactive (Lasna) | Copy (Base) | Echo | Result |`, `|---|---|---|---|---|`);
  for (const r of all.slice(-25).reverse()) {
    const bs = (h) => `[${short(h)}](https://sepolia.basescan.org/tx/${h})`;
    s.push(`| ${bs(r.originTx)} | ${r.lasnaTx ? short(r.lasnaTx) : "–"} | ${bs(r.copyTx)} | ${secs(r.lagMs)} | ${r.status === "filled" ? r.copied : `skipped: ${r.reason}`} |`);
  }
  s.push(``, `Raw records: \`results/echoes.jsonl\`. Rerun: \`node echo.mjs backfill && node echo.mjs report\`.`);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(REPORT, s.join("\n") + "\n");
  console.log(s.join("\n"));
}

// ── main ───────────────────────────────────────────────────────────────────────

const [cmd, arg] = process.argv.slice(2);
const seen = new Set(load().map(key));

if (cmd === "backfill") {
  const to = await base.getBlockNumber();
  const from = arg ?? env("FROM_BLOCK", "0");
  const got = await collect(from, to, seen);
  got.forEach((r) => console.log(line(r)));
  console.log(`${got.length} new copies recorded (blocks ${from}–${to}).`);
} else if (cmd === "watch") {
  let last = await base.getBlockNumber();
  console.log(`Watching vaults from factory ${short(FACTORY)} from block ${last}. Ctrl-C to stop.`);
  for (;;) {
    try {
      const head = await base.getBlockNumber();
      if (head > last) {
        (await collect(last + 1n, head, seen)).forEach((r) => console.log(line(r)));
        last = head;
      }
    } catch (e) { console.error(`poll failed: ${e.details ?? e.shortMessage ?? e.message}`); }
    await new Promise((r) => setTimeout(r, Number(env("POLL_MS", "1000"))));
  }
} else if (cmd === "report") {
  report();
} else {
  console.log("usage: node echo.mjs backfill [fromBlock] | watch | report");
}