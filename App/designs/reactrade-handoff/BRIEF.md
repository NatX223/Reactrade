# Build brief: Reactrade app

Build the Reactrade app: four screens that let someone pick a wallet, copy its swaps into their own vault, and watch each copy land about a second later. Match the designs in `reference/` exactly (layout, copy, colours, type, motion), then wire them to the contracts on Base Sepolia.

Reactrade copies any wallet's Uniswap v3 swaps into the user's own vault via Reactive Network. The brand idea is "every move leaves an echo": the trader's trade is the solid shape, your copy is its echo landing a moment later. Read `reference/design-system.md` first.

This sits next to the landing page (separate handoff, already built or in progress). Same repo, same tokens, same `EchoType` component.

## What's in this folder

| Path | What it is |
|---|---|
| `reference/Main.dc.html` | **Discover**: paste-any-wallet lookup, demo trader cards, "Most copied" leaderboard. |
| `reference/Trader.dc.html` | **Trader**: one wallet's stats, recent swaps with their echoes, echo-time histogram, "Copy Swing" CTA. |
| `reference/Follow.dc.html` | **Copy (setup)**: presets, advanced limits, funding split, starter grant note, one-transaction summary. |
| `reference/Activity.dc.html` | **Your copy**: pause toggle, results, live copy feed, vault balances, gas tank, limits. |
| `reference/tokens.json` | Design tokens. The app uses the **Night** theme only. |
| `reference/design-system.md` | Brand rules: echo type, motion, colour, voice. |
| `abis/*.json` | ABIs for `VaultFactory`, `Vault`, `CopyReactive`, `MockUSDC` (compiled from the final contracts). |
| `contracts/` | `IVault.sol`, `IVaultFactory.sol`, `ReactradeTypes.sol`: the interfaces with comments. Read these for what each call does. |

Each `.dc.html` is a self-contained design file: markup with inline styles, a `<helmet>` block with CSS, and a `class Component` script whose `renderVals()` computes every dynamic value. `{{name}}` holes are values from `renderVals()`; `<sc-for>` is a loop, `<sc-if>` a conditional. Treat them as the spec, not code to paste. The numbers in them are sample data.

## Stack

- Next.js (App Router) + TypeScript, in the same app as the landing page.
- Styling: the CSS custom properties already generated from `tokens.json`. Token names in components, never raw hex.
- Font: Anybody via `next/font/google` with `axes: ['wdth']` (already set up for the landing page).
- Wallet: **RainbowKit + wagmi + viem**, Base Sepolia (84532) only. Restyle RainbowKit's `ConnectButton.Custom` to the pill in the nav (`raised` fill, 40px, 999px radius). Wrong network → the network pill shows "Switch to Base Sepolia" and switches on click.
- Data fetching: TanStack Query (comes with wagmi).
- Desktop first. Must still work down to 390px without horizontal scroll, but desktop is what gets judged.

## Routes

| Route | Screen | Nav tab |
|---|---|---|
| `/app` | Discover | Discover |
| `/app/trader/[address]` | Trader | Discover |
| `/app/trader/[address]/copy` | Copy (setup) | Discover |
| `/app/vault` | Your copy | Your copy |

The landing page's "Open app" / "Follow wallet" go to `/app` (pass a pasted address on to `/app/trader/[address]`).

## Build order

1. **Screens on mock data.** Build all four screens against a typed data layer (`lib/data/`) that returns the sample data from the designs. Get them pixel-matched first.
2. **Contract wiring.** Swap the mock layer for real reads and writes (below). Keep the mock layer behind a flag (`NEXT_PUBLIC_MOCK=1`) so the UI can be shown before deployment.
3. **Stats.** Leaderboard, echo times and histograms come from the indexer (see "Data" below). Until it exists, those parts stay on mock data.

## Contracts

Addresses go in `lib/contracts.ts`, read from env. They aren't deployed yet; leave them as env placeholders.

```
NEXT_PUBLIC_FACTORY=0x…        # VaultFactory, Base Sepolia
NEXT_PUBLIC_MUSDC=0x…          # MockUSDC (6 decimals)
NEXT_PUBLIC_WETH=0x4200000000000000000000000000000000000006
NEXT_PUBLIC_DEMO_TRADERS=Steady:0x…,Swing:0x…,Scalper:0x…
```

Types (`ReactradeTypes.sol`):

```solidity
struct Limits { uint16 sizeBps; uint16 maxSlippageBps; uint32 cooldown; }
struct TokenRule { bool allowed; uint128 maxPerTrade; uint128 maxPerDay; }
```

### Discover (`Main`)

- Demo trader cards: names and addresses from `NEXT_PUBLIC_DEMO_TRADERS`. Stats from the indexer (mock until then).
- Lookup: validate `^0x[0-9a-fA-F]{40}$` (copy already in the design). A valid address shows the result row; clicking it goes to `/app/trader/[address]`.
- "Most copied": indexer.

### Trader

- Address from the route. Name = demo name if it's a demo trader, else the shortened address (6…4), and no "Demo trader" pill.
- "Copy {name}" → `/app/trader/[address]/copy`. If the connected wallet's vault already follows this trader, the button reads "You're copying {name}" and goes to `/app/vault`.
- Stats, recent swaps and histogram: indexer.

### Copy (setup), `Follow`

Read first:
- `factory.vaultOf(account)`: does the user already have a vault?
- `factory.grantEnabled()`, `factory.hasClaimedGrant(account)`, `factory.gasGrant()`, `factory.starterTokens()`, and the factory's ETH balance ≥ `gasGrant`. Show the starter grant box (and step 2 in the summary) only if all of these say the grant will pay.
- Wallet ETH balance for "In your wallet".

Convert the form to contract args:
- `sizeBps = size% × 100`, `maxSlippageBps = slippage% × 100`, `cooldown = seconds`.
- Token rules: one entry per token. Unchecked → `{ allowed: false, 0, 0 }`. mUSDC caps are the form values × 1e6. The design only asks for caps in mUSDC, so WETH caps = mUSDC cap ÷ 3000, in wei (state this as a constant `WETH_PER_USDC_REFERENCE` in code).
- `amount` = ETH to add (may be 0). `gasPortion = amount × gasPct / 100`.

Write:
- **No vault yet:** one tx, `factory.createVault{ value: amount }(trader, limits, [mUSDC, WETH], [usdcRule, wethRule], gasPortion)`. This creates the vault, pays the grant, wraps the rest and follows.
- **Has a vault, not following anyone:** `vault.setTokenRule(...)` for each changed rule, then `vault.follow(trader, limits)`, then `vault.fund{ value }(gasPortion)` if amount > 0. Batch with `useSendCalls` if the wallet supports it, otherwise sequential with a step counter on the button ("Step 1 of 3").
- **Following someone else:** say so above the CTA ("Your vault is copying {other}. Starting this stops that.") and run `vault.unfollow()` first.

CTA states: "Create vault and start copying" (or "Start copying" with an existing vault) → "Confirm in your wallet" → "Creating your vault…" → on success, go to `/app/vault`. On revert, show the decoded error under the CTA in `loss` and keep the form.

"Gas tank after setup" = `gasPortion + grant gas`. "About N copies" = tank ÷ `COPY_GAS_COST_ETH` (constant, start at 0.00008, tune after the first testnet runs).

### Your copy (`Activity`), `/app/vault`

Reads (vault = `factory.vaultOf(account)`):
- `vault.trader()`, `vault.paused()`, `vault.limits()`, `vault.lastCopyAt()`
- `vault.gasStatus()` → `(tank, debt)`
- `vault.spentToday(mUSDC)` for "Spent today"
- `IERC20(WETH).balanceOf(vault)`, `IERC20(mUSDC).balanceOf(vault)`

Writes:
- Pause toggle → `vault.setPaused(bool)`. The design's "Pausing…" state is the pending tx.
- Unfollow → `vault.unfollow()`, then show the empty state.
- Add funds → dialog: ETH amount + gas split slider (same as the setup screen) → `vault.fund{ value }(gasPortion)`. Also allow depositing mUSDC: `approve` then `vault.deposit(mUSDC, amount)`.
- Withdraw → dialog: token (WETH, mUSDC, or ETH) + amount. WETH/mUSDC → `vault.withdraw(token, amount, account)`. ETH → `vault.unwrap(amount, account)`.
- Top up gas → plain ETH transfer to the vault address (the vault's `receive()` adds it to the gas tank). If `debt > 0`, follow with `vault.coverDebt()`.

The feed:
- Filled rows: `CopyExecuted(trader, originTxHash, tokenIn, tokenOut, traderAmountIn, traderAmountOut, amountIn, amountOut, originBlock)` from the vault.
- Skipped rows: `CopySkipped(trader, originTxHash, reason)`.
- "Their tx" links to `https://sepolia.basescan.org/tx/{originTxHash}`; "Your tx" to the log's tx.
- Live: `watchContractEvent` on the vault for both events. The "Copying through Reactive…" waiting row appears when the trader's swap is seen (indexer push, or watching the trader's Transfer logs) and is replaced when the matching `originTxHash` event arrives.

Skip reasons (`SkipReason` enum, in order) → the note shown in the row:

| # | Enum | Note |
|---|---|---|
| 1 | Paused | paused |
| 2 | NotFollowing | no longer following this trader |
| 3 | TokenNotAllowed | {token} isn't on your token list |
| 4 | NoPool | pair not supported |
| 5 | NotASwap | not a Uniswap swap |
| 6 | Cooldown | wait between copies: {n} s left |
| 7 | ZeroSize | too small to copy |
| 8 | PerTradeCap | per-trade limit is 0 for {token} |
| 9 | DailyCap | daily limit reached |
| 10 | InsufficientBalance | not enough {token} in your vault |
| 11 | Slippage | slippage is above your {x}% limit |
| 12 | SwapFailed | swap failed on Uniswap |

The design's "slippage 1.4% is above your 1.0% limit" needs the price the vault would have got, which the contract doesn't emit. Use the shorter form above unless the indexer provides it.

## Data: what the chain gives and what needs the indexer

From the chain directly (viem): everything about the connected user's vault, its feed, and the setup screen.

From an indexer (to build next, out of scope for this brief unless asked): per-trader swap history, "copied by N vaults", "N skipped: reason", people copying, copies made, the leaderboard, and **echo times**.

Echo time matters most and needs care: Base Sepolia blocks are 2 s apart, so block timestamps can't show "+1.2 s". The indexer records the wall-clock time it first sees the trader's swap and the vault's `CopyExecuted` over websocket, and echo = the difference. Until it exists, show echo values from mock data. **Never** compute echo from block timestamps and present it as milliseconds.

Define the indexer's shape now as TypeScript types in `lib/data/types.ts` (`TraderStats`, `SwapWithEchoes`, `LeaderboardRow`, `EchoHistogram`) so the mock layer and the future API share them.

## States the designs don't show (use exactly this copy)

- **Not connected**, on Copy (setup) and Your copy: a panel with "Connect a wallet to copy {name}." / "Connect a wallet to see your copies." and the RainbowKit connect button.
- **No vault or not following**, on Your copy: "You're not copying anyone yet." with a pollen "Find a wallet" button to `/app`.
- **Gas tank owes the proxy** (`debt > 0`): inside the gas tank card, in `loss`: "Copies are stopped until the tank is topped up." The "Top up gas" button then also calls `coverDebt()`.
- **Gas tank low** (fewer than 20 copies left): the tank bar turns `loss`.
- **Loading**: skeleton blocks in `sunken`, same sizes as the content. No spinners.

Don't add any other copy.

## Motion: keep exactly what's in the designs

- `.rt-live` ring pulse on live indicators.
- Card hover: border to `line-strong`, translateY(−2px), 180ms.
- CTA hover: `4px 4px 0 0` violet offset shadow, translate(−2px, −2px).
- Your copy: new feed rows slide in at the top (`rt-new`), sit in the waiting state for the real lag, then the echo line lands (`rt-echo`). Use the classes and keyframes from `Activity.dc.html`'s helmet block.
- Advanced limits chevron rotates 180°.
- `prefers-reduced-motion: reduce`: no pulse, no slide-in, no hover movement.

## Quality bar

- Pixel match at 1440px against each `.dc.html`.
- Keyboard: 2px `focus` ring, 3px offset, on everything interactive. The pause control is `role="switch"` with `aria-checked`. Preset cards and filters use `aria-pressed`.
- Real `<label>` on every input.
- All amounts with tabular numerals. Addresses shortened 6…4 except the full address on the Trader screen.
- Token amounts formatted with `formatUnits` (mUSDC 6 decimals, WETH 18). Never floats for on-chain values.
- No console errors. Every write shows its pending, success and error state.

## Done when

- [ ] All four screens match their `.dc.html` at 1440px with mock data.
- [ ] Connect wallet, wrong-network switch and not-connected states work.
- [ ] With `NEXT_PUBLIC_MOCK=0` and deployed addresses: a fresh wallet creates a vault and follows a demo trader in one transaction, sees the grant land, and sees `CopyExecuted` / `CopySkipped` appear in the feed live.
- [ ] Pause, unfollow, add funds, withdraw (WETH, mUSDC, ETH) and top up gas all work from Your copy.
- [ ] Reduced-motion and keyboard checks pass.
