"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AppNav } from "@/components/app/AppNav";
import { DemoTag, EchoDisc, Skeleton, SkeletonText } from "@/components/app/bits";
import ui from "@/components/app/ui.module.css";
import {
  traderProfile,
  useDemoTraders,
  useLeaderboard,
  useNow,
  useTraderStats,
} from "@/lib/data";
import type { Address } from "@/lib/data/types";
import {
  formatAgo,
  formatEvery,
  formatInt,
  formatLag,
  isAddress,
  shortAddress,
} from "@/lib/format";
import styles from "./Discover.module.css";

export function DiscoverScreen({ lookup }: { lookup: ReactNode }) {
  return (
    <>
      <AppNav tab="discover" />
      <main className={`${ui.main} ${styles.main}`}>
        <section className={styles.intro}>
          <h1 className={styles.headline}>
            <span aria-hidden="true" className={`${styles.headlineEcho} ${styles.headlineEcho2}`}>
              Pick a wallet
              <br />
              to echo.
            </span>
            <span aria-hidden="true" className={`${styles.headlineEcho} ${styles.headlineEcho1}`}>
              Pick a wallet
              <br />
              to echo.
            </span>
            <span className={styles.headlineSolid}>
              Pick a wallet
              <br />
              to echo.
            </span>
          </h1>
          <p className={styles.lead}>
            Paste any address, or start with a demo trader. Demo traders swap every few minutes,
            so you can follow one and watch your first copy land.
          </p>
        </section>

        {lookup}
        <DemoTraders />
        <MostCopied />
      </main>
    </>
  );
}

export function Lookup({ initial = "" }: { initial?: string }) {
  const [addr, setAddr] = useState(initial);
  const a = addr.trim();
  const valid = isAddress(a);
  const invalid = a.length > 0 && !valid;

  return (
    <section aria-labelledby="lookup" className={styles.lookup}>
      <label id="lookup" htmlFor="addr" className={styles.lookupLabel}>
        Paste any wallet
      </label>
      <form className={styles.lookupForm} onSubmit={(e) => e.preventDefault()}>
        <input
          id="addr"
          type="text"
          placeholder="0x…"
          autoComplete="off"
          spellCheck={false}
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          aria-invalid={invalid}
          aria-describedby="addr-note"
          className={styles.lookupInput}
        />
        <button type="submit" className={styles.lookupButton}>
          Look up
        </button>
      </form>
      <div id="addr-note" aria-live="polite">
        {a.length === 0 && (
          <p className={ui.small}>
            Any Base Sepolia wallet. Reactrade copies its single-hop Uniswap v3 swaps on supported
            pairs.
          </p>
        )}
        {invalid && (
          <p className={ui.error}>
            That isn&apos;t a wallet address. It starts with 0x and has 42 characters.
          </p>
        )}
      </div>
      {valid && <LookupResult address={a} />}
    </section>
  );
}

const plural = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;

function LookupResult({ address }: { address: Address }) {
  const stats = useTraderStats(address);
  const profile = traderProfile(address);
  return (
    <Link href={`/app/trader/${address}`} className={styles.result}>
      <EchoDisc size={28} tone={profile.demo ? profile.tone : "muted"} single />
      <span style={{ fontWeight: 800 }}>{shortAddress(address)}</span>
      <span className={ui.muted}>
        {stats ? (
          `${plural(stats.swapsLastDay, "swap", "swaps")} in the last day, ${plural(
            stats.peopleCopying,
            "person",
            "people",
          )} copying`
        ) : (
          <SkeletonText chars={36} />
        )}
      </span>
      <span className={styles.resultOpen}>Open trader</span>
    </Link>
  );
}

function DemoTraders() {
  const traders = useDemoTraders();
  const now = useNow();
  return (
    <section aria-labelledby="demo" className={styles.section}>
      <div className={ui.sectionHead}>
        <h2 id="demo" className={styles.h2}>
          Demo traders
        </h2>
        <p className={styles.sectionLead}>
          Reactrade&apos;s own scripted wallets. They swap WETH and mUSDC on a schedule so
          there&apos;s always something to copy.
        </p>
      </div>
      <div className={styles.cards}>
        {traders
          ? traders.map(({ profile, stats }) => (
              <article key={profile.address} className={styles.card}>
                <div className={styles.cardHead}>
                  <EchoDisc size={38} tone={profile.tone} />
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <span className={styles.cardName}>{profile.name}</span>
                    <span className={styles.cardAddr}>{shortAddress(profile.address)}</span>
                  </div>
                  <span className={styles.cardTag}>
                    <DemoTag />
                  </span>
                </div>
                <p className={styles.cardBlurb}>{profile.blurb}</p>
                <dl className={styles.cardStats}>
                  <div>
                    <dt>Trades every</dt>
                    <dd>{formatEvery(stats.intervalSeconds)}</dd>
                  </div>
                  <div>
                    <dt>Last swap</dt>
                    <dd>{formatAgo(stats.lastSwapAt, now)}</dd>
                  </div>
                  <div>
                    <dt>People copying</dt>
                    <dd>{formatInt(stats.peopleCopying)}</dd>
                  </div>
                  <div>
                    <dt>Median echo</dt>
                    <dd className={styles.echoValue}>{formatLag(stats.medianEchoMs)}</dd>
                  </div>
                </dl>
                <Link href={`/app/trader/${profile.address}`} className={styles.cardLink}>
                  View {profile.name}
                </Link>
              </article>
            ))
          : [0, 1, 2].map((i) => <Skeleton key={i} height={352} radius="var(--radius-panel)" />)}
      </div>
    </section>
  );
}

function MostCopied() {
  const board = useLeaderboard();
  const now = useNow();
  return (
    <section aria-labelledby="most" className={styles.section}>
      <div className={ui.sectionHead}>
        <h2 id="most" className={styles.h2}>
          Most copied
        </h2>
        <p className={styles.sectionLead}>Ranked by people copying them on Reactrade right now.</p>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Trader</th>
              <th scope="col" className={styles.num}>
                People copying
              </th>
              <th scope="col" className={styles.num}>
                Copies made
              </th>
              <th scope="col" className={styles.num}>
                Median echo
              </th>
              <th scope="col" className={styles.num}>
                Last swap
              </th>
              <th scope="col">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {board
              ? board.map((r) => {
                  const p = traderProfile(r.address);
                  return (
                    <tr key={r.address}>
                      <td className={styles.rank}>{r.rank}</td>
                      <td>
                        <span className={styles.who}>
                          <span style={{ fontWeight: 800 }}>{p.name}</span>
                          {p.demo && (
                            <>
                              <span className={styles.whoAddr}>{shortAddress(r.address)}</span>
                              <DemoTag small />
                            </>
                          )}
                        </span>
                      </td>
                      <td className={styles.num}>{formatInt(r.peopleCopying)}</td>
                      <td className={styles.num}>{formatInt(r.copiesMade)}</td>
                      <td className={`${styles.num} ${styles.echoValue}`}>
                        {formatLag(r.medianEchoMs)}
                      </td>
                      <td className={styles.lastCol}>{formatAgo(r.lastSwapAt, now)}</td>
                      <td className={styles.viewCol}>
                        <Link href={`/app/trader/${r.address}`}>View</Link>
                      </td>
                    </tr>
                  );
                })
              : [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i}>
                    <td colSpan={7}>
                      <Skeleton height={26} />
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
