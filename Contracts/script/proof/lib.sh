# Shared helpers for swap.sh / collect.sh / report.sh. Sourced, not run.
# Bash + cast + jq only.

# Foundry and a user-local jq may live outside the default PATH (e.g. WSL).
export PATH="$HOME/.foundry/bin:$HOME/.local/bin:$PATH"

PROOF_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACTS_DIR="$(cd "$PROOF_SCRIPT_DIR/../.." && pwd)"
PROOF_DIR="${PROOF_DIR:-$CONTRACTS_DIR/proof}"

RPC="${RPC:-https://sepolia.base.org}"
LASNA_RPC="${LASNA_RPC:-https://lasna-rpc.rnk.dev/}"
REACTIVE="${REACTIVE:-0xcA2D7f0504ba0Aec752370727b18437e5225C077}"

TOPIC_EXEC=0x46925a4ba6be5c7db117bc19487589fa0fa0c0c7eb6b5373f04a94b95ce31dc1
TOPIC_SKIP=0xba90ffe47d262630150c2b7d169b4d4bf4f9537ffdbdf410943298af60d6336f
TOPIC_REQ=0x485cf9ba7ec887fba72d7cd6dba186edf7fc51c48d888757a90306704aa896e2
SKIP_REASONS=(None Paused NotFollowing TokenNotAllowed NoPool NotASwap Cooldown ZeroSize PerTradeCap DailyCap InsufficientBalance Slippage SwapFailed)
WINDOW=200   # public RPCs cap eth_getLogs at 200 blocks per query

die() { echo "error: $*" >&2; exit 1; }
warn() { echo "warning: $*" >&2; }

need_tools() {
  command -v cast >/dev/null || die "cast not found. Install Foundry (https://getfoundry.sh) or add ~/.foundry/bin to PATH."
  command -v jq >/dev/null || die "jq not found. Install it (e.g. 'sudo apt install jq')."
}

# need_env NAME "what it is"
need_env() {
  [[ -n "${!1:-}" ]] || die "$1 is not set ($2). Example: export $1=0x..."
}

# Detect the chain once; sets CHAIN, EXPLORER, ROUTER_ADDR, STORE.
init_chain() {
  CHAIN="$(cast chain-id --rpc-url "$RPC")" || die "cannot reach RPC=$RPC"
  # Reactrade runs on Base Sepolia only. Any other chain id is treated as a local test
  # chain (e.g. anvil): no explorer links, and no router unless ROUTER is set.
  if [[ "$CHAIN" == 84532 ]]; then
    EXPLORER=https://sepolia.basescan.org
    ROUTER_ADDR=0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4
  else
    warn "RPC is chain $CHAIN, not Base Sepolia (84532); treating it as a local test chain"
    EXPLORER=""
    ROUTER_ADDR="${ROUTER:-}"
  fi
  mkdir -p "$PROOF_DIR"
  STORE="$PROOF_DIR/loops.$CHAIN.jsonl"
}

hex() { printf '0x%x' "$1"; }

# block_ms RPC NUMBER -> prints "<ms> <precision>" (precision is ms or s)
block_ms() {
  local b ms ts
  b="$(cast rpc --rpc-url "$1" eth_getBlockByNumber "$(hex "$2")" false)" || return 1
  # An unknown block comes back as null: no timestamp, so fail instead of doing math on "null".
  ts="$(jq -r '.timestamp // empty' <<<"$b")" || return 1
  [[ -n "$ts" ]] || return 1
  ms="$(jq -r '.timestampMs // empty' <<<"$b")" || return 1
  if [[ -n "$ms" ]]; then
    echo "$(( ms )) ms"
  else
    echo "$(( ts * 1000 )) s"
  fi
}

# store_count -> number of records in $STORE; 0 if it is missing, empty or blank.
# Fails (non-zero) if the store is not valid JSON lines. Counts with `jq -s length`,
# which prints a number on every jq version, never `jq -e`, which on jq 1.6 exits 0
# on empty input.
store_count() {
  [[ -s "$STORE" ]] || { echo 0; return 0; }
  jq -s 'length' "$STORE" || { echo "error: cannot parse $STORE" >&2; return 1; }
}

# first_log LOGS_JSON -> prints the first log (compact JSON), or nothing if there are none.
# Empty input or a non-array prints nothing; invalid JSON fails.
first_log() {
  jq -c 'if type == "array" and length > 0 then .[0] else empty end' <<<"$1"
}

# get_logs RPC ADDRESS FROM TO TOPICS_JSON -> prints the logs array
get_logs() {
  local filter
  filter="$(jq -cn --arg a "$2" --arg f "$(hex "$3")" --arg t "$(hex "$4")" --argjson tp "$5" \
    '[{address: $a, fromBlock: $f, toBlock: $t, topics: $tp}]')"
  cast rpc --rpc-url "$1" eth_getLogs "$filter" --raw
}

# short 0x1234567890...abcdef -> 0x1234ab…cdef
short() { local h="$1"; echo "${h:0:8}…${h: -4}"; }

# fmt_s MS -> seconds with one decimal (ms >= 0)
fmt_s() { local r=$(( ($1 + 50) / 100 )); echo "$(( r / 10 )).$(( r % 10 ))"; }

# store_patch SWAP_TX PATCH_JSON: merge PATCH into that record, rewriting through a temp file.
store_patch() {
  local tmp
  tmp="$(mktemp "$STORE.XXXXXX")"
  jq -c --arg h "$1" --argjson p "$2" 'if .swapTx == $h then . + $p else . end' "$STORE" >"$tmp"
  mv "$tmp" "$STORE"
}
