// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Limits, TokenRule } from "./ReactradeTypes.sol";

/// @title IVaultFactory: on Base Sepolia
/// @notice Creates one vault per user and announces follows/unfollows. CopyReactive listens ONLY
///         to this contract, so nobody can spam it with fake follow events.
///         On a user's first vault it also hands out a starter grant (testnet): gas for the vault's
///         callbacks and some mock USDC to test with.
///         The factory owner can set config but has no way to move any vault's funds.
interface IVaultFactory {
    // ── Events (CopyReactive watches Followed / Unfollowed) ────
    event VaultCreated(address indexed owner, address indexed vault, address indexed trader);
    event Followed(address indexed trader, address indexed vault);
    event Unfollowed(address indexed trader, address indexed vault);
    event GrantPaid(address indexed owner, address indexed vault, uint256 gas, uint256 starterTokens);
    event GrantConfigSet(uint256 gasGrant, uint256 starterTokens, bool enabled);

    // ── Users ──────────────────────────────────────────────────
    /// One transaction to start: deploys the caller's vault, pays the starter grant (once per wallet,
    /// if enabled and funded), sets the token rules, keeps `gasPortion` of msg.value as gas, wraps the
    /// rest as trading funds, and follows `trader`.
    function createVault(
        address trader,
        Limits calldata limits,
        address[] calldata tokens,
        TokenRule[] calldata rules,
        uint256 gasPortion
    ) external payable returns (address vault);

    // ── Called by vaults only ──────────────────────────────────
    function notifyFollow(address trader) external;
    function notifyUnfollow(address trader) external;

    // ── Starter grant ──────────────────────────────────────────
    /// Anyone can top up the ETH that pays gas grants.
    function fundGrantPool() external payable;
    /// Owner: grant size in ETH, starter mUSDC minted into each new vault, and on/off.
    function setGrant(uint256 gasGrant, uint256 starterTokens, bool enabled) external;
    /// Owner: take unused grant-pool ETH back. Touches only the factory's own balance, never a vault.
    function withdrawGrantPool(uint256 amount, address payable to) external;
    function hasClaimedGrant(address user) external view returns (bool);
    function gasGrant() external view returns (uint256);
    function starterTokens() external view returns (uint256);
    function starterToken() external view returns (address);   // mock USDC; the factory must be its minter
    function grantEnabled() external view returns (bool);

    // ── Owner config ───────────────────────────────────────────
    /// One-time: the CopyReactive address every new vault trusts as its callback sender.
    function setCopyReactive(address copyReactive) external;
    /// Uniswap v3 fee tier for a token pair (0 = pair not supported).
    function setPoolFee(address tokenA, address tokenB, uint24 fee) external;

    // ── Views ──────────────────────────────────────────────────
    function vaultOf(address owner) external view returns (address);
    function isVault(address vault) external view returns (bool);
    function poolFee(address tokenA, address tokenB) external view returns (uint24);
    function copyReactive() external view returns (address);
    function callbackProxy() external view returns (address);     // 0x476F44b11F5C942c58f4c8E3d0300E5710743585
    function router() external view returns (address);            // SwapRouter02 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4
    function weth() external view returns (address);              // 0x4200000000000000000000000000000000000006
    function uniswapV3Factory() external view returns (address);  // 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24
}
