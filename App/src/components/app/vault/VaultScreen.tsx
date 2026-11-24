"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode, type Ref } from "react";
import { AppNav, GasPill } from "@/components/app/AppNav";
import { echoIndent, EchoDisc, LagChip, LiveDot, Skeleton, StatTile } from "@/components/app/bits";
import { FundSplit } from "@/components/app/copy/CopyScreen";
import { ConnectPanel, NotCopyingPanel } from "@/components/app/StatePanel";
import ui from "@/components/app/ui.module.css";
import { useTx, type TxStep } from "@/components/app/useTx";
import { mockUsdcAbi, vaultAbi } from "@/lib/abis";
import { EXPLORER, LOW_TANK_COPIES, TANK_BAR_FULL_WEI, TOKEN_ADDRESS } from "@/lib/contracts";
// Results totals stay on mock data in every mode: they need the indexer.
import { MOCK_RESULTS_BASE } from "@/lib/data/mock";
import { traderProfile } from "@/lib/data";
import {
  TOKEN_DECIMALS,
  type Address,
  type FeedRow,
  type TokenSymbol,
  type VaultState,
} from "@/lib/data/types";
import { copiesFor, presetName } from "@/lib/follow";
import {
  formatAmount,
  formatBps,
  formatClock,
  formatFixed,
  formatInt,
  formatLag,
  parseUnits,
  shortAddress,
} from "@/lib/format";
import { txCall, useWallet } from "@/lib/wallet";
import styles from "./Vault.module.css";
import { useVaultFeed } from "./useVaultFeed";

export function VaultScreen() {
  const { connected, vault } = useWallet();
  const following = vault?.trader ? vault : null;
  const copiesLeft = following ? copiesFor(following.tank) : 0;


  return (
    <>
      <AppNav
        tab="vault"
        extra={following && <GasPill>Gas: about {formatInt(copiesLeft)} copies left</GasPill>}
      />
      <main className={`${ui.main} ${styles.main}`}>
        {vault === undefined ? (
          <LoadingVault />
        ) : !connected ? (
          <ConnectPanel message="Connect a wallet to see your copies." />
        ) : !following ? (
          <NotCopyingPanel />
        ) : (
          <Following vault={following} trader={following.trader!} />
        )}
      </main>
    </>
  );
}

function LoadingVault() {
  return (
    <>
      <Skeleton height={54} width={560} />
      <div className={ui.stats}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={88} radius="var(--radius-panel)" />
        ))}
      </div>
      <div className={ui.split}>
        <div className={ui.primaryCol}>
          <Skeleton height={520} />
        </div>
        <div className={ui.aside}>
          <Skeleton height={260} radius="var(--radius-panel)" />
          <Skeleton height={240} radius="var(--radius-panel)" />
        </div>
      </div>
    </>
  );
}

function Following({ vault, trader }: { vault: VaultState; trader: Address }) {
  const profile = traderProfile(trader);
  const feed = useVaultFeed(vault);
  const pause = useTx();
  const unfollow = useTx();

  // Optimistic target while the pause tx is in flight.
  const [target, setTarget] = useState<boolean | null>(null);
  const paused = target ?? vault.paused;
  const pausing = pause.busy && paused;

  async function togglePause() {
    if (pause.busy) return;
    const next = !vault.paused;
    setTarget(next);
    await pause.run([
      {
        apply: (v) => v && { ...v, paused: next },
        call: txCall({ address: vault.address, abi: vaultAbi, functionName: "setPaused", args: [next] }),
      },
    ]);
    setTarget(null);
  }

  const status = !paused
    ? `Watching ${shortAddress(trader)} for swaps`
    : pausing
      ? "Pausing on-chain"
      : "Paused";

  return (
    <>
      <section className={styles.hero}>
        <EchoDisc size={44} tone={profile.demo ? profile.tone : "muted"} />
        <div className={styles.heroText}>
          <h1 className={styles.title}>You&apos;re copying {profile.name}</h1>
          <span className={styles.status} aria-live="polite">
            <LiveDot off={paused} />
            {status}
          </span>
        </div>
        <div className={styles.controls}>
          <button
            type="button"
            role="switch"
            aria-checked={!paused}
            aria-busy={pause.busy}
            disabled={pause.busy}
            className={styles.switch}
            onClick={togglePause}
          >
            <span className={styles.track} aria-hidden="true">
              <span className={styles.knob} />
            </span>
            {!paused ? "Copying" : pausing ? "Pausing" : "Paused"}
          </button>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnDanger}`}
            disabled={unfollow.busy}
            // The screen then shows the empty state.
            onClick={() =>
              unfollow.run([
                {
                  apply: (v) => v && { ...v, trader: null },
                  call: txCall({ address: vault.address, abi: vaultAbi, functionName: "unfollow", args: [] }),
                },
              ])
            }
          >
            {unfollow.label("Unfollow", "Unfollow…")}
          </button>
        </div>
        {(pause.error || unfollow.error) && (
          <p className={ui.error} style={{ flexBasis: "100%" }}>
            {pause.error ?? unfollow.error}
          </p>
        )}
      </section>

      <Results feed={feed} />

      <div className={ui.split}>
        <Feed feed={feed} vault={vault} paused={paused} name={profile.name} />
        <aside className={ui.aside}>
          <VaultCard vault={vault} />
          <GasCard vault={vault} />
          <LimitsCard vault={vault} />
        </aside>
      </div>
    </>
  );
}

function Results({ feed }: { feed: FeedRow[] | undefined }) {
  if (!feed) {
    return (
      <section aria-label="Your results" className={ui.stats}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={88} radius="var(--radius-panel)" />
        ))}
      </section>
    );
  }
  const filled = feed.filter((r) => r.status === "filled").length;
  const skipped = feed.filter((r) => r.status === "skipped").length;
  const r = MOCK_RESULTS_BASE;
  return (
    <section
      aria-label="Your results"
      className={ui.stats}
      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))" }}
    >
      <StatTile label="Copies">{formatInt(r.copies + filled)}</StatTile>
      <StatTile label="Skipped">{formatInt(r.skipped + skipped)}</StatTile>
      <StatTile label="Your median echo" echo>
        {formatLag(r.medianEchoMs)}
      </StatTile>
      <StatTile label="Average slippage">{formatBps(r.avgSlippageBps)}</StatTile>
    </section>
  );
}

type Filter = "all" | "filled" | "skipped";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["filled", "Filled"],
  ["skipped", "Skipped"],
];

const amt = (v: bigint, t: TokenSymbol) => `${formatAmount(v, TOKEN_DECIMALS[t])} ${t}`;

/** Your price against theirs, in basis points. Positive = you got less. */
function slipBps(r: Extract<FeedRow, { status: "filled" }>): number {
  if (r.amountIn === 0n || r.traderAmountOut === 0n) return 0;
  const ratio = (r.amountOut * r.traderAmountIn * 10_000n) / (r.amountIn * r.traderAmountOut);
  return Math.max(0, 10_000 - Number(ratio));
}

function skipNote(r: Extract<FeedRow, { status: "skipped" }>, vault: VaultState): string {
  const token = r.token ?? r.tokenIn;
  const limit = formatBps(vault.limits.maxSlippageBps);
  switch (r.reason) {
    case "Paused":
      return "paused";
    case "NotFollowing":
      return "no longer following this trader";
    case "TokenNotAllowed":
      return `${token} isn't on your token list`;
    case "NoPool":
      return "pair not supported";
    case "NotASwap":
      return "not a Uniswap swap";
    case "Cooldown":
      return `wait between copies: ${r.secondsLeft ?? vault.limits.cooldown} s left`;
    case "ZeroSize":
      return "too small to copy";
    case "PerTradeCap":
      return `per-trade limit is 0 for ${token}`;
    case "DailyCap":
      return "daily limit reached";
    case "InsufficientBalance":
      return `not enough ${token} in your vault`;
    case "Slippage":
      return r.observedSlippageBps !== undefined
        ? `slippage ${formatBps(r.observedSlippageBps)} is above your ${limit} limit`
        : `slippage is above your ${limit} limit`;
    case "SwapFailed":
      return "swap failed on Uniswap";
  }
}

function Feed({
  feed,
  vault,
  paused,
  name,
}: {
  feed: FeedRow[] | undefined;
  vault: VaultState;
  paused: boolean;
  name: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = feed?.filter(
    (r) =>
      filter === "all" ||
      (filter === "filled" ? r.status === "filled" : r.status === "skipped"),
  );

  return (
    <section aria-labelledby="feed" className={`${ui.primaryCol} ${styles.feed}`}>
      <div className={styles.feedHead}>
        <h2 id="feed" className={ui.h2}>
          Copies
        </h2>
        <div role="group" aria-label="Filter copies" className={styles.filters}>
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={styles.filter}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {paused && (
        <p className={styles.pausedNote}>
          Paused. {name}&apos;s new swaps are skipped until you resume. Your funds stay in your
          vault.
        </p>
      )}
      {rows
        ? rows.map((r) => <FeedItem key={r.id} row={r} vault={vault} />)
        : [0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={styles.row}>
              <Skeleton height={24} width="70%" />
              <Skeleton height={28} width="60%" style={{ marginLeft: 96 }} />
            </div>
          ))}
    </section>
  );
}

function FeedItem({ row: r, vault }: { row: FeedRow; vault: VaultState }) {
  return (
    <div className={`${styles.row} ${r.fresh ? styles.rowNew : ""}`}>
      <div className={styles.line}>
        <span className={styles.time}>{formatClock(r.at)}</span>
        <span className={styles.who}>They</span>
        <span>
          swapped <strong>{amt(r.traderAmountIn, r.tokenIn)}</strong> for{" "}
          <strong>{amt(r.traderAmountOut, r.tokenOut)}</strong>
        </span>
        <a
          href={`${EXPLORER}/tx/${r.originTxHash}`}
          target="_blank"
          rel="noreferrer"
          className={styles.txLink}
        >
          Their tx
        </a>
      </div>
      {r.status === "waiting" ? (
        <div className={styles.waiting}>
          <span className={`${styles.who} ${styles.you}`}>You</span>
          <LiveDot />
          <span>Copying through Reactive…</span>
        </div>
      ) : (
        <div className={styles.echo} style={{ paddingLeft: echoIndent(r.echoMs) }}>
          <span className={styles.who}>You</span>
          {r.status === "filled" && (
            <span>
              swapped <strong>{amt(r.amountIn, r.tokenIn)}</strong> for{" "}
              <strong>{amt(r.amountOut, r.tokenOut)}</strong>
            </span>
          )}
          <LagChip ms={r.echoMs} skipped={r.status === "skipped"} />
          {r.status === "filled" ? (
            <>
              <span className={styles.filled}>Filled</span>
              <span className={ui.muted}>{formatBps(slipBps(r))} slip</span>
            </>
          ) : (
            <>
              <span className={styles.skipped}>Skipped</span>
              <span className={ui.muted}>{skipNote(r, vault)}</span>
            </>
          )}
          <a
            href={`${EXPLORER}/tx/${r.txHash}`}
            target="_blank"
            rel="noreferrer"
            className={styles.txLink}
          >
            {r.status === "filled" ? "Your tx" : "Details"}
          </a>
        </div>
      )}
    </div>
  );
}

/* ---------- Aside cards ---------- */

function VaultCard({ vault }: { vault: VaultState }) {
  const addRef = useRef<HTMLDialogElement>(null);
  const withdrawRef = useRef<HTMLDialogElement>(null);
  return (
    <section aria-labelledby="vault" className={ui.panel}>
      <div className={ui.panelHead}>
        <h2 id="vault" className={ui.panelTitle}>
          Your vault
        </h2>
        <span className={ui.small}>{shortAddress(vault.address)}</span>
      </div>
      <dl className={styles.balances}>
        <div>
          <dt>WETH</dt>
          <dd>{formatFixed(vault.balances.WETH, 18, 4)}</dd>
        </div>
        <div>
          <dt>mUSDC</dt>
          <dd>{formatFixed(vault.balances.mUSDC, 6, 2)}</dd>
        </div>
      </dl>
      <div className={styles.twoButtons}>
        <button
          type="button"
          className={`${ui.btn} ${ui.btnOutline}`}
          onClick={() => addRef.current?.showModal()}
        >
          Add funds
        </button>
        <button
          type="button"
          className={`${ui.btn} ${ui.btnOutline}`}
          onClick={() => withdrawRef.current?.showModal()}
        >
          Withdraw
        </button>
      </div>
      <span className={ui.small}>Only you can withdraw, any time, even while paused.</span>
      <AddFundsDialog ref={addRef} vault={vault} />
      <WithdrawDialog ref={withdrawRef} vault={vault} />
    </section>
  );
}

function GasCard({ vault }: { vault: VaultState }) {
  const topUpRef = useRef<HTMLDialogElement>(null);
  const copiesLeft = copiesFor(vault.tank);
  const low = copiesLeft < LOW_TANK_COPIES;
  const width = Math.min(100, Number((vault.tank * 1000n) / TANK_BAR_FULL_WEI) / 10);
  return (
    <section aria-labelledby="gas" className={ui.panel} style={{ gap: 12 }}>
      <div className={ui.panelHead}>
        <h2 id="gas" className={ui.panelTitle}>
          Gas tank
        </h2>
        <span className={ui.small}>{formatFixed(vault.tank, 18, 4)} ETH</span>
      </div>
      <div className={`${ui.bar} ${styles.barTall}`}>
        <span
          className={`${ui.barFill} ${low ? ui.barLow : ""}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span style={{ fontWeight: 800 }}>About {formatInt(copiesLeft)} copies left</span>
      {vault.debt > 0n && (
        <p className={ui.error} style={{ fontSize: 15 }}>
          Copies are stopped until the tank is topped up.
        </p>
      )}
      <span className={ui.small}>
        Each copy&apos;s callback is paid from here. Copies stop if it runs out, so top up before
        it does.
      </span>
      <button
        type="button"
        className={`${ui.btn} ${ui.btnPollen}`}
        onClick={() => topUpRef.current?.showModal()}
      >
        Top up gas
      </button>
      <TopUpDialog ref={topUpRef} vault={vault} />
    </section>
  );
}

function LimitsCard({ vault }: { vault: VaultState }) {
  const usdc = vault.rules.mUSDC;
  return (
    <section aria-labelledby="lim" className={ui.panel} style={{ gap: 12 }}>
      <div className={ui.panelHead}>
        <h2 id="lim" className={ui.panelTitle}>
          Limits: {presetName(vault.limits, usdc)}
        </h2>
        {vault.trader && (
          <Link href={`/app/trader/${vault.trader}/copy`} style={{ fontWeight: 700 }}>
            Edit
          </Link>
        )}
      </div>
      <dl className={styles.limits}>
        <div>
          <dt className={ui.dt}>Share of their size</dt>
          <dd className={ui.dd}>{formatBps(vault.limits.sizeBps, 0)}</dd>
        </div>
        <div>
          <dt className={ui.dt}>Max slippage</dt>
          <dd className={ui.dd}>{formatBps(vault.limits.maxSlippageBps)}</dd>
        </div>
        <div>
          <dt className={ui.dt}>Wait between copies</dt>
          <dd className={ui.dd}>{formatInt(vault.limits.cooldown)} s</dd>
        </div>
        <div>
          <dt className={ui.dt}>Spent today</dt>
          <dd className={ui.dd}>
            {formatFixed(vault.spentToday, 6, 0)} of {formatFixed(usdc.maxPerDay, 6, 0)} mUSDC
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* ---------- Dialogs ---------- */

function Dialog({
  ref,
  title,
  children,
  onClose,
}: {
  ref: Ref<HTMLDialogElement>;
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const id = `dlg-${title.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={id} onClose={onClose}>
      <div className={styles.dialogBody}>
        <h2 id={id} className={styles.dialogTitle}>
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

function closeDialog(el: HTMLElement) {
  el.closest("dialog")?.close();
}

function CancelButton({ disabled }: { disabled?: boolean }) {
  return (
    <button
      type="button"
      className={`${ui.btn} ${ui.btnGhost}`}
      disabled={disabled}
      onClick={(e) => closeDialog(e.currentTarget)}
    >
      Cancel
    </button>
  );
}

function AddFundsDialog({ ref, vault }: { ref: Ref<HTMLDialogElement>; vault: VaultState }) {
  const { walletEth } = useWallet();
  const [amount, setAmount] = useState("0.05");
  const [gasPct, setGasPct] = useState(10);
  const [usdc, setUsdc] = useState("");
  const [approved, setApproved] = useState<bigint | null>(null);
  const fund = useTx();
  const approve = useTx();
  const deposit = useTx();

  const amountWei = parseUnits(amount, 18);
  const gasWei = amountWei === null ? 0n : (amountWei * BigInt(gasPct)) / 100n;
  const tradingWei = (amountWei ?? 0n) - gasWei;
  const over = amountWei !== null && walletEth !== undefined && amountWei > walletEth;
  const ethOk = amountWei !== null && amountWei > 0n && !over;

  const usdcWei = parseUnits(usdc, 6);
  const usdcOk = usdcWei !== null && usdcWei > 0n;
  const isApproved = usdcOk && approved !== null && approved >= usdcWei;

  return (
    <Dialog ref={ref} title="Add funds" onClose={() => [fund, approve, deposit].forEach((t) => t.reset())}>
      <form
        className={styles.dialogBody}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ethOk || fund.busy) return;
          const form = e.currentTarget;
          const ok = await fund.run([
            {
              apply: (v) =>
                v && {
                  ...v,
                  tank: v.tank + gasWei,
                  balances: { ...v.balances, WETH: v.balances.WETH + tradingWei },
                },
              walletDelta: -amountWei!,
              call: txCall({
                address: vault.address,
                abi: vaultAbi,
                functionName: "fund",
                args: [gasWei],
                value: amountWei!,
              }),
            },
          ]);
          if (ok) closeDialog(form);
        }}
      >
        <FundSplit
          idPrefix="d"
          amount={amount}
          setAmount={setAmount}
          gasPct={gasPct}
          setGasPct={setGasPct}
          tradingWei={tradingWei}
          gasWei={gasWei}
          walletEth={walletEth}
          invalid={amountWei === null || over}
        />
        <div className={styles.dialogActions}>
          <CancelButton disabled={fund.busy} />
          <button type="submit" className={`${ui.btn} ${ui.btnPollen}`} disabled={!ethOk || fund.busy}>
            {fund.label("Add funds", "Add funds…")}
          </button>
        </div>
        {fund.error && <p className={ui.error}>{fund.error}</p>}
      </form>

      <hr className={styles.divider} />

      <form
        className={styles.dialogBody}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!usdcOk || approve.busy || deposit.busy) return;
          const form = e.currentTarget;
          if (!isApproved) {
            const approveCall = txCall({
              address: TOKEN_ADDRESS.mUSDC,
              abi: mockUsdcAbi,
              functionName: "approve",
              args: [vault.address, usdcWei],
            });
            if (await approve.run([{ apply: (v) => v, call: approveCall }])) setApproved(usdcWei);
            return;
          }
          const ok = await deposit.run([
            {
              apply: (v) =>
                v && { ...v, balances: { ...v.balances, mUSDC: v.balances.mUSDC + usdcWei } },
              call: txCall({
                address: vault.address,
                abi: vaultAbi,
                functionName: "deposit",
                args: [TOKEN_ADDRESS.mUSDC, usdcWei],
              }),
            },
          ]);
          if (ok) {
            setApproved(null);
            setUsdc("");
            closeDialog(form);
          }
        }}
      >
        <div className={ui.fieldGroup}>
          <label htmlFor="d-usdc" className={ui.fieldLabel}>
            mUSDC to deposit
          </label>
          <input
            id="d-usdc"
            className={ui.field}
            type="text"
            inputMode="decimal"
            value={usdc}
            aria-invalid={(usdc !== "" && !usdcOk) || undefined}
            onChange={(e) => setUsdc(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className={`${ui.btn} ${ui.btnOutline}`}
          disabled={!usdcOk || approve.busy || deposit.busy}
        >
          {isApproved
            ? deposit.label("Deposit", "Deposit…")
            : approve.label(
                usdcOk ? `Approve ${formatAmount(usdcWei!, 6)} mUSDC` : "Approve mUSDC",
                "Approve…",
              )}
        </button>
        {(approve.error || deposit.error) && (
          <p className={ui.error}>{approve.error ?? deposit.error}</p>
        )}
      </form>
    </Dialog>
  );
}

type WithdrawToken = TokenSymbol | "ETH";

function WithdrawDialog({ ref, vault }: { ref: Ref<HTMLDialogElement>; vault: VaultState }) {
  const { account } = useWallet();
  const [token, setToken] = useState<WithdrawToken>("WETH");
  const [amount, setAmount] = useState("");
  const tx = useTx();

  // ETH comes out by unwrapping WETH, so both draw on the WETH balance.
  const source: TokenSymbol = token === "mUSDC" ? "mUSDC" : "WETH";
  const decimals = TOKEN_DECIMALS[source];
  const balance = vault.balances[source];
  const wei = parseUnits(amount, decimals);
  const ok = wei !== null && wei > 0n && wei <= balance;

  return (
    <Dialog ref={ref} title="Withdraw" onClose={tx.reset}>
      <form
        className={styles.dialogBody}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ok || tx.busy) return;
          const form = e.currentTarget;
          if (!account) return;
          const at = { address: vault.address, abi: vaultAbi } as const;
          const done = await tx.run([
            {
              apply: (v) =>
                v && { ...v, balances: { ...v.balances, [source]: v.balances[source] - wei! } },
              walletDelta: token === "ETH" ? wei! : 0n,
              // ETH comes out of the WETH balance, unwrapped on the way.
              call:
                token === "ETH"
                  ? txCall({ ...at, functionName: "unwrap", args: [wei!, account] })
                  : txCall({ ...at, functionName: "withdraw", args: [TOKEN_ADDRESS[token], wei!, account] }),
            },
          ]);
          if (done) {
            setAmount("");
            closeDialog(form);
          }
        }}
      >
        <fieldset className={styles.radios}>
          <legend>Token</legend>
          {(["WETH", "mUSDC", "ETH"] as const).map((t) => (
            <label key={t} className={styles.radio}>
              <input
                type="radio"
                name="withdraw-token"
                value={t}
                checked={token === t}
                onChange={() => setToken(t)}
              />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>
        <div className={ui.fieldGroup}>
          <label htmlFor="w-amt" className={ui.fieldLabel}>
            Amount ({token})
          </label>
          <input
            id="w-amt"
            className={ui.field}
            type="text"
            inputMode="decimal"
            value={amount}
            aria-invalid={(amount !== "" && !ok) || undefined}
            aria-describedby="w-bal"
            onChange={(e) => setAmount(e.target.value)}
          />
          <span id="w-bal" className={ui.small}>
            In your vault: {formatAmount(balance, decimals)} {source}
          </span>
        </div>
        <div className={styles.dialogActions}>
          <CancelButton disabled={tx.busy} />
          <button type="submit" className={`${ui.btn} ${ui.btnPollen}`} disabled={!ok || tx.busy}>
            {tx.label("Withdraw", "Withdraw…")}
          </button>
        </div>
        {tx.error && <p className={ui.error}>{tx.error}</p>}
      </form>
    </Dialog>
  );
}

function TopUpDialog({ ref, vault }: { ref: Ref<HTMLDialogElement>; vault: VaultState }) {
  const { walletEth } = useWallet();
  const [amount, setAmount] = useState("0.01");
  const tx = useTx();
  const wei = parseUnits(amount, 18);
  const ok = wei !== null && wei > 0n && (walletEth === undefined || wei <= walletEth);

  return (
    <Dialog ref={ref} title="Top up gas" onClose={tx.reset}>
      <form
        className={styles.dialogBody}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ok || tx.busy) return;
          const form = e.currentTarget;
          // A plain ETH transfer to the vault: receive() adds it to the tank.
          const steps: TxStep[] = [
            {
              apply: (v) => v && { ...v, tank: v.tank + wei! },
              walletDelta: -wei!,
              call: { address: vault.address, value: wei! },
            },
          ];
          // Then coverDebt() if the tank owes the proxy.
          if (vault.debt > 0n) {
            steps.push({
              apply: (v) => v && { ...v, tank: v.tank - v.debt, debt: 0n },
              walletDelta: 0n,
              call: txCall({ address: vault.address, abi: vaultAbi, functionName: "coverDebt", args: [] }),
            });
          }
          if (await tx.run(steps)) closeDialog(form);
        }}
      >
        <div className={ui.fieldGroup}>
          <label htmlFor="t-amt" className={ui.fieldLabel}>
            ETH to add
          </label>
          <input
            id="t-amt"
            className={ui.field}
            type="text"
            inputMode="decimal"
            value={amount}
            aria-invalid={!ok || undefined}
            aria-describedby="t-bal"
            onChange={(e) => setAmount(e.target.value)}
          />
          <span id="t-bal" className={ui.small}>
            In your wallet: {walletEth === undefined ? "…" : formatFixed(walletEth, 18, 3)} ETH
          </span>
        </div>
        <div className={styles.dialogActions}>
          <CancelButton disabled={tx.busy} />
          <button type="submit" className={`${ui.btn} ${ui.btnPollen}`} disabled={!ok || tx.busy}>
            {tx.label("Top up gas", "Top up gas…")}
          </button>
        </div>
        {tx.error && <p className={ui.error}>{tx.error}</p>}
      </form>
    </Dialog>
  );
}
