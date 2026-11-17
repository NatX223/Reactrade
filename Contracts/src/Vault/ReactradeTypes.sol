// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice A follower's rules for copying one trader. Set per trader, inside the follower's own vault.
struct Limits {
    /// Copy size as a share of the trader's size, in basis points (1000 = 10%).
    uint16 sizeBps;
    /// Worst price accepted versus the trader's own fill, in basis points (100 = 1%).
    uint16 maxSlippageBps;
    /// Minimum seconds between two copies of this trader. Timestamp-based (Base Sepolia blocks are 200ms).
    uint32 cooldown;
}

/// @notice Per-token rule inside a vault: whether the vault may spend it, and how much.
/// Caps are in the token's own units, so they work for any decimals.
struct TokenRule {
    bool allowed;
    uint128 maxPerTrade;
    uint128 maxPerDay;
}

/// @notice Why a copy did not happen. Emitted in CopySkipped so the feed can say why.
enum SkipReason {
    None,
    Paused,              // the follower paused the vault
    NotFollowing,        // the vault no longer follows this trader
    TokenNotAllowed,     // tokenIn or tokenOut is not allowed in this vault
    NoPool,              // the factory has no Uniswap v3 pool fee for this pair
    Cooldown,            // too soon after the last copy of this trader
    ZeroSize,            // sizeBps of the trader's amount rounds to zero
    PerTradeCap,         // the copy would exceed maxPerTrade (the vault clips to the cap first; this fires only if the cap is 0)
    DailyCap,            // today's spend for tokenIn would exceed maxPerDay
    InsufficientBalance, // the vault doesn't hold enough tokenIn
    Slippage,            // the swap would fill worse than maxSlippageBps vs the trader's price
    SwapFailed           // the router reverted for another reason
    NoPool,              // the factory has no Uniswap v3 pool fee for this pair
    NotASwap,            // the counterparty isn't the official Uniswap v3 pool for this pair
}
