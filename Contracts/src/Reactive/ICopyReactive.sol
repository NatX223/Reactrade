// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title ICopyReactive: on Reactive Lasna
/// @notice The watcher. It:
///         1. hears Followed/Unfollowed from the factory and keeps a list of vaults per trader;
///         2. while a trader has followers, subscribes to every ERC-20 Transfer out of and into them;
///         3. pairs "token out" + "token in" from the same tx into one swap;
///         4. asks Reactive to call executeCopy on each vault following that trader.
///         It pays for its own work in lREACT.
interface ICopyReactive {
    // ── Events ─────────────────────────────────────────────────
    event TraderWatched(address indexed trader);
    event TraderUnwatched(address indexed trader);
    event SwapPaired(
        address indexed trader,
        uint256 indexed originTxHash,
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 amountOut
    );
    event CopyRequested(address indexed trader, address indexed vault, uint256 indexed originTxHash);
    event VaultRegistered(address indexed trader, address indexed vault);
    event VaultUnregistered(address indexed trader, address indexed vault);
    /// More vaults follow this trader than one reactive tx can serve (900k gas cap); `skipped` got no callback.
    event FollowerCapReached(address indexed trader, uint256 indexed originTxHash, uint256 skipped);

    // ── Core ───────────────────────────────────────────────────
    // react(LogRecord) comes from IReactive (reactive-lib-omni) and is the entry point for every log.
    /// Pays off this contract's lREACT debt from its own balance.
    function coverDebt() external;

    // ── Views ──────────────────────────────────────────────────
    function factory() external view returns (address);
    function originChainId() external view returns (uint256);       // 84532
    function isWatched(address trader) external view returns (bool);
    function vaultsOf(address trader) external view returns (address[] memory);
    function maxVaultsPerTrader() external view returns (uint256);  // keeps one react() under 900k gas
    function callbackGasLimit() external view returns (uint64);     // ≥100k; start at 1,000,000
}
