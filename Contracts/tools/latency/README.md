# Echo timer

Measures how long after a trader's swap each Reactrade copy lands, in milliseconds, from Base's `timestampMs` block times.

```bash
cd tools/latency && npm install
export BASE_SEPOLIA_RPC=https://sepolia.base.org FACTORY=0x... FROM_BLOCK=<factory deploy block>
# optional, adds the Lasna tx to each loop:
export LASNA_RPC=https://lasna-rpc.rnk.dev/ REACTIVE=0x...

npm run watch      # live: one line per copy as it lands
npm run backfill   # measure every copy since FROM_BLOCK
npm run report     # median / 90% / fastest / slowest + full-loop table → results/report.md
```

Every copy is appended once to `results/echoes.jsonl` (commit it: it's the evidence). If the RPC doesn't return `timestampMs`, records fall back to whole seconds and the report says so.
