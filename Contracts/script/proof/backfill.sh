#!/usr/bin/env bash
# Record every past DemoSwap router swap found in broadcast/ (safe to re-run).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
for f in broadcast/DemoSwap.s.sol/84532/run-*.json; do
  jq -r '.transactions[] | select((.transaction.to // "") | ascii_downcase == "0x94cc0aac535ccdb3c01d6787d6413c739ae12bc4") | .hash' "$f"
done | sort -u | while read -r TX; do
  script/proof/swap.sh record "$TX"
done