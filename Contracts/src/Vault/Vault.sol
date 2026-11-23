// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { Math } from "@openzeppelin/contracts/utils/math/Math.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";
import { AbstractPayer } from "@reactive/src/base/AbstractPayer.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";

import { IVault } from "./IVault.sol";
import { IVaultFactory } from "./IVaultFactory.sol";
import { ISwapRouter02 } from "../IUniswap/ISwapRouter02.sol";
import { IWETH9 } from "../IUniswap/IWETH9.sol";
import { IUniswapV3Factory } from "../IUniswap/IUniswapV3Factory.sol";
import { Limits, TokenRule, SkipReason } from "./ReactradeTypes.sol";

/// @title Vault: one per user, follows one trader, copies their swaps on Uniswap v3.
/// @notice Funds move only by the owner (withdraw/unwrap) or by an authenticated Reactive callback
///         inside the owner's limits, with the swap output kept in the vault. No admin function exists.
contract Vault is IVault, AbstractCallback {
    using SafeERC20 for IERC20;

    error NotOwner();
    error NotFactory();
    error AlreadySetUp();
    error AlreadyFollowing();
    error NotFollowingAnyone();
    error InvalidLimits();
    error LengthMismatch();
    error ZeroAmount();
    error GasPortionTooHigh();
    error EthTransferFailed();
    error ZeroAddress();

    /// Context of one copy, kept in memory to avoid "stack too deep".
    struct Copy {
        address trader;
        address counterparty;
        address tokenIn;
        address tokenOut;
        uint256 traderAmountIn;
        uint256 traderAmountOut;
        uint256 originBlock;
        uint256 originTxHash;
    }

    bytes32 private constant TOO_LITTLE_RECEIVED = keccak256("Too little received");

    // ── fixed at creation ──────────────────────────────────────
    address public immutable owner;
    address public immutable factory;
    address public immutable router;
    address public immutable weth;
    address public immutable uniswapV3Factory;

    // ── state ──────────────────────────────────────────────────
    address public trader;
    bool public paused;
    bool private _setUp;
    uint256 public lastCopyAt;
    Limits private _limits;
    mapping(address => TokenRule) private _rules;
    /// token => UTC day number => amount spent on copies that day
    mapping(address => mapping(uint256 => uint256)) private _spent;
    /// origin tx hash => already handled (a log delivered twice can't copy twice)
    mapping(uint256 => bool) public handled;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @dev Deployed by the factory. Any ETH sent at deploy (starter gas + the user's gas portion)
    ///      lands in the gas tank.
    constructor(
        address owner_,
        IPayable callbackProxy_,
        address copyReactive_,
        address router_,
        address weth_,
        address uniswapV3Factory_
    ) payable AbstractCallback(callbackProxy_, copyReactive_) {
        if (
            owner_ == address(0) || router_ == address(0) || weth_ == address(0) || uniswapV3Factory_ == address(0)
        ) revert ZeroAddress();
        owner = owner_;
        factory = msg.sender;
        router = router_;
        weth = weth_;
        uniswapV3Factory = uniswapV3Factory_;
        if (msg.value > 0) emit GasFunded(msg.sender, msg.value);
    }

    // ── Gas ────────────────────────────────────────────────────

    /// Plain ETH is gas. ETH coming back from WETH during unwrap() is not, so it emits nothing.
    receive() external payable override(IVault, AbstractPayer) {
        if (msg.sender != weth) emit GasFunded(msg.sender, msg.value);
    }

    function coverDebt() external {
        _coverDebt();
    }

    function gasStatus() external view returns (uint256 tank, uint256 debt) {
        return (address(this).balance, _SERVICE_PROVIDER.debt(address(this)));
    }

    // ── Setup (factory, once) ──────────────────────────────────

    function setup(address trader_, Limits calldata limits_, address[] calldata tokens, TokenRule[] calldata rules)
        external
        payable
    {
        if (msg.sender != factory) revert NotFactory();
        if (_setUp) revert AlreadySetUp();
        _setUp = true;
        // State and events first, external calls last.
        _setRules(tokens, rules);
        _setFollow(trader_, limits_);
        if (msg.value > 0) emit Deposited(weth, msg.value);
        IVaultFactory(factory).notifyFollow(trader_);
        if (msg.value > 0) IWETH9(weth).deposit{ value: msg.value }();
    }

    // ── Funds (owner) ──────────────────────────────────────────

    function fund(uint256 gasPortion) external payable onlyOwner {
        if (msg.value == 0) revert ZeroAmount();
        if (gasPortion > msg.value) revert GasPortionTooHigh();
        if (gasPortion > 0) emit GasFunded(msg.sender, gasPortion); // stays in this contract's balance
        if (msg.value > gasPortion) _wrap(msg.value - gasPortion);
    }

    function wrap() external payable onlyOwner {
        if (msg.value == 0) revert ZeroAmount();
        _wrap(msg.value);
    }

    function unwrap(uint256 amount, address payable to) external onlyOwner {
        if (amount == 0) revert ZeroAmount();
        if (to == address(0)) revert ZeroAddress();
        emit Withdrawn(weth, amount, to);
        IWETH9(weth).withdraw(amount);
        (bool ok,) = to.call{ value: amount }("");
        if (!ok) revert EthTransferFailed();
    }

    function deposit(address token, uint256 amount) external onlyOwner {
        if (amount == 0) revert ZeroAmount();
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        emit Deposited(token, amount);
    }

    function withdraw(address token, uint256 amount, address to) external onlyOwner {
        if (amount == 0) revert ZeroAmount();
        IERC20(token).safeTransfer(to, amount);
        emit Withdrawn(token, amount, to);
    }

    // ── Copy settings (owner) ──────────────────────────────────

    function follow(address trader_, Limits calldata limits_) external onlyOwner {
        _setFollow(trader_, limits_);
        IVaultFactory(factory).notifyFollow(trader_);
    }

    function updateLimits(Limits calldata limits_) external onlyOwner {
        if (trader == address(0)) revert NotFollowingAnyone();
        _validate(limits_);
        _limits = limits_;
        emit LimitsUpdated(limits_);
    }

    function unfollow() external onlyOwner {
        address t = trader;
        if (t == address(0)) revert NotFollowingAnyone();
        trader = address(0);
        emit Unfollowed(t);
        IVaultFactory(factory).notifyUnfollow(t);
    }

    function setTokenRule(address token, TokenRule calldata rule) external onlyOwner {
        _rules[token] = rule;
        emit TokenRuleSet(token, rule);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedSet(paused_);
    }

    // ── The copy (Reactive callback) ───────────────────────────

    function executeCopy(
        address rvm,
        address trader_,
        address counterparty,
        address tokenIn,
        address tokenOut,
        uint256 traderAmountIn,
        uint256 traderAmountOut,
        uint256 originBlock,
        uint256 originTxHash
    ) external onlyServiceProvider onlyCallbackSender(rvm) {
        _copy(Copy(trader_, counterparty, tokenIn, tokenOut, traderAmountIn, traderAmountOut, originBlock, originTxHash));
    }

    /// Runs every check in order, then swaps. Never reverts: a reverted callback is still charged
    /// and leaves no reason behind, so failures become CopySkipped(reason).
    function _copy(Copy memory c) internal {
        if (handled[c.originTxHash]) return;
        handled[c.originTxHash] = true;

        (SkipReason reason, uint24 fee, uint256 size, uint256 minOut) = _plan(c);
        if (reason != SkipReason.None) {
            // _plan only makes view calls (factory fee, pool lookup, balance); nothing can reenter.
            // forge-lint: disable-next-line(reentrancy-events)
            emit CopySkipped(c.trader, c.originTxHash, reason);
            return;
        }

        // Book the spend before the external call (checks-effects-interactions); undone if the swap fails.
        uint256 prevCopyAt = lastCopyAt;
        _spent[c.tokenIn][block.timestamp / 1 days] += size;
        lastCopyAt = block.timestamp;

        uint256 amountOut;
        (reason, amountOut) = _swap(c, fee, size, minOut);

        if (reason == SkipReason.None) {
            _emitExecuted(c, size, amountOut);
        } else {
            _spent[c.tokenIn][block.timestamp / 1 days] -= size;
            lastCopyAt = prevCopyAt;
            // The outcome is only known after the swap. The router is immutable and `handled` is
            // already set, so a reentrant call can't fabricate a copy.
            // forge-lint: disable-next-line(reentrancy-events)
            emit CopySkipped(c.trader, c.originTxHash, reason);
        }
    }

    /// Swaps on the router and maps a failure to its reason. Approval is always reset afterwards.
    function _swap(Copy memory c, uint24 fee, uint256 size, uint256 minOut)
        internal
        returns (SkipReason reason, uint256 amountOut)
    {
        IERC20(c.tokenIn).forceApprove(router, size);
        // The spend is booked before this call; the only write after it is the rollback on failure.
        // The router is immutable, executeCopy is callback-proxy-only and `handled` is already set,
        // so reentering can't trigger a second copy.
        // forge-lint: disable-start(reentrancy-no-eth)
        try ISwapRouter02(router).exactInputSingle(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: c.tokenIn,
                tokenOut: c.tokenOut,
                fee: fee,
                recipient: address(this),
                amountIn: size,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        ) returns (uint256 out) {
            // forge-lint: disable-end(reentrancy-no-eth)
            amountOut = out;
        } catch Error(string memory message) {
            reason = keccak256(bytes(message)) == TOO_LITTLE_RECEIVED ? SkipReason.Slippage : SkipReason.SwapFailed;
        } catch {
            reason = SkipReason.SwapFailed;
        }
        IERC20(c.tokenIn).forceApprove(router, 0);
    }

    /// Separate function so the nine event arguments get their own stack frame.
    function _emitExecuted(Copy memory c, uint256 size, uint256 amountOut) internal {
        // The outcome is only known after the swap (see _copy).
        // forge-lint: disable-start(reentrancy-events)
        emit CopyExecuted(
            c.trader, c.originTxHash, c.tokenIn, c.tokenOut,
            c.traderAmountIn, c.traderAmountOut, size, amountOut, c.originBlock
        );
        // forge-lint: disable-end(reentrancy-events)
    }

    /// The checks from DESIGN.md, in order. Returns the first reason to skip, or the swap's fee,
    /// size and minimum output.
    function _plan(Copy memory c)
        internal
        view
        returns (SkipReason reason, uint24 fee, uint256 size, uint256 minOut)
    {
        if (paused) return (SkipReason.Paused, 0, 0, 0);
        if (trader == address(0) || c.trader != trader) return (SkipReason.NotFollowing, 0, 0, 0);

        TokenRule memory ruleIn = _rules[c.tokenIn];
        if (!ruleIn.allowed || !_rules[c.tokenOut].allowed) return (SkipReason.TokenNotAllowed, 0, 0, 0);

        fee = IVaultFactory(factory).poolFee(c.tokenIn, c.tokenOut);
        if (fee == 0) return (SkipReason.NoPool, 0, 0, 0);
        address pool = IUniswapV3Factory(uniswapV3Factory).getPool(c.tokenIn, c.tokenOut, fee);
        if (pool == address(0) || pool != c.counterparty) return (SkipReason.NotASwap, 0, 0, 0);

        Limits memory l = _limits;
        // Cooldowns and daily caps are coarse (seconds to days); a few seconds of validator drift is harmless.
        // forge-lint: disable-next-line(block-timestamp)
        if (lastCopyAt != 0 && block.timestamp < lastCopyAt + l.cooldown) return (SkipReason.Cooldown, 0, 0, 0);

        if (ruleIn.maxPerTrade == 0) return (SkipReason.PerTradeCap, 0, 0, 0);
        size = c.traderAmountIn * l.sizeBps / 10_000;
        if (size > ruleIn.maxPerTrade) size = ruleIn.maxPerTrade;
        if (size == 0) return (SkipReason.ZeroSize, 0, 0, 0);

        // forge-lint: disable-next-line(block-timestamp)
        if (_spent[c.tokenIn][block.timestamp / 1 days] + size > ruleIn.maxPerDay) {
            return (SkipReason.DailyCap, 0, 0, 0);
        }
        if (IERC20(c.tokenIn).balanceOf(address(this)) < size) return (SkipReason.InsufficientBalance, 0, 0, 0);

        // The trader's own price, minus the follower's slippage allowance. One division, at the end.
        // traderAmountIn > 0 here, since size == 0 already returned above.
        // False positive: mulDiv multiplies at full precision before its single division.
        // forge-lint: disable-next-line(divide-before-multiply)
        minOut = Math.mulDiv(size * (10_000 - l.maxSlippageBps), c.traderAmountOut, c.traderAmountIn * 10_000);
        return (SkipReason.None, fee, size, minOut);
    }

    // ── Views ──────────────────────────────────────────────────

    function limits() external view returns (Limits memory) {
        return _limits;
    }

    function tokenRule(address token) external view returns (TokenRule memory) {
        return _rules[token];
    }

    function spentToday(address token) external view returns (uint256) {
        return _spent[token][block.timestamp / 1 days];
    }

    // ── Internal ───────────────────────────────────────────────

    function _wrap(uint256 amount) internal {
        emit Deposited(weth, amount);
        IWETH9(weth).deposit{ value: amount }();
    }

    function _setRules(address[] calldata tokens, TokenRule[] calldata rules) internal {
        if (tokens.length != rules.length) revert LengthMismatch();
        for (uint256 i = 0; i < tokens.length; i++) {
            _rules[tokens[i]] = rules[i];
            emit TokenRuleSet(tokens[i], rules[i]);
        }
    }

    /// State and event only; callers notify the factory afterwards.
    function _setFollow(address trader_, Limits calldata limits_) internal {
        if (trader != address(0)) revert AlreadyFollowing();
        if (trader_ == address(0) || trader_ == address(this)) revert InvalidLimits();
        _validate(limits_);
        trader = trader_;
        _limits = limits_;
        lastCopyAt = 0;
        emit Followed(trader_, limits_);
    }

    function _validate(Limits calldata l) internal pure {
        if (l.sizeBps == 0 || l.sizeBps > 10_000 || l.maxSlippageBps > 10_000) revert InvalidLimits();
    }
}
