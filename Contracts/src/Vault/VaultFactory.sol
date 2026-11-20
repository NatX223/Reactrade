// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";

import { IVaultFactory } from "./IVaultFactory.sol";
import { Vault } from "./Vault.sol";
import { Limits, TokenRule } from "./ReactradeTypes.sol";

interface IMintable {
    function mint(address to, uint256 amount) external;
}

/// @title VaultFactory: creates vaults, announces follows, pays the testnet starter grant.
/// @notice The owner sets config (pool fees, grant, CopyReactive once). Nothing here can move a vault's funds.
contract VaultFactory is IVaultFactory, Ownable {
    error VaultExists();
    error NotVault();
    error CopyReactiveAlreadySet();
    error CopyReactiveNotSet();
    error GasPortionTooHigh();
    error EthTransferFailed();
    error ZeroAddress();

    address public immutable callbackProxy;
    address public immutable router;
    address public immutable weth;
    address public immutable uniswapV3Factory;
    address public immutable starterToken;

    address public copyReactive;
    uint256 public gasGrant;
    uint256 public starterTokens;
    bool public grantEnabled;

    mapping(address => address) public vaultOf;
    mapping(address => bool) public isVault;
    mapping(address => bool) public hasClaimedGrant;
    mapping(bytes32 => uint24) private _fees;

    modifier onlyVault() {
        if (!isVault[msg.sender]) revert NotVault();
        _;
    }

    constructor(
        address callbackProxy_,
        address router_,
        address weth_,
        address uniswapV3Factory_,
        address starterToken_
    ) Ownable(msg.sender) {
        if (
            callbackProxy_ == address(0) || router_ == address(0) || weth_ == address(0)
                || uniswapV3Factory_ == address(0) || starterToken_ == address(0)
        ) revert ZeroAddress();
        callbackProxy = callbackProxy_;
        router = router_;
        weth = weth_;
        uniswapV3Factory = uniswapV3Factory_;
        starterToken = starterToken_;
    }

    // ── Users ──────────────────────────────────────────────────

    function createVault(
        address trader,
        Limits calldata limits,
        address[] calldata tokens,
        TokenRule[] calldata rules,
        uint256 gasPortion
    ) external payable returns (address vault) {
        if (copyReactive == address(0)) revert CopyReactiveNotSet();
        if (vaultOf[msg.sender] != address(0)) revert VaultExists();
        if (gasPortion > msg.value) revert GasPortionTooHigh();

        // Starter grant: once per wallet, only while the pool (excluding this call's ETH) covers it.
        (uint256 grantGas, uint256 grantTokens) = _claimGrant(msg.sender);

        // ETH goes only to the Vault created right here, never to a caller-chosen address.
        // forge-lint: disable-start(arbitrary-send-eth)
        Vault v = new Vault{ value: gasPortion + grantGas }(
            msg.sender, IPayable(payable(callbackProxy)), copyReactive, router, weth, uniswapV3Factory
        );
        // forge-lint: disable-end(arbitrary-send-eth)
        vault = address(v);
        vaultOf[msg.sender] = vault;
        isVault[vault] = true;
        // The vault's address only exists after `new`; its constructor is our own code and makes no calls.
        // forge-lint: disable-next-line(reentrancy-events)
        emit VaultCreated(msg.sender, vault, trader);
        // forge-lint: disable-next-line(reentrancy-events)
        if (grantGas > 0 || grantTokens > 0) emit GrantPaid(msg.sender, vault, grantGas, grantTokens);

        if (grantTokens > 0) IMintable(starterToken).mint(vault, grantTokens);

        // Wraps the rest as trading funds, sets rules, follows (which calls notifyFollow below).
        // forge-lint: disable-next-line(arbitrary-send-eth)
        v.setup{ value: msg.value - gasPortion }(trader, limits, tokens, rules);
    }

    // ── Called by vaults ───────────────────────────────────────

    function notifyFollow(address trader) external onlyVault {
        emit Followed(trader, msg.sender);
    }

    function notifyUnfollow(address trader) external onlyVault {
        emit Unfollowed(trader, msg.sender);
    }

    // ── Starter grant ──────────────────────────────────────────

    function fundGrantPool() external payable { }

    function setGrant(uint256 gasGrant_, uint256 starterTokens_, bool enabled) external onlyOwner {
        gasGrant = gasGrant_;
        starterTokens = starterTokens_;
        grantEnabled = enabled;
        emit GrantConfigSet(gasGrant_, starterTokens_, enabled);
    }

    function withdrawGrantPool(uint256 amount, address payable to) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        (bool ok,) = to.call{ value: amount }("");
        if (!ok) revert EthTransferFailed();
    }

    // ── Owner config ───────────────────────────────────────────

    function setCopyReactive(address copyReactive_) external onlyOwner {
        if (copyReactive_ == address(0)) revert ZeroAddress();
        if (copyReactive != address(0)) revert CopyReactiveAlreadySet();
        copyReactive = copyReactive_;
    }

    function setPoolFee(address tokenA, address tokenB, uint24 fee) external onlyOwner {
        _fees[_pairKey(tokenA, tokenB)] = fee;
    }

    function poolFee(address tokenA, address tokenB) external view returns (uint24) {
        return _fees[_pairKey(tokenA, tokenB)];
    }

    // ── Internal ───────────────────────────────────────────────

    function _claimGrant(address user) internal returns (uint256 gas, uint256 tokens) {
        if (!grantEnabled || hasClaimedGrant[user]) return (0, 0);
        if (address(this).balance - msg.value < gasGrant) return (0, 0);
        hasClaimedGrant[user] = true;
        return (gasGrant, starterTokens);
    }

    function _pairKey(address a, address b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }
}
