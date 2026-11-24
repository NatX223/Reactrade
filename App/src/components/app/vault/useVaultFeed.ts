"use client";

/**
 * The copy feed for your vault.
 *
 * Mock (NEXT_PUBLIC_MOCK=1): the sample rows from the design, plus a new trader
 * swap every 7 s that waits for its echo for the real lag, then lands.
 *
 * Chain: CopyExecuted / CopySkipped logs on the vault. The last
 * INITIAL_BLOCKS are loaded first, then new blocks are polled every POLL_MS
 * with eth_getLogs (no eth_newFilter: the public RPC is load-balanced and
 * filters don't survive between nodes). Every getLogs call covers at most
 * LOGS_MAX_RANGE blocks, the public Base Sepolia RPC's limit.
 * No "waiting" rows on chain yet: they need the indexer's push of the trader's
 * swap before the copy lands.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  erc20Abi,
  getAbiItem,
  pad,
  parseEventLogs,
  toHex,
  type Hex,
  type Log,
} from "viem";
import { usePublicClient } from "wagmi";
import { vaultAbi } from "@/lib/abis";
import {
  BLOCK_MS,
  CHAIN_ID,
  COPY_GAS_COST_WEI,
  LOGS_MAX_RANGE,
  MOCK,
  tokenSymbol,
} from "@/lib/contracts";
import { useVaultFeedSeed } from "@/lib/data";
import { liveEcho, liveEchoDelay, liveSwap } from "@/lib/data/mock";
import { SKIP_REASONS, type Address, type FeedRow, type Hash, type VaultState } from "@/lib/data/types";
import { useWallet } from "@/lib/wallet";

export const useVaultFeed: (vault: VaultState | null | undefined) => FeedRow[] | undefined = MOCK
  ? useMockVaultFeed
  : useChainVaultFeed;

/* ---------- Mock ---------- */

const LIVE_EVERY_MS = 7000;
const SKIP_GAS_WEI = 60_000_000_000_000n; // a skip's callback still costs gas
const TANK_FLOOR_WEI = 2_000_000_000_000_000n; // keep the mock tank from emptying

function useMockVaultFeed(vault: VaultState | null | undefined): FeedRow[] | undefined {
  const seed = useVaultFeedSeed();
  const { simulate } = useWallet();
  const [live, setLive] = useState<FeedRow[]>([]);

  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = !!vault?.paused;
  }, [vault?.paused]);

  const following = vault?.trader ?? null;

  useEffect(() => {
    if (!following) return;
    let tick = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const interval = setInterval(() => {
      const t = tick++;
      const waiting = liveSwap(t, Date.now());
      setLive((rows) => [waiting, ...rows].slice(0, 4));

      const timer = setTimeout(() => {
        timers.delete(timer);
        const echo = liveEcho(t, waiting, pausedRef.current);
        setLive((rows) => rows.map((r) => (r.id === waiting.id ? echo : r)));
        simulate((v) => {
          const cost = echo.status === "filled" ? COPY_GAS_COST_WEI : SKIP_GAS_WEI;
          const tank = v.tank - cost > TANK_FLOOR_WEI ? v.tank - cost : TANK_FLOOR_WEI;
          return {
            ...v,
            tank,
            lastCopyAt: echo.status === "filled" ? Date.now() : v.lastCopyAt,
          };
        });
      }, liveEchoDelay(t));
      timers.add(timer);
    }, LIVE_EVERY_MS);

    return () => {
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [following, simulate]);

  return seed && [...live, ...seed];
}

/* ---------- Chain ---------- */

/** About 10 minutes of 200 ms blocks. */
const INITIAL_BLOCKS = 3000n;
const POLL_MS = 2000;
/** Re-scan a few blocks each poll: a lagging RPC node may have missed logs at the head. */
const OVERLAP_BLOCKS = 10n;
/** Parallel getLogs windows during the initial load. */
const PARALLEL_WINDOWS = 5;

const COPY_EVENTS = [
  getAbiItem({ abi: vaultAbi, name: "CopyExecuted" }),
  getAbiItem({ abi: vaultAbi, name: "CopySkipped" }),
] as const;

type Entry = { row: FeedRow; block: bigint; logIndex: number };

type BlockTime = {
  /** Base's `timestampMs`, when the RPC returns it. */
  ms?: number;
  /** Whole-second block.timestamp. */
  seconds: number;
};

const useBaseClient = () => usePublicClient({ chainId: CHAIN_ID });
type BaseClient = NonNullable<ReturnType<typeof useBaseClient>>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function retry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries) throw err;
      await wait(400 * 2 ** i);
    }
  }
}

/** [from, to] split into windows of at most LOGS_MAX_RANGE blocks. */
function windows(from: bigint, to: bigint): [bigint, bigint][] {
  const out: [bigint, bigint][] = [];
  for (let a = from; a <= to; a += LOGS_MAX_RANGE) {
    const b = a + LOGS_MAX_RANGE - 1n;
    out.push([a, b < to ? b : to]);
  }
  return out;
}

/** Reads one vault's copy events and turns them into feed rows, caching block times and receipts. */
function createFeedReader(client: BaseClient, vault: Address) {
  const blockTimes = new Map<bigint, Promise<BlockTime>>();
  const receipts = new Map<Hash, ReturnType<BaseClient["getTransactionReceipt"]>>();

  function blockTime(n: bigint): Promise<BlockTime> {
    let p = blockTimes.get(n);
    if (!p) {
      // Raw request, so Base's extra `timestampMs` field survives.
      p = retry(async () => {
        const b = (await client.request({
          method: "eth_getBlockByNumber",
          params: [toHex(n), false],
        })) as { timestamp: Hex; timestampMs?: Hex } | null;
        if (!b) throw new Error(`block ${n} not found`);
        return {
          ms: b.timestampMs != null ? Number(BigInt(b.timestampMs)) : undefined,
          seconds: Number(BigInt(b.timestamp)),
        };
      });
      p.catch(() => blockTimes.delete(n));
      blockTimes.set(n, p);
    }
    return p;
  }

  function receipt(hash: Hash) {
    let p = receipts.get(hash);
    if (!p) {
      p = retry(() => client.getTransactionReceipt({ hash }));
      p.catch(() => receipts.delete(hash));
      receipts.set(hash, p);
    }
    return p;
  }

  /**
   * Echo = copy block's timestampMs − origin block's timestampMs. Without
   * timestampMs, the block gap × 200 ms (exact on Base Sepolia); whole-second
   * timestamps are never used as milliseconds.
   */
  async function timing(copyBlock: bigint, originBlock: bigint) {
    const [copy, origin] = await Promise.all([blockTime(copyBlock), blockTime(originBlock)]);
    const echoMs =
      copy.ms !== undefined && origin.ms !== undefined
        ? copy.ms - origin.ms
        : Number(copyBlock - originBlock) * BLOCK_MS;
    return { echoMs, at: origin.ms ?? origin.seconds * 1000 };
  }

  type CopyLog = Log<bigint, number, false, undefined, true, typeof COPY_EVENTS>;

  async function toEntry(log: CopyLog, fresh: boolean): Promise<Entry | null> {
    const { blockNumber, transactionHash, logIndex } = log;
    if (blockNumber === null || transactionHash === null || logIndex === null) return null;
    const base = { id: `${transactionHash}:${logIndex}`, txHash: transactionHash, fresh };

    if (log.eventName === "CopyExecuted") {
      const a = log.args;
      const tokenIn = tokenSymbol(a.tokenIn);
      const tokenOut = tokenSymbol(a.tokenOut);
      // Only WETH/mUSDC rows can be drawn (decimals and labels).
      if (!tokenIn || !tokenOut) return null;
      const { echoMs, at } = await timing(blockNumber, a.originBlock);
      return {
        block: blockNumber,
        logIndex,
        row: {
          ...base,
          status: "filled",
          originTxHash: pad(toHex(a.originTxHash), { size: 32 }),
          at,
          tokenIn,
          tokenOut,
          traderAmountIn: a.traderAmountIn,
          traderAmountOut: a.traderAmountOut,
          amountIn: a.amountIn,
          amountOut: a.amountOut,
          echoMs,
        },
      };
    }

    const a = log.args;
    const reason = SKIP_REASONS[a.reason - 1]; // enum is 1-based (0 = None)
    if (!reason) return null;
    const originTxHash = pad(toHex(a.originTxHash), { size: 32 });
    // CopySkipped carries no block or amounts: both come from the trader's own tx.
    const origin = await receipt(originTxHash);
    const transfers = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: origin.logs });
    const trader = a.trader.toLowerCase();
    const sent = transfers.find((t) => t.args.from.toLowerCase() === trader);
    const got = transfers.find((t) => t.args.to.toLowerCase() === trader);
    const tokenIn = sent && tokenSymbol(sent.address);
    const tokenOut = got && tokenSymbol(got.address);
    if (!tokenIn || !tokenOut) return null;
    const { echoMs, at } = await timing(blockNumber, origin.blockNumber);
    return {
      block: blockNumber,
      logIndex,
      row: {
        ...base,
        status: "skipped",
        originTxHash,
        at,
        tokenIn,
        tokenOut,
        traderAmountIn: sent.args.value,
        traderAmountOut: got.args.value,
        reason,
        echoMs,
      },
    };
  }

  async function logsIn(from: bigint, to: bigint): Promise<CopyLog[]> {
    return retry(() =>
      client.getLogs({ address: vault, events: COPY_EVENTS, fromBlock: from, toBlock: to }),
    );
  }

  /** Every copy in [from, to], in windows of at most LOGS_MAX_RANGE blocks. */
  async function read(from: bigint, to: bigint, fresh: boolean): Promise<Entry[]> {
    const ws = windows(from, to);
    const logs: CopyLog[] = [];
    for (let i = 0; i < ws.length; i += PARALLEL_WINDOWS) {
      const batch = await Promise.all(ws.slice(i, i + PARALLEL_WINDOWS).map(([a, b]) => logsIn(a, b)));
      logs.push(...batch.flat());
    }
    const entries = await Promise.all(logs.map((l) => toEntry(l, fresh).catch(() => null)));
    return entries.filter((e): e is Entry => e !== null);
  }

  return { read };
}

/** Newest copy first. */
const byNewest = (a: Entry, b: Entry) =>
  a.block === b.block ? b.logIndex - a.logIndex : a.block > b.block ? -1 : 1;

function useChainVaultFeed(vault: VaultState | null | undefined): FeedRow[] | undefined {
  const client = useBaseClient();
  const queryClient = useQueryClient();
  const address = vault?.address;
  const [feed, setFeed] = useState<{ vault: Address; rows: FeedRow[] } | null>(null);

  useEffect(() => {
    if (!client || !address) return;
    let cancelled = false;
    const reader = createFeedReader(client, address);
    const entries = new Map<string, Entry>();

    const publish = () =>
      setFeed({ vault: address, rows: [...entries.values()].sort(byNewest).map((e) => e.row) });

    /** Adds entries not seen before; true if any were new. */
    const merge = (list: Entry[]) => {
      let added = false;
      for (const e of list) {
        if (entries.has(e.row.id)) continue;
        entries.set(e.row.id, e);
        added = true;
      }
      return added;
    };

    (async () => {
      let last: bigint | null = null;
      while (!cancelled) {
        try {
          const head = await client.getBlockNumber({ cacheTime: 0 });
          if (last === null) {
            const from = head > INITIAL_BLOCKS ? head - INITIAL_BLOCKS + 1n : 0n;
            merge(await reader.read(from, head, false));
            if (cancelled) return;
            publish();
            last = head;
          } else if (head > last) {
            const from = last - OVERLAP_BLOCKS + 1n;
            const added = merge(await reader.read(from, head, true));
            if (cancelled) return;
            last = head;
            if (added) {
              publish();
              // A copy moved balances and the gas tank: refresh the vault reads.
              void queryClient.invalidateQueries();
            }
          }
        } catch {
          /* RPC hiccup: try again next tick */
        }
        await wait(POLL_MS);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, address, queryClient]);

  // Rows belong to one vault; a different vault shows skeletons until its load finishes.
  return feed && feed.vault === address ? feed.rows : undefined;
}
