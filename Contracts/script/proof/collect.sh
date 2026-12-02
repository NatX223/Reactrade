#!/usr/bin/env bash
# Find the vault's copy (and, best effort, the Lasna reactive tx) for every recorded swap
# that doesn't have one yet. Safe to re-run: pending swaps are picked up next time.
#
# Every log query is a window of at most 200 blocks anchored on a known block:
#   copy:  swapBlock .. swapBlock+199, then the next window, at most 5 windows
#   Lasna: walking back from the Lasna head, at most 25 windows
#
# Env: VAULT (required), RPC, LASNA_RPC, REACTIVE.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need_tools
need_env VAULT "the follower vault address"
init_chain
records="$(store_count)" || die "cannot read $STORE"
(( records > 0 )) || die "no swaps recorded yet ($STORE). Run swap.sh first."

COPY_WINDOWS=5
LASNA_WINDOWS=25

head_block="$(cast block-number --rpc-url "$RPC")"
lasna_head=""   # fetched lazily, once

# find_copy SWAP_TX SWAP_BLOCK -> prints the first matching log (JSON) or nothing
find_copy() {
  local from to logs log i
  for (( i = 0; i < COPY_WINDOWS; i++ )); do
    from=$(( $2 + i * WINDOW ))
    (( from <= head_block )) || return 0
    to=$(( from + WINDOW - 1 ))
    (( to <= head_block )) || to=$head_block
    logs="$(get_logs "$RPC" "$VAULT" "$from" "$to" "[[\"$TOPIC_EXEC\",\"$TOPIC_SKIP\"],null,\"$1\"]")" ||
      { warn "eth_getLogs failed on $RPC (blocks $from..$to)"; return 0; }
    log="$(first_log "$logs")" || { warn "unreadable eth_getLogs reply on $RPC (blocks $from..$to)"; return 0; }
    if [[ -n "$log" ]]; then
      echo "$log"
      return 0
    fi
  done
}

# find_request SWAP_TX -> prints the first CopyRequested log on Lasna (JSON) or nothing
find_request() {
  local from to logs log i
  for (( i = 0; i < LASNA_WINDOWS; i++ )); do
    to=$(( lasna_head - i * WINDOW ))
    (( to >= 0 )) || return 0
    from=$(( to - WINDOW + 1 ))
    (( from >= 0 )) || from=0
    logs="$(get_logs "$LASNA_RPC" "$REACTIVE" "$from" "$to" "[\"$TOPIC_REQ\",null,null,\"$1\"]")" ||
      { warn "eth_getLogs failed on Lasna (blocks $from..$to)"; return 0; }
    log="$(first_log "$logs")" || { warn "unreadable eth_getLogs reply on Lasna (blocks $from..$to)"; return 0; }
    if [[ -n "$log" ]]; then
      echo "$log"
      return 0
    fi
  done
}

mapfile -t pending < <(jq -r 'select(.copyTx == null) | [.swapTx, .swapBlock, .swapMs, .precision, (.reactiveTx // "")] | @tsv' "$STORE")
if (( ${#pending[@]} == 0 )); then
  echo "nothing to collect: every recorded swap already has its copy"
  exit 0
fi

found=0
for row in "${pending[@]}"; do
  IFS=$'\t' read -r swap_tx swap_block swap_ms precision reactive_tx <<<"$row"
  line="swap $(short "$swap_tx") →"

  if [[ -z "$reactive_tx" && -z "$lasna_head" ]]; then
    lasna_head="$(cast block-number --rpc-url "$LASNA_RPC" 2>/dev/null)" ||
      { warn "cannot reach LASNA_RPC=$LASNA_RPC; skipping Lasna lookups"; lasna_head=none; }
  fi
  if [[ -z "$reactive_tx" && "$lasna_head" != none ]]; then
    req="$(find_request "$swap_tx")"
    if [[ -n "$req" ]]; then
      reactive_tx="$(jq -r '.transactionHash' <<<"$req")"
      store_patch "$swap_tx" "$(jq -cn --arg tx "$reactive_tx" --argjson b "$(( $(jq -r '.blockNumber' <<<"$req") ))" \
        '{reactiveTx: $tx, reactiveBlock: $b}')"
    fi
  fi

  log="$(find_copy "$swap_tx" "$swap_block")"
  if [[ -z "$log" ]]; then
    echo "$line pending (copy not found in blocks $swap_block..$head_block yet; run collect.sh again)"
    continue
  fi

  copy_tx="$(jq -r '.transactionHash' <<<"$log")"
  copy_block="$(( $(jq -r '.blockNumber' <<<"$log") ))"
  if [[ "$(jq -r '.topics[0]' <<<"$log")" == "$TOPIC_EXEC" ]]; then
    result=filled
  else
    data="$(jq -r '.data' <<<"$log")"
    code=$(( 16#${data: -2} ))
    result="skipped: ${SKIP_REASONS[$code]:-Unknown($code)}"
  fi
  bm="$(block_ms "$RPC" "$copy_block")" || die "cannot read block $copy_block"
  read -r copy_ms copy_precision <<<"$bm"
  [[ "$copy_precision" == ms ]] || precision=s
  blocks_behind=$(( copy_block - swap_block ))
  echo_ms=$(( copy_ms - swap_ms ))

  store_patch "$swap_tx" "$(jq -cn --arg tx "$copy_tx" --argjson b "$copy_block" --argjson ms "$copy_ms" \
    --arg r "$result" --argjson bb "$blocks_behind" --argjson e "$echo_ms" --arg p "$precision" \
    '{copyTx: $tx, copyBlock: $b, copyMs: $ms, result: $r, blocksBehind: $bb, echoMs: $e, precision: $p}')"
  found=$(( found + 1 ))

  line+=" copy $(short "$copy_tx") ($blocks_behind blocks, +$(fmt_s "$echo_ms") s, $result)"
  [[ -z "$reactive_tx" ]] || line+="  lasna $(short "$reactive_tx")"
  echo "$line"
done

echo "found $found of ${#pending[@]} pending copies (${STORE#"$CONTRACTS_DIR"/})"
