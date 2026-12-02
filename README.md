<img width="1500" height="500" alt="image" src="https://github.com/user-attachments/assets/6ba71384-c7c6-4566-80bc-022322065c4a" /># Reactrade

### Copy any trader in a heartbeat.

**Copy any wallet's Uniswap trades into your own vault, about 1.3 seconds later, with no bot and no server. Executed by Reactive Network Omni on Base.**

Built for the [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni) · Track: **Every Second Counts**

**Live app:** [reactrade.vercel.app](https://reactrade.vercel.app) · **Demo video:** [Demo video](https://www.youtube.com/watch?v=bqodN2M7oUA) · **Proof of every loop:** [`Contracts/proof/REPORT.84532.md`](Contracts/proof/REPORT.84532.md)

---

## Table of contents
1. [Try it in 2 minutes](#try-it-in-2-minutes)
2. [Measured, not claimed](#measured-not-claimed)
3. [Your vault, your rules](#your-vault-your-rules)
4. [The problem](#the-problem)
5. [The solution](#the-solution)
6. [How it works](#how-it-works)
7. [Why it needs Reactive Omni](#why-it-needs-reactive-omni)
8. [Technologies used](#technologies-used)
9. [The code that matters](#the-code-that-matters)
10. [Safety and limits](#safety-and-limits)
11. [Deployed contracts](#deployed-contracts)
12. [Verify any loop yourself](#verify-any-loop-yourself)
13. [Run it locally](#run-it-locally)
14. [Tests](#tests)
15. [Who it's for](#who-its-for)
16. [Next steps](#next-steps)
17. [How it was built](#how-it-was-built)
18. [Acknowledgments](#acknowledgments)

---

## Try it in 2 minutes

1. Get a little **Base Sepolia ETH** from any faucet.
2. Open **[reactrade.vercel.app](https://reactrade.vercel.app)**, connect your wallet and switch to Base Sepolia.
3. Pick the demo trader **Swing** (or paste any wallet) and press **Create vault and start copying**. It's **one transaction**: it creates your vault, follows the trader and claims a **starter grant** of 0.003 ETH of gas and **1,000 mUSDC** to test with.
4. Watch **Your copy**. Each time Swing swaps on Uniswap, your vault copies it about a second later, or tells you exactly why it didn't.

## Measured, not claimed

13 live loops on Base Sepolia: a trader swaps on the real Uniswap v3 pool, and Reactive copies it into a follower's vault. Nobody touches anything after the trader's swap.

| Copies filled | Average echo | Median | 90% within | Fastest | Slowest | Median blocks behind |
|---|---|---|---|---|---|---|
| **13 of 13** | **1.3 s** | 1.4 s | 1.6 s | 0.8 s | 1.8 s | 7 blocks |

- **Echo** = the Base block time of the vault's copy minus the Base block time of the trader's swap. Base Sepolia makes a block every 200 ms and its RPC returns each block's exact time (`timestampMs`), so the numbers are exact to one block. We measured the block time at 200.0 ms.
- **Two more swaps** in the log (rows 5 and 10) were made on Nov 23, during Reactive's network security incident. Reactive delivered their callbacks with a delay of about an hour, and the callback proxy refused them with `NotAuthorized()` before they reached the vault. That was on the network's side, and we report it rather than hide it.
- Every row, with the trader swap, the Reactive transaction on Lasna and the copy, is in **[REPORT.84532.md](Contracts/proof/REPORT.84532.md)**.

**First loop, step by step:**

| Step | Chain | Transaction | Block |
|---|---|---|---|
| Swing swaps 1 mUSDC for WETH on Uniswap | Base Sepolia | [`0x51d153…2da1`](https://sepolia.basescan.org/tx/0x51d15309a8fb3bcd0126e99845fa4c134c7458305ef76d8bf3358fb1b8d32da1) | 63482972 |
| CopyReactive pairs the swap and requests the copy | Reactive Lasna | [`0x3d9745…9cd1`](https://lasna.reactscan.net/tx/0x3d974528b5b350d9ef6ad724a6d2f0ea413b8895e0a2cf16a27ef8856a869cd1) | |
| The follower's vault copies it on Uniswap | Base Sepolia | [`0x6f81ad…873f`](https://sepolia.basescan.org/tx/0x6f81ada3a20f580afd712fd8ef0fbbcb0bb564297aec13af9e708037a7e2873f) | 63482978 |

**6 blocks, 1.2 s.**

## Your vault, your rules

A trader's swap is a signal, not permission to spend your money. Before every copy, your vault checks your own rules, on-chain, and skips the trade if any of them fails:

| Rule | What it does |
| --- | --- |
| Share of the trader's size | You copy a percentage of their trade, not the whole thing |
| Per-trade cap | No single copy can spend more than you set, per token |
| Daily cap | Total copy spending per token per day stays under your limit |
| Cooldown | A minimum gap between copies |
| Slippage guard | The copy must fill within your max slippage of the trader's own price |
| Real swaps only | The trader's counterparty must be the official Uniswap v3 pool |
| Pause and withdraw | Stop copying with one switch; only you can withdraw, even while paused |

A skipped trade is never silent: the vault emits `CopySkipped(reason)`, and the app shows why.

## The problem

On-chain, the trades of good traders are public, but following them is not practical:

- **By hand, you're late.** By the time you see a trade on X or Telegram and repeat it, the price has moved.
- **Bots want your keys.** Copy-trading bots run on someone's server, need your private key or a custodial account, and stop when the server does.
- **Even your own bot is slow and fragile.** It has to poll an RPC, hold a hot key and stay online, and a bot that polls every few seconds is always a few seconds behind.

In trading, every second of delay is price the follower gives away.

## The solution

Reactrade lets you follow **any wallet**. The trader doesn't sign up and doesn't know.

- **Your funds stay in your own vault.** Only you can withdraw, at any time, even while copying is paused.
- **You set the limits once:** a share of the trader's size, max slippage, a wait between copies, and per-trade and per-day caps for each token.
- **A Reactive contract watches the trader.** When the trader swaps on Uniswap, it requests a callback to your vault.
- **Your vault re-checks everything and swaps on the real Uniswap v3 pool,** or records exactly why it didn't (`CopySkipped` with a reason).

No server, no keeper, no hot key. Set it, and your vault keeps up on its own.

## How it works

```mermaid
sequenceDiagram
    participant T as Trader (any wallet)
    participant U as Uniswap v3 pool (Base)
    participant R as CopyReactive (Reactive Lasna)
    participant P as Callback proxy (Base)
    participant V as Your vault (Base)

    T->>U: swap mUSDC → WETH
    U-->>R: Transfer out of trader + Transfer into trader (same tx)
    Note over R: pairs both legs into one swap,<br/>checks it looks like a swap
    R->>P: requestCallback(executeCopy, vault)
    P->>V: executeCopy(…)
    Note over V: checks: following? token allowed?<br/>official pool? cooldown? caps? balance?
    V->>U: swap your share, with a slippage limit
    V-->>V: emit CopyExecuted (or CopySkipped + reason)
```

1. **Follow.** `VaultFactory.createVault(trader, limits, tokens, rules, gasPortion)` creates your vault, funds its gas tank, wraps the rest to WETH, pays the starter grant and follows the trader, all in one transaction. The factory emits `Followed(trader, vault)`.
2. **Watch.** `CopyReactive` on Reactive Lasna hears `Followed` and, for a trader's first follower, subscribes to every ERC-20 `Transfer` **out of** and **into** that wallet, on any token.
3. **Pair.** A Uniswap swap produces two transfers in the same transaction: the token going out to the pool and the token coming back from it. CopyReactive pairs them by tx hash, in either order, and checks they form a swap: one out, one in, different tokens, the same counterparty.
4. **Call back.** It requests a callback to every vault following that trader (up to 10 per swap) with the tokens, the trader's amounts, the pool and the origin block and tx.
5. **Copy.** The vault runs every check, swaps its share through Uniswap's SwapRouter02 with a minimum output based on the **trader's own fill price**, and emits `CopyExecuted` or `CopySkipped(reason)`.

## Why it needs Reactive Omni

- **Nothing on Base can do this alone.** Contracts only run when someone calls them. No contract can notice another wallet's trade and act on it. Without Reactive you need an off-chain bot with a key.
- **It's fast enough to matter because of Omni.** Reactive moved to CometBFT consensus in the Omni fork, with blocks of about 1 second instead of about 7 seconds on legacy Reactive. Our whole loop, Base → Lasna → Base, has a median of 1.4 s. On legacy Reactive, the reactive step alone would take several times that.
- **Instant finality on Reactive's side.** With CometBFT, once Reactive has paired a swap and requested the copy, that decision can't be reorganised away. Base's own finality is separate, and we don't claim otherwise.
- **No custody, no operator.** The only actors are the trader's own swap, Reactive's network and your vault.

## Technologies used

| Technology | Purpose |
|---|---|
| **Reactive Network Omni** (Lasna testnet) | `CopyReactive`: subscribes to traders' transfers at runtime, pairs them into swaps and requests callbacks. Built with `reactive-lib-omni` (`AbstractReactive`, `AbstractCallback`). |
| **Uniswap v3** (Base Sepolia) | Copies execute on the real `SwapRouter02`. The vault checks the trader's counterparty against `UniswapV3Factory.getPool` and seeds its own WETH/mUSDC pool with `NonfungiblePositionManager`. |
| **Base Sepolia** | Vaults, factory and test token. 200 ms blocks with millisecond block times for exact timing. |
| **Solidity + Foundry** | Contracts, 45 tests (including fuzzing), deploy and demo scripts. |
| **OpenZeppelin v5.4.0** | `SafeERC20` (`forceApprove`), `Ownable`, `ERC20`, `Math.mulDiv`. |
| **Next.js, wagmi, viem, RainbowKit** | The app: discover traders, follow in one transaction, live copy feed, vault controls. |
| **Bash, cast, jq** | The proof pipeline (`script/proof/`): record swaps, find each copy and its Reactive tx, and compute the timings. |

## The code that matters

**Watching a trader: two runtime subscriptions on any token** (`CopyReactive.sol`)
```solidity
function _watch(address trader) internal {
    isWatched[trader] = true;
    emit TraderWatched(trader);
    uint256 t = uint256(uint160(trader));
    SYSTEM.subscribe(originChainId, address(0), TRANSFER_TOPIC, t, REACTIVE_IGNORE, REACTIVE_IGNORE); // out of trader
    SYSTEM.subscribe(originChainId, address(0), TRANSFER_TOPIC, REACTIVE_IGNORE, t, REACTIVE_IGNORE); // into trader
}
```

**Pairing two transfers into one swap** (`CopyReactive.sol`)
```solidity
if (p.out.set && p.inn.set) {
    p.done = true;
    bool looksLikeSwap = p.out.token != p.inn.token
        && p.out.amount > 0
        && p.inn.amount > 0
        && p.out.counterparty == p.inn.counterparty;
    if (looksLikeSwap) _dispatch(trader, txHash, blockNumber, p);
}
```

**Requesting the copy from every follower's vault** (`CopyReactive.sol`)
```solidity
bytes memory payload = abi.encodeCall(
    IVault.executeCopy,
    (address(0), trader, p.out.counterparty, p.out.token, p.inn.token, p.out.amount, p.inn.amount, blockNumber, txHash)
);
for (uint256 i = 0; i < n; i++) {
    emit CopyRequested(trader, list[i], txHash);
    SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0({
        chainId: originChainId, recipient: list[i], gasLimit: callbackGasLimit, payload: payload
    }));
}
```
The first argument, `address(0)`, is overwritten by the network with CopyReactive's own address, which is how the vault knows who sent the request.

**Only the proxy, only our reactive contract** (`Vault.sol`)
```solidity
function executeCopy(address rvm, address trader_, address counterparty, address tokenIn, address tokenOut,
    uint256 traderAmountIn, uint256 traderAmountOut, uint256 originBlock, uint256 originTxHash
) external onlyServiceProvider onlyCallbackSender(rvm) {
    _copy(Copy(trader_, counterparty, tokenIn, tokenOut, traderAmountIn, traderAmountOut, originBlock, originTxHash));
}
```

**Every check before a copy** (`Vault.sol`, `_plan`)
```solidity
fee = IVaultFactory(factory).poolFee(c.tokenIn, c.tokenOut);
if (fee == 0) return (SkipReason.NoPool, 0, 0, 0);
address pool = IUniswapV3Factory(uniswapV3Factory).getPool(c.tokenIn, c.tokenOut, fee);
if (pool == address(0) || pool != c.counterparty) return (SkipReason.NotASwap, 0, 0, 0);
...
size = c.traderAmountIn * l.sizeBps / 10_000;
if (size > ruleIn.maxPerTrade) size = ruleIn.maxPerTrade;
...
// The trader's own price, minus the follower's slippage allowance.
minOut = Math.mulDiv(size * (10_000 - l.maxSlippageBps), c.traderAmountOut, c.traderAmountIn * 10_000);
```

**Swapping safely** (`Vault.sol`, `_swap`): approve exactly the copy, swap, and always reset the approval.
```solidity
IERC20(c.tokenIn).forceApprove(router, size);
try ISwapRouter02(router).exactInputSingle(ISwapRouter02.ExactInputSingleParams({
    tokenIn: c.tokenIn, tokenOut: c.tokenOut, fee: fee, recipient: address(this),
    amountIn: size, amountOutMinimum: minOut, sqrtPriceLimitX96: 0
})) returns (uint256 out) {
    amountOut = out;
} catch Error(string memory message) {
    reason = keccak256(bytes(message)) == TOO_LITTLE_RECEIVED ? SkipReason.Slippage : SkipReason.SwapFailed;
} catch {
    reason = SkipReason.SwapFailed;
}
IERC20(c.tokenIn).forceApprove(router, 0);
```
A copy never reverts. A failed check or swap becomes `CopySkipped(reason)`, because a reverted callback is still charged and leaves no explanation.

## Safety and limits

**What protects the follower**
- **Self-custody:** only the vault's owner can withdraw, and withdrawing works while paused.
- **Only real swaps are copied:** the trader's counterparty must be the official Uniswap v3 pool for that pair (`getPool` on Uniswap's factory). A transfer that only *looks* like a swap is skipped as `NotASwap`.
- **Hard limits:** a share of the trader's size, per-trade and per-day caps for each token, a cooldown, and max slippage measured against the trader's own fill.
- **Only our reactive contract can trigger a copy:** `onlyServiceProvider` (sent by Reactive's callback proxy) plus `onlyCallbackSender` (requested by our CopyReactive). Forged callbacks are refused (tested).
- **Each origin swap is copied at most once,** and approvals are reset after every swap.

**Front-running.** Followers trade after the trader, in the same pool, so in principle someone watching could trade between them. Three things limit it: every copy has a slippage limit, so the worst case is a skip rather than a loss; Base's sequencer has no public mempool, which makes sandwiching harder; and the lag itself is small (median 1.4 s).

**Current limits**
- **10 followers per trader per swap** (Reactive's 900k gas limit per reaction). More followers get no callback and the contract emits `FollowerCapReached`. Measured: 10 callbacks use about 213k gas of our own logic.
- **Single-hop ERC-20 swaps only.** Native-ETH swaps emit no `Transfer`, and multi-hop swaps have different counterparties, so neither is copied yet.
- **Uniswap v3 only.** v4 swaps already pair correctly, but the vault's pool check needs a PoolManager branch (see next steps).
- **CopyReactive is set once per factory.** New vaults trust only that address. Moving to a new reactive contract means a new factory.
- **Testnet:** mUSDC is a mintable test token, and the WETH/mUSDC pool is thin, so demo trades are small.

## Deployed contracts

| Contract | Chain | Address |
|---|---|---|
| VaultFactory | Base Sepolia (84532) | [`0x525C4520374eCf798308e86d3241c570169b6352`](https://sepolia.basescan.org/address/0x525C4520374eCf798308e86d3241c570169b6352) |
| mUSDC (test token) | Base Sepolia | [`0xcA2D7f0504ba0Aec752370727b18437e5225C077`](https://sepolia.basescan.org/address/0xcA2D7f0504ba0Aec752370727b18437e5225C077) |
| WETH/mUSDC 0.3% pool (Uniswap v3) | Base Sepolia | [`0xe315A48ce292a263b2AB4D18456259f10049f2a1`](https://sepolia.basescan.org/address/0xe315A48ce292a263b2AB4D18456259f10049f2a1) |
| Example follower vault | Base Sepolia | [`0xB2D97B31f3eF494FaAf7C3C79f18e85bE6B98Dd9`](https://sepolia.basescan.org/address/0xB2D97B31f3eF494FaAf7C3C79f18e85bE6B98Dd9) |
| CopyReactive | Reactive Lasna (5318007) | [`0xcA2D7f0504ba0Aec752370727b18437e5225C077`](https://lasna.reactscan.net/address/0xcA2D7f0504ba0Aec752370727b18437e5225C077) |
| Demo trader "Swing" | Base Sepolia | [`0x663C770D9A444B6F3e60c8B2230bd619Bd844892`](https://sepolia.basescan.org/address/0x663C770D9A444B6F3e60c8B2230bd619Bd844892) |

mUSDC and CopyReactive share an address because the same deployer created each one as its first transaction on its own chain.

Uniswap contracts used (official Base Sepolia deployments): SwapRouter02 `0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4`, UniswapV3Factory `0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24`, NonfungiblePositionManager `0x27F971cb582BF9E50F397e4d29a5C7A34f11faA2`, WETH `0x4200000000000000000000000000000000000006`. Reactive callback proxy on Base Sepolia: `0x476F44b11F5C942c58f4c8E3d0300E5710743585`.

Deployment transactions are in [`Contracts/broadcast/`](Contracts/broadcast/).

## Verify any loop yourself

All you need is [Foundry](https://getfoundry.sh) (`cast`) and `jq`. Every copy can be found from the trader's swap hash alone, because the vault's `CopyExecuted` / `CopySkipped` events carry it as an indexed topic:

```bash
RPC=https://sepolia.base.org
SWAP=0x51d15309a8fb3bcd0126e99845fa4c134c7458305ef76d8bf3358fb1b8d32da1

# The trader's swap: block and sender
cast receipt $SWAP --rpc-url $RPC

# The vault's copy: CopyExecuted / CopySkipped with topic2 = the swap's hash, within 200 blocks after it
cast rpc --rpc-url $RPC eth_getLogs '[{"address":"0xB2D97B31f3eF494FaAf7C3C79f18e85bE6B98Dd9","fromBlock":"0x3c8ac5c","toBlock":"0x3c8ad23","topics":[["0x46925a4ba6be5c7db117bc19487589fa0fa0c0c7eb6b5373f04a94b95ce31dc1","0xba90ffe47d262630150c2b7d169b4d4bf4f9537ffdbdf410943298af60d6336f"],null,"0x51d15309a8fb3bcd0126e99845fa4c134c7458305ef76d8bf3358fb1b8d32da1"]}]' --raw | jq

# Exact block times (ms) of the swap block and the copy block
cast rpc --rpc-url $RPC eth_getBlockByNumber 0x3c8ac5c false | jq '{number, timestamp, timestampMs}'
cast rpc --rpc-url $RPC eth_getBlockByNumber 0x3c8ac62 false | jq '{number, timestamp, timestampMs}'
```

`CopyExecuted` also carries `originBlock`, the trader's swap block, so the latency can be checked from the event alone.

**Reproduce the measurements** (`Contracts/script/proof/`):
```bash
script/proof/swap.sh buy      # the trader swaps on Uniswap; the swap is recorded
script/proof/collect.sh       # finds each copy on Base and its Reactive tx on Lasna
script/proof/report.sh        # writes proof/REPORT.<chainid>.md with the timings
```

## Run it locally

```bash
git clone https://github.com/NatX223/Reactrade && cd Reactrade/Contracts
git submodule update --init --recursive
# OpenZeppelin v5.4.0 (newer versions use the Osaka-only `clz` opcode)
cd lib/openzeppelin-contracts && git fetch --tags && git checkout v5.4.0 && cd ../..
forge build
forge test
```

**Deploy your own** (Base Sepolia, then Reactive Lasna, then link them):
```bash
forge script script/DeployBase.s.sol --rpc-url https://sepolia.base.org --broadcast --private-key $PRIVATE_KEY
FACTORY=<factory> forge script script/DeployReactive.s.sol --rpc-url https://lasna-rpc.rnk.dev/ --broadcast --private-key $PRIVATE_KEY
FACTORY=<factory> REACTIVE=<copyReactive> forge script script/Configure.s.sol --rpc-url https://sepolia.base.org --broadcast --private-key $PRIVATE_KEY
```
lREACT for Lasna: send Ethereum Sepolia ETH to the faucet `0x2afaFD298b23b62760711756088F75B7409f5967` (1 ETH = 100 lREACT).

**Follow and trade:**
```bash
FACTORY=<factory> MUSDC=<mUSDC> TRADER=<trader> forge script script/CreateVault.s.sol --rpc-url https://sepolia.base.org --broadcast --private-key $FOLLOWER_PK
USDC=<mUSDC> DIRECTION=buy AMOUNT=1000000 forge script script/DemoSwap.s.sol --rpc-url https://sepolia.base.org --broadcast --private-key $TRADER_PK
```

**The app** (`App/`):
```bash
cd App && npm install
cp .env.example .env.local   # factory, mUSDC, demo traders, WalletConnect project id
npm run dev
```

## Tests

`forge test` runs **45 tests**, including fuzzing:
- **Pairing:** a swap is detected in either log order; two outflows, different counterparties and lone transfers are ignored; duplicate logs don't copy twice.
- **Subscriptions:** the first follower subscribes the trader and the last unfollow unsubscribes.
- **Every skip reason:** paused, not following, token not allowed, no pool, not a swap, cooldown, per-trade cap, daily cap, insufficient balance, slippage, swap failed.
- **Auth:** direct calls and callbacks from another reactive contract are refused.
- **Worst cases:** 10 followers on one swap fit well inside Reactive's 900k gas limit; one copy uses about 147k of its 1M callback gas; the 11th follower is reported with `FollowerCapReached`.
- **Fuzzing:** for any trader size, a copy never exceeds the per-trade cap, the daily cap or the balance, and never leaves an approval behind.
- **Full loop:** the trader's swap, then the reactive pairing, then the callback, then the copy, with two followers.

## Who it's for

- **Followers:** people who already follow on-chain traders on X and Telegram but copy them by hand, minutes late, or hand their keys to a bot.
- **Traders:** a way to be followed without running anything. A natural business model is a small fee per copy, part of which goes to the trader being followed, so good traders have a reason to share their wallet.
- **Why now:** Omni's ~1 s blocks are what make copying through Reactive fast enough to compete with a bot.

## Next steps

- **Cross-chain copying:** follow a trader on Unichain or Ethereum and copy into a vault on Base. The design: CopyReactive watches one chain, calls back to another, maps tokens, and checks the trader's pool against an allowlist.
- **Uniswap v4:** v4 swaps already pair correctly (both transfers go through the PoolManager). The vault needs a branch that accepts the PoolManager as the counterparty.
- **More than 10 followers per trader:** spread followers across several reactive contracts.
- **A live indexer** for the leaderboard and trader stats (read-only; execution stays fully on-chain).
- **Stop-loss and take-profit on copied positions,** and a max-exposure limit per token.

## How it was built

Everything in this repo was written during the buildathon. Claude (Anthropic) helped write tests and scripts. I designed the product, wrote, reviewed every contract, and deployed, tested and measured everything on testnet.

The idea grew out of my earlier Reactive project, [Reactivate](https://github.com/NatX223/Reactivate) (2nd prize, Reactive hackathon, 2025), which keeps reactive and callback contracts funded. No code from it is reused here.

## Acknowledgments

Thanks to the Reactive Network team for the Omni buildathon, the docs and the support during the November network incident, and to Uniswap for public v3 deployments on Base Sepolia.
