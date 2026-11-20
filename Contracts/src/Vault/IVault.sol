// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Limits, TokenRule, SkipReason } from "./ReactradeTypes.sol";

/// @title IVault: one per user, on Base Sepolia. Follows ONE trader.
/// @notice Holds the owner's tokens and copies the trader it follows.
///         Only two things can move funds: the owner (withdraw/unwrap) and an authenticated
///         Reactive callback (executeCopy), inside the owner's limits, with output kept in the vault.
///
///         ETH rule:
///         - Plain ETH sent to the vault (receive) is GAS: it pays the vault's callback fees.
///         - ETH becomes tradable WETH only through wrap() or the trading part of fund().
interface IVault {
    // ── Events ─────────────────────────────────────────────────
    event Deposited(address indexed token, uint256 amount);
    event Withdrawn(address indexed token, uint256 amount, address indexed to);
    event GasFunded(address indexed from, uint256 amount);
    event Followed(address indexed trader, Limits limits);
    event LimitsUpdated(Limits limits);
    event Unfollowed(address indexed trader);
    event PausedSet(bool paused);
    event TokenRuleSet(address indexed token, TokenRule rule);
    event CopyExecuted(
        address indexed trader,
        uint256 indexed originTxHash,
        address tokenIn,
        address tokenOut,
        uint256 traderAmountIn,
        uint256 traderAmountOut,
        uint256 amountIn,
        uint256 amountOut,
        uint256 originBlock
    );
    event CopySkipped(address indexed trader, uint256 indexed originTxHash, SkipReason reason);

    // ── Gas (ETH that pays callback fees) ──────────────────────
    /// Any plain ETH transfer tops up the gas tank. The callback proxy charges fees from it
    /// automatically after each copy (via the inherited pay()).
    receive() external payable;
    /// Pays off any callback debt from the gas tank, so copies resume.
    function coverDebt() external;
    /// Gas tank (native ETH balance) and outstanding debt at the callback proxy.
    function gasStatus() external view returns (uint256 tank, uint256 debt);

    // ── Funds (owner only) ─────────────────────────────────────
    /// One transaction for both kinds of money: `gasPortion` of msg.value stays as gas,
    /// the rest is wrapped into WETH for trading.
    function fund(uint256 gasPortion) external payable;
    /// Wraps msg.value into WETH for trading.
    function wrap() external payable;
    /// Unwraps `amount` WETH and sends native ETH to `to`. Works even while paused.
    function unwrap(uint256 amount, address payable to) external;
    /// Pulls an ERC-20 from the owner (needs approve first).
    function deposit(address token, uint256 amount) external;
    /// Sends an ERC-20 to `to`. Works even while paused.
    function withdraw(address token, uint256 amount, address to) external;

    // ── First setup (factory only, once, inside createVault) ───
    /// Wraps msg.value as trading funds, applies the token rules and follows `trader`.
    function setup(address trader, Limits calldata limits, address[] calldata tokens, TokenRule[] calldata rules)
        external
        payable;

    // ── Copy settings (owner only, one trader) ─────────────────
    /// Starts copying `trader`. Reverts if already following someone (unfollow first).
    /// Reported to the factory → CopyReactive starts watching.
    function follow(address trader, Limits calldata limits) external;
    function updateLimits(Limits calldata limits) external;
    /// Stops copying the current trader. Reported to the factory → CopyReactive may stop watching.
    function unfollow() external;
    /// Which tokens may be traded and how much per trade / per day.
    function setTokenRule(address token, TokenRule calldata rule) external;
    /// Kill switch: while paused, every copy is skipped.
    function setPaused(bool paused) external;

    // ── The copy (Reactive callback) ───────────────────────────
    /// Called through the callback proxy for CopyReactive. Checks limits, swaps the owner's share of
    /// the trader's swap on Uniswap v3, emits CopyExecuted, or CopySkipped(reason). Never reverts on a
    /// rule failure. `rvm` is filled in by the network with the sender's address.
    /// `trader` must equal trader(), else NotFollowing.
    /// `counterparty` is the address the trader sent tokenIn to and received tokenOut from. The vault
    /// skips with NotASwap unless it equals uniswapV3Factory.getPool(tokenIn, tokenOut, fee).
    function executeCopy(
        address rvm,
        address trader,
        address counterparty,
        address tokenIn,
        address tokenOut,
        uint256 traderAmountIn,
        uint256 traderAmountOut,
        uint256 originBlock,
        uint256 originTxHash
    ) external;

    // ── Views ──────────────────────────────────────────────────
    function owner() external view returns (address);
    function factory() external view returns (address);
    function trader() external view returns (address);              // address(0) when not following
    function limits() external view returns (Limits memory);
    function paused() external view returns (bool);
    function tokenRule(address token) external view returns (TokenRule memory);
    function spentToday(address token) external view returns (uint256);
    function lastCopyAt() external view returns (uint256);
    function router() external view returns (address);              // SwapRouter02, fixed at creation
    function weth() external view returns (address);                // fixed at creation
    function uniswapV3Factory() external view returns (address);    // fixed at creation, used for getPool
}
