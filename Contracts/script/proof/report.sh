#!/usr/bin/env bash
# Work out the copy timings from loops.<chainid>.jsonl and write REPORT.<chainid>.md.
# Echo = block time of the copy − block time of the trader's swap.
#
# Env: VAULT (required, for the verify commands), RPC.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need_tools
need_env VAULT "the follower vault address"
init_chain
records="$(store_count)" || die "cannot read $STORE"
(( records > 0 )) || die "no swaps recorded yet ($STORE). Run swap.sh, then collect.sh."
REPORT="$PROOF_DIR/REPORT.$CHAIN.md"

# ── Average block time over the last 1,000 blocks ──────────────────────────
head_block="$(cast block-number --rpc-url "$RPC")"
span=$(( head_block < 1000 ? head_block : 1000 ))
if (( span > 0 )); then
  t1="$(cast block "$head_block" -f timestamp --rpc-url "$RPC")"
  t0="$(cast block $(( head_block - span )) -f timestamp --rpc-url "$RPC")"
  bt_x10=$(( (t1 - t0) * 10000 / span ))   # average block time in tenths of a ms
  block_time="$(( bt_x10 / 10 )).$(( bt_x10 % 10 )) ms (measured over blocks $(( head_block - span ))–$head_block)"
else
  block_time="n/a (chain has no history)"
fi

# ── Summary numbers (jq) ───────────────────────────────────────────────────
JQ_LIB='
  def d1: ((. * 10) | round) as $r | "\(($r / 10) | floor).\($r % 10)";
  def s1: (. / 1000) | d1;
  def med: sort | length as $n
    | if $n == 0 then null
      elif $n % 2 == 1 then .[($n - 1) / 2 | floor]
      else (.[$n / 2 - 1] + .[$n / 2]) / 2 end;
  def short: "\(.[0:8])…\(.[-4:])";
'
stats="$(jq -s "$JQ_LIB"'
  [.[] | select(.result == "filled")] as $f
  | ($f | map(.echoMs)) as $e
  | ($f | map(.blocksBehind)) as $b
  | {
      total: length,
      filled: ($f | length),
      skipped: ([.[] | select((.result // "") | startswith("skipped"))] | length),
      pending: ([.[] | select(.copyTx == null)] | length),
      wholeSec: ([.[] | select(.precision == "s")] | length),
      avg:  (if ($e | length) > 0 then ($e | add / length | s1) else null end),
      med:  (if ($e | length) > 0 then ($e | med | s1) else null end),
      min:  (if ($e | length) > 0 then ($e | min | s1) else null end),
      max:  (if ($e | length) > 0 then ($e | max | s1) else null end),
      bavg: (if ($b | length) > 0 then ($b | add / length | d1) else null end),
      bmed: (if ($b | length) > 0 then ($b | med | d1) else null end)
    }' "$STORE")"
s() { jq -r ".$1 // \"—\"" <<<"$stats"; }

summary="- Chain: $CHAIN · vault \`$VAULT\`
- Swaps: **$(s total)** — filled $(s filled), skipped $(s skipped), pending $(s pending)"
if [[ "$(s filled)" != 0 ]]; then
  summary+="
- Echo over filled copies: **average $(s avg) s**, median $(s med) s, fastest $(s min) s, slowest $(s max) s
- Blocks behind: average $(s bavg), median $(s bmed)"
else
  summary+="
- No filled copies yet, so no echo timings."
fi
summary+="
- Average block time: $block_time"
if [[ "$(s wholeSec)" != 0 ]]; then
  summary+="
- **Note:** $(s wholeSec) record(s) use whole-second block timestamps (this RPC returns no \`timestampMs\`). Their echo times are whole seconds, not millisecond measurements; they are marked † below."
fi

# ── Table ──────────────────────────────────────────────────────────────────
rows="$(jq -rs --arg ex "$EXPLORER" "$JQ_LIB"'
  def link($base): if . == null then "—"
                   elif $base == "" then "`\(short)`"
                   else "[`\(short)`](\($base)/tx/\(.))" end;
  to_entries[] | .key as $i | .value
  | "| \($i + 1) | \(.swapTx | link($ex)) | \(.reactiveTx | link("https://lasna.reactscan.net"))"
    + " | \(if .copyTx == null then "pending" else (.copyTx | link($ex)) end)"
    + " | \(.swapBlock) | \(.copyBlock // "—") | \(.blocksBehind // "—")"
    + " | \(if .echoMs == null then "—" else "+\(.echoMs | s1) s\(if .precision == "s" then " †" else "" end)" end)"
    + " | \(.result // "pending") |"' "$STORE")"

# ── Verify example (first row with a copy, else first row) ─────────────────
ex="$(jq -cs '(map(select(.copyTx != null)) + .)[0]' "$STORE")"
ex_swap="$(jq -r .swapTx <<<"$ex")"
ex_sb="$(jq -r .swapBlock <<<"$ex")"
ex_copy="$(jq -r '.copyTx // "<copyTx>"' <<<"$ex")"
ex_cb="$(jq -r '.copyBlock // empty' <<<"$ex")"
ex_cb_hex="$( [[ -n "$ex_cb" ]] && hex "$ex_cb" || echo "<copyBlock hex>" )"
ex_filter="[{\"address\":\"$VAULT\",\"fromBlock\":\"$(hex "$ex_sb")\",\"toBlock\":\"$(hex $(( ex_sb + WINDOW - 1 )))\",\"topics\":[[\"$TOPIC_EXEC\",\"$TOPIC_SKIP\"],null,\"$ex_swap\"]}]"

cat >"$REPORT" <<EOF
# Reactrade copy timings — chain $CHAIN

Generated $(date -u '+%Y-%m-%d %H:%M UTC') from \`proof/loops.$CHAIN.jsonl\`.

## Summary

$summary

## Loops

| # | Trader swap | Reactive (Lasna) | Copy | Swap block | Copy block | Blocks behind | Echo | Result |
|---|---|---|---|---|---|---|---|---|
$rows

$( if [[ "$(s wholeSec)" != 0 ]]; then echo "† whole-second block timestamps; echo is a multiple of 1 s."; fi )

## How to verify any row

**Echo = block time of the copy − block time of the trader's swap.** Both come from the
block headers (\`timestampMs\` where the chain provides it, otherwise \`timestamp × 1000\`).
Example with row values (swap \`$ex_swap\`):

\`\`\`bash
RPC=$RPC

# 1. The trader's swap: status, sender, block
cast receipt $ex_swap --rpc-url \$RPC

# 2. The vault's copy: CopyExecuted / CopySkipped with topic2 = swap tx, in the 200-block window after the swap
cast rpc --rpc-url \$RPC eth_getLogs '$ex_filter' --raw | jq

# 3. The copy receipt
cast receipt $ex_copy --rpc-url \$RPC

# 4. Block times (ms) of the swap block and the copy block
cast rpc --rpc-url \$RPC eth_getBlockByNumber $(hex "$ex_sb") false | jq '{number, timestamp, timestampMs}'
cast rpc --rpc-url \$RPC eth_getBlockByNumber $ex_cb_hex false | jq '{number, timestamp, timestampMs}'
\`\`\`

The Lasna column links the reactive transaction that emitted \`CopyRequested\` (topic3 = swap tx) on
the Reactive Network; it is best effort and may be blank.
EOF

echo "$summary"
echo
echo "wrote ${REPORT#"$CONTRACTS_DIR"/}"
