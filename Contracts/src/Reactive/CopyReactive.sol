// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";

import { ICopyReactive } from "./ICopyReactive.sol";
import { IVault } from "../Vault/IVault.sol";

/// @title CopyReactive (Reactive Lasna)
/// @notice Hears follows from the factory, watches each followed trader's ERC-20 transfers, pairs a
///         token out with a token in from the same tx through the same counterparty, and asks
///         Reactive to call executeCopy on every vault following that trader.
contract CopyReactive is ICopyReactive, AbstractReactive {
    error NotOwner();
    error GasLimitTooLow();
    error ZeroAddress();

    uint256 private constant TRANSFER_TOPIC = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;
    uint256 private constant FOLLOWED_TOPIC = 0x6178e95c138f06036cdc07a49ed6a3d23008969fa143baeceb037ebae22e8d14;
    uint256 private constant UNFOLLOWED_TOPIC = 0x25b48012798806863072289354ed0b3849b73152482d9c6694e5cbb35f38d5e3;

    /// One side of a trader's swap: what moved, how much, and who was on the other end.
    struct Side {
        address token;
        address counterparty;
        uint256 amount;
        bool set;
    }

    /// Both sides for one trader in one tx. `done` once paired or found ambiguous.
    struct Pending {
        Side out;
        Side inn;
        bool done;
    }

    uint256 public immutable originChainId;
    address public immutable factory;
    address public immutable owner;

    uint256 public maxVaultsPerTrader = 10;
    uint64 public callbackGasLimit = 1_000_000;

    mapping(address => bool) public isWatched;
    mapping(address => address[]) private _vaults;
    /// trader => vault => index in _vaults + 1 (0 = not listed)
    mapping(address => mapping(address => uint256)) private _vaultIndex;
    /// txHash => trader => sides seen so far
    mapping(uint256 => mapping(address => Pending)) private _pending;
    /// txHash => logIndex => already processed
    mapping(uint256 => mapping(uint256 => bool)) private _seen;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @param originChainId_ 84532 (Base Sepolia).
    /// @param factory_ The VaultFactory on that chain.
    constructor(uint256 originChainId_, address factory_) payable {
        if (factory_ == address(0)) revert ZeroAddress();
        originChainId = originChainId_;
        factory = factory_;
        owner = msg.sender;
        SYSTEM.subscribe(originChainId_, factory_, FOLLOWED_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChainId_, factory_, UNFOLLOWED_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    // ── Entry point: every subscribed log lands here ───────────

    function react(LogRecord calldata log_) external onlySystem {
        if (log_.chainId != originChainId) return;

        if (log_.topic0 == TRANSFER_TOPIC) {
            if (log_.opCode == 3) _onTransfer(log_);
        } else if (log_.contractAddress == factory) {
            if (log_.topic0 == FOLLOWED_TOPIC) _onFollow(_addr(log_.topic1), _addr(log_.topic2));
            else if (log_.topic0 == UNFOLLOWED_TOPIC) _onUnfollow(_addr(log_.topic1), _addr(log_.topic2));
        }
        // Anything else: return quietly. Never revert to filter (reverts are still charged).
    }

    // ── Follows ────────────────────────────────────────────────

    function _onFollow(address trader, address vault) internal {
        if (_vaultIndex[trader][vault] != 0) return;
        _vaults[trader].push(vault);
        _vaultIndex[trader][vault] = _vaults[trader].length;
        emit VaultRegistered(trader, vault);
        if (!isWatched[trader]) _watch(trader);
    }

    function _onUnfollow(address trader, address vault) internal {
        uint256 idx = _vaultIndex[trader][vault];
        if (idx == 0) return;
        address[] storage list = _vaults[trader];
        address last = list[list.length - 1];
        list[idx - 1] = last;
        _vaultIndex[trader][last] = idx;
        list.pop();
        delete _vaultIndex[trader][vault];
        emit VaultUnregistered(trader, vault);
        if (list.length == 0 && isWatched[trader]) _unwatch(trader);
    }

    /// Two subscriptions per trader, on any token contract: transfers out (topic1) and in (topic2).
    function _watch(address trader) internal {
        isWatched[trader] = true;
        emit TraderWatched(trader);
        uint256 t = uint256(uint160(trader));
        SYSTEM.subscribe(originChainId, address(0), TRANSFER_TOPIC, t, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChainId, address(0), TRANSFER_TOPIC, REACTIVE_IGNORE, t, REACTIVE_IGNORE);
    }

    /// Exactly the same six arguments as _watch, or the subscription silently stays.
    function _unwatch(address trader) internal {
        isWatched[trader] = false;
        emit TraderUnwatched(trader);
        uint256 t = uint256(uint160(trader));
        SYSTEM.unsubscribe(originChainId, address(0), TRANSFER_TOPIC, t, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.unsubscribe(originChainId, address(0), TRANSFER_TOPIC, REACTIVE_IGNORE, t, REACTIVE_IGNORE);
    }

    // ── Transfers and pairing ──────────────────────────────────

    function _onTransfer(LogRecord calldata log_) internal {
        if (_seen[log_.txHash][log_.logIndex]) return;
        _seen[log_.txHash][log_.logIndex] = true;

        address from = _addr(log_.topic1);
        address to = _addr(log_.topic2);
        if (from == to) return;
        uint256 amount = abi.decode(log_.data, (uint256));

        // One log can be an outflow for one watched trader and an inflow for another.
        if (isWatched[from]) _record(log_.txHash, log_.blockNumber, from, true, log_.contractAddress, to, amount);
        if (isWatched[to]) _record(log_.txHash, log_.blockNumber, to, false, log_.contractAddress, from, amount);
    }

    function _record(
        uint256 txHash,
        uint256 blockNumber,
        address trader,
        bool isOut,
        address token,
        address counterparty,
        uint256 amount
    ) internal {
        Pending storage p = _pending[txHash][trader];
        if (p.done) return;

        Side storage s = isOut ? p.out : p.inn;
        if (s.set) {
            // A second outflow or inflow in the same tx: not a simple swap. Copy nothing.
            p.done = true;
            return;
        }
        s.token = token;
        s.counterparty = counterparty;
        s.amount = amount;
        s.set = true;

        if (p.out.set && p.inn.set) {
            p.done = true;
            bool looksLikeSwap = p.out.token != p.inn.token
                && p.out.amount > 0
                && p.inn.amount > 0
                && p.out.counterparty == p.inn.counterparty;
            if (looksLikeSwap) _dispatch(trader, txHash, blockNumber, p);
        }
    }

    function _dispatch(address trader, uint256 txHash, uint256 blockNumber, Pending storage p) internal {
        // Earlier SYSTEM calls in this react() (e.g. subscribe) only reach the trusted system contract.
        // forge-lint: disable-next-line(reentrancy-events)
        emit SwapPaired(trader, txHash, p.out.token, p.inn.token, p.out.amount, p.inn.amount);

        bytes memory payload = abi.encodeCall(
            IVault.executeCopy,
            (
                address(0), // replaced by the network with this contract's address
                trader,
                p.out.counterparty,
                p.out.token,
                p.inn.token,
                p.out.amount,
                p.inn.amount,
                blockNumber,
                txHash
            )
        );

        address[] storage list = _vaults[trader];
        uint256 n = list.length < maxVaultsPerTrader ? list.length : maxVaultsPerTrader;
        // forge-lint: disable-next-line(reentrancy-events)
        if (list.length > n) emit FollowerCapReached(trader, txHash, list.length - n);
        for (uint256 i = 0; i < n; i++) {
            // forge-lint: disable-next-line(reentrancy-events)
            emit CopyRequested(trader, list[i], txHash);
            // One callback per follower is the design; the loop is capped by maxVaultsPerTrader and
            // only calls the trusted SYSTEM contract.
            // forge-lint: disable-start(calls-loop)
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: originChainId,
                    recipient: list[i],
                    gasLimit: callbackGasLimit,
                    payload: payload
                })
            );
            // forge-lint: disable-end(calls-loop)
        }
    }

    // ── Payment and tuning ─────────────────────────────────────

    function coverDebt() external {
        _coverDebt();
    }

    function setMaxVaultsPerTrader(uint256 max) external onlyOwner {
        maxVaultsPerTrader = max;
    }

    function setCallbackGasLimit(uint64 gasLimit) external onlyOwner {
        if (gasLimit < 100_000) revert GasLimitTooLow();
        callbackGasLimit = gasLimit;
    }

    // ── Views ──────────────────────────────────────────────────

    function vaultsOf(address trader) external view returns (address[] memory) {
        return _vaults[trader];
    }

    function _addr(uint256 topic) internal pure returns (address) {
        // casting to 'uint160' is safe because address topics are left-padded 20-byte values
        // forge-lint: disable-next-line(unsafe-typecast)
        return address(uint160(topic));
    }
}
