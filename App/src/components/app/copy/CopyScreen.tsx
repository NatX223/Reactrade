"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AppNav } from "@/components/app/AppNav";
import { EchoDisc, Skeleton } from "@/components/app/bits";
import { ConnectPanel } from "@/components/app/StatePanel";
import ui from "@/components/app/ui.module.css";
import { vaultAbi, vaultFactoryAbi } from "@/lib/abis";
import { FACTORY, MOCK, TANK_BAR_FULL_WEI, TOKEN_ADDRESS } from "@/lib/contracts";
import { traderProfile } from "@/lib/data";
import type { Address, TokenRule, VaultState } from "@/lib/data/types";
import {
  buildFollowArgs,
  copiesFor,
  PRESET_KEYS,
  PRESETS,
  type FollowArgs,
  type LimitValues,
  type PresetKey,
} from "@/lib/follow";
import { formatFixed, formatInt, shortAddress } from "@/lib/format";
import { mockCreateVault, txCall, useWallet } from "@/lib/wallet";
import { useTx, type TxStep } from "../useTx";
import styles from "./Copy.module.css";

const eth = (wei: bigint) => formatFixed(wei, 18, 3);

export function CopyScreen({ address }: { address: Address }) {
  const profile = traderProfile(address);
  const { connected, vault } = useWallet();

  return (
    <>
      <AppNav tab="discover" />
      <main className={`${ui.main} ${styles.main}`}>
        <Link href={`/app/trader/${address}`} className={ui.back}>
          Back to {profile.name}
        </Link>
        <div className={styles.titleRow}>
          <EchoDisc size={44} tone={profile.demo ? profile.tone : "muted"} />
          <h1 className={ui.h1}>Copy {profile.name}</h1>
          <span className={ui.muted}>{shortAddress(address)}</span>
        </div>

        {vault === undefined ? (
          <div className={styles.form}>
            <div className={styles.formCol}>
              <Skeleton height={240} radius="var(--radius-panel)" />
              <Skeleton height={330} radius="var(--radius-panel)" />
            </div>
            <Skeleton height={560} radius="var(--radius-panel)" style={{ flex: "1 1 380px" }} />
          </div>
        ) : !connected ? (
          <ConnectPanel message={`Connect a wallet to copy ${profile.name}.`} />
        ) : (
          <SetupForm address={address} name={profile.name} vault={vault} />
        )}
      </main>
    </>
  );
}

const sameRule = (a: TokenRule, b: TokenRule) =>
  a.allowed === b.allowed && a.maxPerTrade === b.maxPerTrade && a.maxPerDay === b.maxPerDay;

/** The writes for each starting point, in order. Mock applies `apply`; chain sends `call`. */
function planWrites(trader: Address, args: FollowArgs, vault: VaultState | null): TxStep[] {
  if (!vault) {
    return [
      {
        apply: () => mockCreateVault({ trader, limits: args.limits, rules: args.rules }),
        walletDelta: -args.amount,
        call: txCall({
          address: FACTORY,
          abi: vaultFactoryAbi,
          functionName: "createVault",
          args: [
            trader,
            args.limits,
            [TOKEN_ADDRESS.mUSDC, TOKEN_ADDRESS.WETH],
            [args.rules.mUSDC, args.rules.WETH],
            args.gasPortion,
          ],
          value: args.amount,
        }),
      },
    ];
  }
  const at = { address: vault.address, abi: vaultAbi } as const;
  const plan: TxStep[] = [];
  const sameTrader = vault.trader?.toLowerCase() === trader.toLowerCase();
  if (vault.trader && !sameTrader) {
    plan.push({
      apply: (v) => v && { ...v, trader: null },
      call: txCall({ ...at, functionName: "unfollow", args: [] }),
    });
  }
  if (MOCK) {
    plan.push({ apply: (v) => v && { ...v, rules: args.rules } });
  } else {
    // One setTokenRule per token whose rule differs from what the vault holds.
    for (const t of ["mUSDC", "WETH"] as const) {
      if (sameRule(vault.rules[t], args.rules[t])) continue;
      plan.push({
        apply: (v) => v,
        call: txCall({ ...at, functionName: "setTokenRule", args: [TOKEN_ADDRESS[t], args.rules[t]] }),
      });
    }
  }
  plan.push({
    apply: (v) => v && { ...v, trader, limits: args.limits, paused: false },
    // follow() reverts AlreadyFollowing for the current trader; editing limits uses updateLimits.
    call:
      sameTrader
        ? txCall({ ...at, functionName: "updateLimits", args: [args.limits] })
        : txCall({ ...at, functionName: "follow", args: [trader, args.limits] }),
  });
  if (args.amount > 0n) {
    plan.push({
      apply: (v) =>
        v && {
          ...v,
          tank: v.tank + args.gasPortion,
          balances: { ...v.balances, WETH: v.balances.WETH + args.amount - args.gasPortion },
        },
      walletDelta: -args.amount,
      call: txCall({ ...at, functionName: "fund", args: [args.gasPortion], value: args.amount }),
    });
  }
  return plan;
}

function SetupForm({ address, name, vault }: { address: Address; name: string; vault: VaultState | null }) {
  const router = useRouter();
  const { walletEth, grant } = useWallet();
  const tx = useTx();

  const [preset, setPreset] = useState<PresetKey | "custom">("balanced");
  const [custom, setCustom] = useState<LimitValues | null>(null);
  const [advOpen, setAdvOpen] = useState(false);
  const [tokens, setTokens] = useState({ WETH: true, mUSDC: true });
  const [amount, setAmount] = useState("0.10");
  const [gasPct, setGasPct] = useState(10);

  const v: LimitValues = custom ?? PRESETS[preset as PresetKey];
  const setField = (key: keyof LimitValues) => (value: string) => {
    setCustom({ ...v, [key]: value });
    setPreset("custom");
  };

  const { args, errors } = buildFollowArgs({ ...v, tokens, amount, gasPct });
  const overBalance = !!args && walletEth !== undefined && args.amount > walletEth;
  const amountWei = args?.amount ?? 0n;
  const gasWei = args?.gasPortion ?? 0n;
  const tradingWei = amountWei - gasWei;

  const showGrant = !vault && !!grant?.willPay;
  const tank = vault ? vault.tank + gasWei : gasWei + (showGrant ? grant!.gas : 0n);
  const tankW = Math.min(100, Number((tank * 1000n) / TANK_BAR_FULL_WEI) / 10);
  const otherTrader =
    vault?.trader && vault.trader.toLowerCase() !== address.toLowerCase() ? vault.trader : null;

  const plan = args ? planWrites(address, args, vault) : [];
  // Stays busy after success while the router moves to Your copy.
  const busy = tx.busy || tx.phase === "success";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!args || busy || overBalance) return;
    if (await tx.run(plan)) router.push("/app/vault");
  }

  const cta = tx.phase === "success" ? "Creating your vault…" : tx.label(
    vault ? "Start copying" : "Create vault and start copying",
    "Creating your vault…",
  );

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.formCol}>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>How closely to copy</legend>
          <div className={styles.presets}>
            {PRESET_KEYS.map((k) => {
              const p = PRESETS[k];
              return (
                <button
                  key={k}
                  type="button"
                  className={styles.preset}
                  aria-pressed={preset === k}
                  onClick={() => {
                    setPreset(k);
                    setCustom(null);
                  }}
                >
                  <span className={styles.presetHead}>
                    <span className={styles.presetName}>{p.name}</span>
                    <span className={styles.presetDot} aria-hidden="true" />
                  </span>
                  <span className={styles.presetBlurb}>{p.blurb}</span>
                  <span className={styles.presetSummary}>
                    {p.size}% of their size, {p.slip}% max slippage
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={styles.advToggle}
            aria-expanded={advOpen}
            aria-controls="advanced"
            onClick={() => setAdvOpen((o) => !o)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className={styles.chevron}>
              <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Advanced limits{preset === "custom" ? " (custom)" : ""}
          </button>
          {advOpen && (
            <div id="advanced" className={styles.advanced}>
              <Field id="f-size" label="Share of their size (%)" mode="decimal" value={v.size} onChange={setField("size")} invalid={errors.size} />
              <Field id="f-slip" label="Max slippage (%)" mode="decimal" value={v.slip} onChange={setField("slip")} invalid={errors.slip} />
              <Field id="f-cool" label="Wait between copies (s)" mode="numeric" value={v.cool} onChange={setField("cool")} invalid={errors.cool} />
              <Field id="f-trade" label="Per trade, up to (mUSDC)" mode="decimal" value={v.perTrade} onChange={setField("perTrade")} invalid={errors.perTrade} />
              <Field id="f-day" label="Per day, up to (mUSDC)" mode="decimal" value={v.perDay} onChange={setField("perDay")} invalid={errors.perDay} />
              <fieldset className={styles.tokens}>
                <legend>Tokens it may trade</legend>
                {(["WETH", "mUSDC"] as const).map((t) => (
                  <label key={t} className={styles.check}>
                    <input
                      type="checkbox"
                      checked={tokens[t]}
                      onChange={() => setTokens((s) => ({ ...s, [t]: !s[t] }))}
                    />
                    {t}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </fieldset>

        <fieldset className={styles.fieldset} style={{ gap: 16 }}>
          <legend className={styles.legend}>Fund your vault</legend>
          <div className={styles.fund}>
            <FundSplit
              amount={amount}
              setAmount={setAmount}
              gasPct={gasPct}
              setGasPct={setGasPct}
              tradingWei={tradingWei}
              gasWei={gasWei}
              walletEth={walletEth}
              invalid={!!errors.amount || overBalance}
            />
            {showGrant && (
              <div className={styles.grant}>
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" style={{ flex: "none", marginTop: 1 }}>
                  <circle cx="11" cy="11" r="9" fill="none" stroke="var(--pollen)" strokeWidth="1.8" />
                  <path d="M11 6v6M11 15.5v.5" stroke="var(--pollen)" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <p>
                  <strong>Starter grant for new vaults:</strong> {eth(grant!.gas)} ETH of gas and{" "}
                  {formatFixed(grant!.starterUsdc, 6, 0)} mUSDC to test with, from Reactrade. One
                  per wallet, while the testnet pool lasts. You can follow with no ETH added.
                </p>
              </div>
            )}
          </div>
        </fieldset>
      </div>

      <aside className={styles.summary}>
        <h2 className={styles.summaryTitle}>
          {plan.length > 1 ? `In ${plan.length} transactions` : "In one transaction"}
        </h2>
        <p className={styles.summaryText}>
          You&apos;ll copy {name} at <strong>{v.size}%</strong> of their size, skip anything that
          slips more than <strong>{v.slip}%</strong>, and spend at most{" "}
          <strong>{v.perDay} mUSDC</strong> a day.
        </p>
        <ol className={styles.steps}>
          {!vault && <li>Create your vault. Only you can withdraw from it.</li>}
          {showGrant && (
            <li>
              Add the starter grant: {eth(grant!.gas)} ETH gas and{" "}
              {formatFixed(grant!.starterUsdc, 6, 0)} mUSDC.
            </li>
          )}
          {(!vault || amountWei > 0n) && (
            <li>
              Wrap {eth(tradingWei)} ETH for trading and keep {eth(gasWei)} ETH as gas.
            </li>
          )}
          <li>Start copying {name}.</li>
        </ol>
        <div className={styles.tank}>
          <div className={styles.tankHead}>
            <span>Gas tank after setup</span>
            <span>{eth(tank)} ETH</span>
          </div>
          <div className={ui.bar}>
            <span className={ui.barFill} style={{ width: `${tankW}%` }} />
          </div>
          <span style={{ fontSize: 15, fontWeight: 700 }}>
            About {formatInt(copiesFor(tank))} copies before you need to top up
          </span>
        </div>
        {otherTrader && (
          <p className={styles.warn}>
            Your vault is copying {traderProfile(otherTrader).name}. Starting this stops that.
          </p>
        )}
        <button
          type="submit"
          className={ui.cta}
          disabled={busy || !args || overBalance}
          aria-live="polite"
        >
          {cta}
        </button>
        {tx.error && <p className={ui.error}>{tx.error}</p>}
        <p className={ui.small}>
          Pause or unfollow any time. Withdraw any time, even while paused. The copy estimate
          assumes typical testnet callback gas.
        </p>
      </aside>
    </form>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  mode,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  mode: "decimal" | "numeric";
  invalid?: boolean;
}) {
  return (
    <div className={ui.fieldGroup}>
      <label htmlFor={id} className={ui.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        className={ui.field}
        type="text"
        inputMode={mode}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** ETH amount and the gas split. Shared with the Add funds dialog. */
export function FundSplit({
  amount,
  setAmount,
  gasPct,
  setGasPct,
  tradingWei,
  gasWei,
  walletEth,
  invalid,
  idPrefix = "f",
}: {
  amount: string;
  setAmount: (v: string) => void;
  gasPct: number;
  setGasPct: (v: number) => void;
  tradingWei: bigint;
  gasWei: bigint;
  walletEth: bigint | undefined;
  invalid?: boolean;
  idPrefix?: string;
}) {
  return (
    <>
      <div className={styles.amountRow}>
        <div className={ui.fieldGroup}>
          <label htmlFor={`${idPrefix}-amt`} className={ui.fieldLabel}>
            ETH to add (optional)
          </label>
          <input
            id={`${idPrefix}-amt`}
            className={`${ui.field} ${styles.amountInput}`}
            type="text"
            inputMode="decimal"
            value={amount}
            aria-invalid={invalid || undefined}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <span className={ui.small}>
          In your wallet: {walletEth === undefined ? "…" : eth(walletEth)} ETH
        </span>
      </div>
      <div className={styles.split}>
        <div className={styles.splitHead}>
          <label htmlFor={`${idPrefix}-split`} className={ui.fieldLabel}>
            How much becomes gas for copies
          </label>
          <span style={{ fontWeight: 800 }}>{gasPct}%</span>
        </div>
        <input
          id={`${idPrefix}-split`}
          className={ui.range}
          type="range"
          min={5}
          max={50}
          step={5}
          value={gasPct}
          onChange={(e) => setGasPct(Number(e.target.value))}
        />
        <div className={styles.splitBar} aria-hidden="true">
          <span style={{ width: `${100 - gasPct}%`, background: "var(--echo-ink)" }} />
          <span style={{ width: `${gasPct}%`, background: "var(--pollen)" }} />
        </div>
        <div className={styles.splitLegend}>
          <span>
            <span className={styles.key} style={{ background: "var(--echo-ink)" }} />
            Trading: <strong>{eth(tradingWei)} ETH</strong> as WETH
          </span>
          <span>
            <span className={styles.key} style={{ background: "var(--pollen)" }} />
            Gas: <strong>{eth(gasWei)} ETH</strong>
          </span>
        </div>
      </div>
    </>
  );
}
