// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";

/// Debug only, on Lasna. Logs exactly what Reactive delivers to react(), so we can see:
///   A. what value `opCode` has for an ERC-20 Transfer (3? 0xA3?), from a plain subscription
///      to one token contract (mUSDC);
///   B. whether a wildcard subscription (any contract, topic2 = WATCH) delivers at all.
/// Each delivered log emits Seen(tag, opCode, ...). tag 1 = from subscription A, tag 2 = from B.
contract ProbeReactive is AbstractReactive {
    uint256 private constant TRANSFER = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;

    uint256 public immutable chain;
    address public immutable token;
    address public immutable watch;

    event Seen(uint256 indexed tag, uint256 opCode, address emitter, uint256 topic1, uint256 topic2, uint256 dataLength, uint256 txHash);

    constructor(uint256 chain_, address token_, address watch_) payable {
        chain = chain_;
        token = token_;
        watch = watch_;
        // A: every Transfer from the mUSDC contract
        SYSTEM.subscribe(chain_, token_, TRANSFER, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        // B: every Transfer on any contract to `watch` (same shape as CopyReactive's inflow subscription)
        SYSTEM.subscribe(chain_, address(0), TRANSFER, REACTIVE_IGNORE, uint256(uint160(watch_)), REACTIVE_IGNORE);
    }

    function react(LogRecord calldata log_) external onlySystem {
        // A log can match both subscriptions; tag by which one it fits best.
        uint256 tag = log_.contractAddress == token ? 1 : 2;
        emit Seen(tag, log_.opCode, log_.contractAddress, log_.topic1, log_.topic2, log_.data.length, log_.txHash);
    }
}