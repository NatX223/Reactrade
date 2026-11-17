// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title IVaultFactory: on Base Sepolia
/// @notice Creates one vault per user and announces follows/unfollows. CopyReactive listens ONLY
///         to this contract, so nobody can spam it with fake follow events.
///         The factory owner can set config but has no way to move any vault's funds.
interface IVaultFactory {
    // ── Events (CopyReactive watches the last two) ─────────────
    event VaultCreated(address indexed owner, address indexed vault);
    event Followed(address indexed trader, address indexed vault);
    event Unfollowed(address indexed trader, address indexed vault);

    // ── Users ──────────────────────────────────────────────────
    /// Deploys the caller's vault (one per user).
    function createVault() external returns (address vault);

    // ── Called by vaults only ──────────────────────────────────
    function notifyFollow(address trader) external;
    function notifyUnfollow(address trader) external;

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
    function callbackProxy() external view returns (address); // 0x476F44b11F5C942c58f4c8E3d0300E5710743585
    function router() external view returns (address);        // SwapRouter02 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4
    function weth() external view returns (address);          // 0x4200000000000000000000000000000000000006
}
