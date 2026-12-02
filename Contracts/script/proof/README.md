# Copy-timing proof

Three commands that record each demo swap, find the vault's copy of it, and write a timing
report. They use only bash, `cast` (Foundry) and `jq`.

Public RPCs only answer `eth_getLogs` for **200 blocks at a time**, so nothing scans history.
Each query is a window of at most 200 blocks that starts at a block we already know:

- **copy:** starts at the swap's block, up to 5 windows forward
- **Lasna tx:** starts at the Lasna head, up to 25 windows back

## Setup

```bash
cd Contracts
set -a; source .env; set +a      # or export the values below by hand
```

| Var | Needed by | Default |
|---|---|---|
| `RPC` | all | `https://sepolia.base.org` |
| `VAULT` | collect, report | — (required) |
| `MUSDC`, `TRADER_PK` | swap (buy/sell) | — (required) |
| `LASNA_RPC` | collect | `https://lasna-rpc.rnk.dev/` |
| `REACTIVE` | collect | `0xcA2D7f0504ba0Aec752370727b18437e5225C077` |

Reactrade runs on Base Sepolia (chain 84532). Swaps are stored in
`proof/loops.84532.jsonl`, one JSON line per swap. Any other chain id, such as anvil in the
test below, is treated as a local test chain: the report has no explorer links.

## 1. Swap: make the trader trade and record it

```bash
bash script/proof/swap.sh buy            # 1 mUSDC → WETH   (or: buy <amount>)
bash script/proof/swap.sh sell           # 0.0003 WETH → mUSDC
bash script/proof/swap.sh record 0x…     # record a swap made elsewhere (e.g. in the app)
```
```
swapping: buy 1000000 on chain 84532
…forge output…
swap 0xaf46166ee08808fc790d5a871d8904c578ffd6de4e3d58e4a05a3b88e4703b4b
block 63460407  (recorded in proof/loops.84532.jsonl)
```

## 2. Collect: find each copy, plus the Lasna tx

```bash
bash script/proof/collect.sh
```
```
swap 0xaf4616…3b4b → copy 0x1c90e2…77a1 (6 blocks, +1.2 s, filled)  lasna 0x5be0d3…09f2
swap 0x3e1b07…c4d0 → copy 0x88a2f1…1e3c (5 blocks, +1.0 s, skipped: Cooldown)  lasna 0x0d71aa…b5e8
swap 0x9d02c5…4a11 → pending (copy not found in blocks 63460950..63460958 yet; run collect.sh again)
found 2 of 3 pending copies (proof/loops.84532.jsonl)
```
If a copy hasn't landed yet, the swap stays pending. Run collect.sh again a few seconds later.
The Lasna lookup is best effort: when it finds nothing, that column stays blank.

## 3. Report: work out the timings

```bash
bash script/proof/report.sh
```
```
- Chain: 84532 · vault `0xB2D9…`
- Swaps: **3** — filled 2, skipped 1, pending 0
- Echo over filled copies: **average 1.1 s**, median 1.1 s, fastest 1.0 s, slowest 1.2 s
- Blocks behind: average 5.5, median 5.5
- Average block time: 200.0 ms (measured over blocks 63459958–63460958)

wrote proof/REPORT.84532.md
```
`proof/REPORT.<chainid>.md` contains this summary and a table with one row per loop. Each
transaction in the table links to the block explorer, and Lasna transactions link to
reactscan. The footer gives the `cast` commands that check any row.

**Echo** is the block time of the copy minus the block time of the swap. On Base Sepolia,
blocks carry `timestampMs`, so echo is measured in real milliseconds. If an RPC has no
`timestampMs`, the scripts fall back to `timestamp × 1000` and mark those rows as
whole-second.

*The output above is illustrative. Hashes and numbers come from your own runs.*

## Test (local, no testnet)

```bash
bash test/fixtures/proof-e2e.sh
```
This test starts `anvil` and deploys `test/fixtures/FakeVault.sol`, which emits
`CopyExecuted`, `CopySkipped` and `CopyRequested` for any swap hash. It then runs all three
scripts and checks the results:

- a fill
- a skip with its reason
- a decoy event that must not match
- a copy found in the third window
- a copy beyond the 5-window limit, which stays pending
- a late copy, picked up on a re-run
- the report's counts and table
