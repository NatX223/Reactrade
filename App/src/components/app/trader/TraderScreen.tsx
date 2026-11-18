"use client";

import Link from "next/link";
import { AppNav } from "@/components/app/AppNav";
import { DemoTag, EchoDisc, echoIndent, LagChip, LiveDot, Skeleton, StatTile } from "@/components/app/bits";
import ui from "@/components/app/ui.module.css";
import { traderProfile, useEchoHistogram, useTraderStats, useTraderSwaps } from "@/lib/data";
import {
  SKIP_REASON_SHORT,
  TOKEN_DECIMALS,
  type Address,
  type SwapWithEchoes,
} from "@/lib/data/types";
import {
  formatAmount,
  formatClock,
  formatEveryLong,
  formatInt,
  formatLag,
  formatSeconds,
} from "@/lib/format";
import { useWallet } from "@/lib/wallet";
import styles from "./Trader.module.css";

export function TraderScreen({ address }: { address: Address }) {
  const profile = traderProfile(address);
  const stats = useTraderStats(address);
  const { vault } = useWallet();
  const copying = !!vault?.trader && vault.trader.toLowerCase() === address.toLowerCase();

  return (
    <>
      <AppNav tab="discover" />
      <main className={ui.main}>
        <Link href="/app" className={ui.back}>
          Back to Discover
        </Link>

        <section className={styles.hero}>
          <EchoDisc size={64} tone={profile.demo ? profile.tone : "muted"} />
          <div className={styles.heroText}>
            <div className={styles.nameRow}>
              <h1 className={ui.h1}>{profile.name}</h1>
              {profile.demo && <DemoTag />}
            </div>
            <div className={styles.meta}>
              <span className={styles.address}>
                {address}
                <button
                  type="button"
                  aria-label="Copy address"
                  className={styles.copyAddr}
                  onClick={() => navigator.clipboard?.writeText(address).catch(() => {})}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="5" y="5" width="8" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M3 10V4a2 2 0 0 1 2-2h5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              </span>
              <span className={styles.cadence}>
                <LiveDot />
                {stats ? formatEveryLong(stats.intervalSeconds) : <Skeleton width={210} height={20} />}
              </span>
            </div>
          </div>
          <div className={styles.ctaCol}>
            {vault === undefined ? (
              <Skeleton width={180} height={56} radius="var(--radius-pill)" />
            ) : copying ? (
              <Link href="/app/vault" className={ui.cta}>
                You&apos;re copying {profile.name}
              </Link>
            ) : (
              <Link href={`/app/trader/${address}/copy`} className={ui.cta}>
                Copy {profile.name}
              </Link>
            )}
            <span className={styles.ctaNote}>
              One transaction. New vaults get starter gas and 1,000 mUSDC to test with.
            </span>
          </div>
        </section>

        <section aria-label="Stats" className={ui.stats}>
          {stats ? (
            <>
              <StatTile label="People copying">{formatInt(stats.peopleCopying)}</StatTile>
              <StatTile label="Copies made">{formatInt(stats.copiesMade)}</StatTile>
              <StatTile label="Median echo" echo>
                {formatLag(stats.medianEchoMs)}
              </StatTile>
              <StatTile label="Swaps, last 7 days">{formatInt(stats.swapsLast7Days)}</StatTile>
              <StatTile
                label="Trades"
                valueStyle={{ fontSize: 26, fontVariationSettings: "'wdth' 70" }}
              >
                {stats.tokens.join(" and ")}
              </StatTile>
            </>
          ) : (
            [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={88} radius="var(--radius-panel)" />)
          )}
        </section>

        <div className={ui.split}>
          <RecentSwaps address={address} />
          <aside className={ui.aside} style={{ flexBasis: 340 }}>
            <EchoTimes address={address} />
            <section aria-labelledby="what" className={ui.panel} style={{ gap: 12 }}>
              <h2 id="what" className={ui.panelTitle}>
                What gets copied
              </h2>
              <ul className={styles.list}>
                <li>Their single-hop Uniswap v3 swaps on supported pairs.</li>
                <li>Your share is a percentage of their size, which you choose next.</li>
                <li>Anything outside your limits is skipped, and you see why.</li>
                <li>Native ETH swaps aren&apos;t copied yet.</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}

const tokenAmount = (amount: bigint, symbol: SwapWithEchoes["tokenIn"]) =>
  `${formatAmount(amount, TOKEN_DECIMALS[symbol])} ${symbol}`;

function skipText(s: SwapWithEchoes) {
  if (s.skipped === 0) return "none skipped";
  return `${formatInt(s.skipped)} skipped${s.skipReason ? `: ${SKIP_REASON_SHORT[s.skipReason]}` : ""}`;
}

function RecentSwaps({ address }: { address: Address }) {
  const swaps = useTraderSwaps(address);
  return (
    <section aria-labelledby="recent" className={`${ui.primaryCol} ${styles.swaps}`} style={{ flexBasis: 620 }}>
      <div className={styles.swapsHead}>
        <h2 id="recent" className={ui.h2}>
          Recent swaps
        </h2>
        <span className={ui.small}>Their swap, then the echo it made</span>
      </div>
      {swaps
        ? swaps.map((s) => (
            <div key={s.originTxHash} className={styles.swap}>
              <div className={styles.theyLine}>
                <span className={styles.time}>{formatClock(s.at)}</span>
                <span className={styles.who}>They</span>
                <span>
                  swapped <strong>{tokenAmount(s.amountIn, s.tokenIn)}</strong> for{" "}
                  <strong>{tokenAmount(s.amountOut, s.tokenOut)}</strong>
                </span>
              </div>
              <div className={styles.echoLine} style={{ paddingLeft: echoIndent(s.medianEchoMs) }}>
                <LagChip ms={s.medianEchoMs} />
                <span>
                  copied by <strong>{formatInt(s.copiedBy)}</strong> vaults
                </span>
                <span className={ui.muted}>{skipText(s)}</span>
              </div>
            </div>
          ))
        : [0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={styles.swap}>
              <Skeleton height={24} width="70%" />
              <Skeleton height={28} width="50%" style={{ marginLeft: 96 }} />
            </div>
          ))}
    </section>
  );
}

function EchoTimes({ address }: { address: Address }) {
  const h = useEchoHistogram(address);
  if (!h) {
    return <Skeleton height={300} radius="var(--radius-panel)" />;
  }
  const max = Math.max(...h.bins);
  const hot = h.bins.map((v) => v >= max / 2);
  const first = hot.indexOf(true);
  const last = hot.lastIndexOf(true);
  const edge = (i: number) => ((h.binStartMs + i * h.binWidthMs) / 1000).toFixed(1);
  const end = h.binStartMs + h.bins.length * h.binWidthMs;

  return (
    <section aria-labelledby="dist" className={ui.panel}>
      <h2 id="dist" className={ui.panelTitle}>
        Echo time, last {formatInt(h.sample)} copies
      </h2>
      <div
        className={styles.hist}
        role="img"
        aria-label={`Most copies landed between ${edge(first)} and ${edge(last + 1)} seconds after the trader's swap`}
      >
        {h.bins.map((v, i) => (
          <span
            key={i}
            className={`${styles.histBar} ${hot[i] ? styles.histBarHot : ""}`}
            style={{ height: `${(v / max) * 100}%` }}
          />
        ))}
      </div>
      <div className={styles.axis}>
        <span>{formatSeconds(h.binStartMs)}</span>
        <span>{formatSeconds((h.binStartMs + end) / 2)}</span>
        <span>{formatSeconds(end)}</span>
      </div>
      <dl className={styles.histStats}>
        <div>
          <dt className={ui.dt}>Median</dt>
          <dd className={ui.dd}>{formatSeconds(h.medianMs)}</dd>
        </div>
        <div>
          <dt className={ui.dt}>90% within</dt>
          <dd className={ui.dd}>{formatSeconds(h.p90Ms)}</dd>
        </div>
        <div>
          <dt className={ui.dt}>Slowest</dt>
          <dd className={ui.dd}>{formatSeconds(h.slowestMs)}</dd>
        </div>
      </dl>
    </section>
  );
}
