#!/usr/bin/env bash
# End-to-end test of script/proof/{swap,collect,report}.sh against a local anvil.
# FakeVault stands in for both the vault (CopyExecuted / CopySkipped) and the reactive
# contract (CopyRequested), so the log parsing and window logic run without testnet.
#
#   bash test/fixtures/proof-e2e.sh
set -euo pipefail
export PATH="$HOME/.foundry/bin:$HOME/.local/bin:$PATH"

CONTRACTS="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
P="$CONTRACTS/script/proof"
PORT="${PORT:-8546}"
export RPC="http://127.0.0.1:$PORT" LASNA_RPC="http://127.0.0.1:$PORT"
export PROOF_DIR; PROOF_DIR="$(mktemp -d)"
STORE="$PROOF_DIR/loops.31337.jsonl"

# anvil's well-known dev keys
K0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
K1=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d

fails=0
ok()   { echo "  ok   $*"; }
bad()  { echo "  FAIL $*"; fails=$(( fails + 1 )); }
check() { # check "description" jq-filter (run on the store, slurped)
  if jq -se "$2" "$STORE" >/dev/null; then ok "$1"; else bad "$1"; fi
}

echo "── syntax"
for f in lib.sh swap.sh collect.sh report.sh; do
  if bash -n "$P/$f"; then ok "bash -n $f"; else bad "bash -n $f"; fi
done

echo "── anvil on :$PORT"
anvil --port "$PORT" --silent &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null; rm -rf "$PROOF_DIR"' EXIT
for _ in $(seq 50); do cast block-number --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.2; done

deploy() {
  (cd "$CONTRACTS" && forge create test/fixtures/FakeVault.sol:FakeVault \
    --rpc-url "$RPC" --private-key "$K0" --broadcast --json) | sed -n 's/.*"deployedTo": *"\([^"]*\)".*/\1/p'
}
export VAULT REACTIVE
VAULT="$(deploy)"; REACTIVE="$(deploy)"
TRADER="$(cast wallet address "$K1")"
echo "  vault $VAULT  reactive $REACTIVE  trader $TRADER"

send()  { cast send "$@" --private-key "$K0" --rpc-url "$RPC" --json | jq -r .transactionHash; }
swap()  { cast send "$VAULT" 'swap()' --private-key "$K1" --rpc-url "$RPC" --json | jq -r .transactionHash; }
mine()  { cast rpc --rpc-url "$RPC" anvil_mine "$1" >/dev/null; }
later() { cast rpc --rpc-url "$RPC" evm_increaseTime "$1" >/dev/null; }

echo "── env checks"
if out="$(env -u VAULT bash "$P/collect.sh" 2>&1)"; then bad "collect.sh without VAULT should fail"
elif grep -q "VAULT is not set" <<<"$out"; then ok "missing VAULT: $out"; else bad "unexpected: $out"; fi
if out="$(env -u MUSDC -u TRADER_PK bash "$P/swap.sh" buy 2>&1)"; then bad "swap.sh buy without MUSDC should fail"
elif grep -q "MUSDC is not set" <<<"$out"; then ok "missing MUSDC: $out"; else bad "unexpected: $out"; fi

echo "── empty / missing / corrupt store (jq $(jq --version))"
count() { [[ -s "$STORE" ]] && jq -s 'length' "$STORE" || echo 0; }
expect_fail() { # expect_fail "description" "expected message" script
  local out
  if out="$(bash "$P/$3" 2>&1)"; then bad "$1: should fail"
  elif grep -qF "$2" <<<"$out"; then ok "$1"; else bad "$1: $out"; fi
}
rm -f "$STORE"
expect_fail "collect.sh, missing store" "no swaps recorded yet" collect.sh
expect_fail "report.sh, missing store"  "no swaps recorded yet" report.sh
: >"$STORE"
expect_fail "collect.sh, empty store"   "no swaps recorded yet" collect.sh
expect_fail "report.sh, empty store"    "no swaps recorded yet" report.sh
printf '\n\n' >"$STORE"
expect_fail "collect.sh, blank store"   "no swaps recorded yet" collect.sh
expect_fail "report.sh, blank store"    "no swaps recorded yet" report.sh
echo 'not json' >"$STORE"
expect_fail "collect.sh, corrupt store" "cannot parse" collect.sh
expect_fail "report.sh, corrupt store"  "cannot parse" report.sh

echo "── scenario"
: >"$STORE"   # empty store: the case jq 1.6 got wrong
# A: requested on "Lasna", then filled 5 blocks and ~2 s later
A="$(swap)"
out="$(bash "$P/swap.sh" record "$A" buy 1000000)"
n="$(count)"; [[ "$n" == 1 ]] && ok "empty store: 1st swap appended (1 record)" || bad "empty store: $n records after 1st swap: $out"
out="$(bash "$P/swap.sh" record "$A" buy 1000000)"
grep -q "already recorded" <<<"$out" && ok "same tx again: already recorded" || bad "same tx again: $out"
n="$(count)"; [[ "$n" == 1 ]] && ok "same tx again: still 1 record" || bad "same tx again: $n records"
out="$(bash "$P/swap.sh" record "${A^^}" buy 1000000 2>&1)" || true
n="$(count)"; [[ "$n" == 1 ]] && ok "same tx in upper case: still 1 record" || bad "upper-case tx: $n records: $out"
mine 3; later 2
REQ_A="$(send "$REACTIVE" 'request(address,address,uint256)' "$TRADER" "$VAULT" "$A")"
send "$VAULT" 'fill(address,uint256)' "$TRADER" "$A" >/dev/null
# B: skipped for Slippage (reason 11) in the next block
B="$(swap)"; bash "$P/swap.sh" record "$B" sell 300000000000000 >/dev/null
n="$(count)"; [[ "$n" == 2 ]] && ok "different tx: 2nd record appended" || bad "different tx: $n records"
send "$VAULT" 'skip(address,uint256,uint8)' "$TRADER" "$B" 11 >/dev/null
# decoy: a copy of some other swap must not be matched
send "$VAULT" 'fill(address,uint256)' "$TRADER" 0x00000000000000000000000000000000000000000000000000000000deadbeef >/dev/null
# C: filled 451 blocks later -> found in the third 200-block window
C="$(swap)"; bash "$P/swap.sh" record "$C" >/dev/null
mine 450
send "$VAULT" 'fill(address,uint256)' "$TRADER" "$C" >/dev/null
# E: filled 1,102 blocks later -> beyond the 5-window limit, stays pending
E="$(swap)"; bash "$P/swap.sh" record "$E" >/dev/null
mine 1101
send "$VAULT" 'fill(address,uint256)' "$TRADER" "$E" >/dev/null
# D: no copy yet
D="$(swap)"; bash "$P/swap.sh" record "$D" >/dev/null

out="$(bash "$P/swap.sh" record "$D")"
grep -q "already recorded" <<<"$out" && ok "duplicate record ignored" || bad "duplicate record: $out"

echo "── collect.sh (1st run)"
bash "$P/collect.sh" | sed 's/^/  │ /'
check "5 records"                    'length == 5'
check "A filled, 5 blocks behind"    '.[0] | .result == "filled" and .blocksBehind == 5 and .copyBlock == .swapBlock + 5'
check "A echo >= 2 s, whole-second"  '.[0] | .echoMs >= 2000 and .echoMs % 1000 == 0 and .precision == "s"'
check "A echo = copyMs - swapMs"     '.[0] | .echoMs == .copyMs - .swapMs'
check "A lasna tx = request tx"      ".[0].reactiveTx == \"$REQ_A\""
check "A trader recorded"            ".[0].trader == \"${TRADER,,}\" and .[0].direction == \"buy\" and .[0].amount == \"1000000\""
check "B skipped: Slippage"          '.[1] | .result == "skipped: Slippage" and .blocksBehind == 1'
check "C found in window 3"          '.[2] | .result == "filled" and .blocksBehind == 451'
check "E beyond 5 windows: pending"  '.[3] | .copyTx == null and .result == null'
check "D pending"                    '.[4] | .copyTx == null'
check "no decoy matched"             '[.[] | .copyTx // empty] | length == 3'

echo "── collect.sh (2nd run, after D's copy lands)"
send "$VAULT" 'fill(address,uint256)' "$TRADER" "$D" >/dev/null
bash "$P/collect.sh" | sed 's/^/  │ /'
check "D filled, 1 block behind"     '.[4] | .result == "filled" and .blocksBehind == 1'
check "A untouched"                  ".[0].reactiveTx == \"$REQ_A\" and .[0].blocksBehind == 5"

echo "── report.sh"
bash "$P/report.sh" | sed 's/^/  │ /'
R="$PROOF_DIR/REPORT.31337.md"
grep_r() { if grep -qF -- "$2" "$R"; then ok "$1"; else bad "$1 (missing: $2)"; fi; }
grep_r "counts"            "Swaps: **5** — filled 3, skipped 1, pending 1"
grep_r "whole-second note" "use whole-second block timestamps"
grep_r "skip row"          "| skipped: Slippage |"
grep_r "pending row"       "| pending | $(jq -s '.[3].swapBlock' "$STORE") | — | — | — | pending |"
grep_r "block time"        "Average block time:"
grep_r "verify footer"     "eth_getLogs"
grep_r "short hash"        "\`${A:0:8}…${A: -4}\`"
rows="$(grep -c '^| [0-9]' "$R")"
[[ "$rows" == 5 ]] && ok "5 table rows" || bad "table rows: $rows"

echo
if (( fails == 0 )); then echo "PASS"; else echo "$fails check(s) failed"; echo "── report"; cat "$R"; exit 1; fi
