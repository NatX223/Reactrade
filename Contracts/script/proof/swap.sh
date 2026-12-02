#!/usr/bin/env bash
# Make the trader swap through the Uniswap router and record the swap for collect.sh.
#
#   swap.sh buy  [amount]              spend mUSDC (6 decimals), default 1000000 = 1 mUSDC
#   swap.sh sell [amount]              spend WETH (wei), default 300000000000000 = 0.0003 WETH
#   swap.sh record <txhash> [dir] [amount]
#                                      record a swap that already happened (e.g. made in the app)
#
# Env: RPC (default Base Sepolia), MUSDC and TRADER_PK (buy/sell only).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() { sed -n '2,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2; exit 1; }

need_tools
mode="${1:-}"
case "$mode" in
  buy)  amount="${2:-1000000}" ;;
  sell) amount="${2:-300000000000000}" ;;
  record) [[ -n "${2:-}" ]] || usage ;;
  *) usage ;;
esac
init_chain

if [[ "$mode" == record ]]; then
  swap_tx="$2"; direction="${3:-}"; amount="${4:-}"
else
  need_env MUSDC "the mock USDC token address"
  need_env TRADER_PK "the demo trader's private key"
  [[ -n "$ROUTER_ADDR" ]] || die "no Uniswap router known for chain $CHAIN (set ROUTER=0x...)"
  direction="$mode"
  echo "swapping: $direction $amount on chain $CHAIN"
  (cd "$CONTRACTS_DIR" && USDC="$MUSDC" DIRECTION="$direction" AMOUNT="$amount" \
    forge script script/DemoSwap.s.sol --rpc-url "$RPC" --broadcast --private-key "$TRADER_PK")

  run="$CONTRACTS_DIR/broadcast/DemoSwap.s.sol/$CHAIN/run-latest.json"
  [[ -f "$run" ]] || die "broadcast file not found: $run"
  swap_tx="$(jq -r --arg r "${ROUTER_ADDR,,}" \
    '[.transactions[] | select((.transaction.to // "" | ascii_downcase) == $r) | .hash] | last // empty' "$run")"
  [[ -n "$swap_tx" ]] || die "no transaction to the router ($ROUTER_ADDR) in $run"
fi
swap_tx="${swap_tx,,}"

receipt="$(cast receipt "$swap_tx" --rpc-url "$RPC" --json)" || die "no receipt for $swap_tx on chain $CHAIN"
[[ "$(jq -r '.status' <<<"$receipt")" == 0x1 ]] || die "swap $swap_tx reverted; nothing to copy"
swap_block="$(( $(jq -r '.blockNumber' <<<"$receipt") ))"
trader="$(jq -r '.from' <<<"$receipt")"
bm="$(block_ms "$RPC" "$swap_block")" || die "cannot read block $swap_block"
read -r swap_ms precision <<<"$bm"

touch "$STORE"
# Records are written by `jq -c` below with a lowercased hash, so an existing record contains
# exactly "swapTx":"0x…". Plain grep: `jq -e select(...)` exits 0 on an empty file with jq 1.6,
# which made every swap look "already recorded".
if grep -qiF "\"swapTx\":\"$swap_tx\"" "$STORE"; then
  echo "already recorded: $swap_tx (block $swap_block)"
  exit 0
fi

jq -cn --argjson chain "$CHAIN" --arg tx "$swap_tx" --arg trader "$trader" \
  --arg dir "$direction" --arg amount "$amount" --argjson block "$swap_block" \
  --argjson ms "$swap_ms" --arg p "$precision" '{
    chain: $chain, swapTx: $tx, trader: $trader,
    direction: (if $dir == "" then null else $dir end),
    amount: (if $amount == "" then null else $amount end),
    swapBlock: $block, swapMs: $ms, precision: $p,
    copyTx: null, copyBlock: null, copyMs: null, result: null,
    blocksBehind: null, echoMs: null, reactiveTx: null, reactiveBlock: null
  }' >>"$STORE"

echo "swap $swap_tx"
echo "block $swap_block  (recorded in ${STORE#"$CONTRACTS_DIR"/})"
