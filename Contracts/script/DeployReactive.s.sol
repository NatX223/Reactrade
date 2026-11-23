// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { CopyReactive } from "../src/Reactive/CopyReactive.sol";

/// Step 2, on Reactive Lasna. The constructor subscribes to the factory's Followed/Unfollowed.
///
///   FACTORY=0x... forge script script/DeployReactive.s.sol --rpc-url lasna --broadcast --private-key $PK
///
/// Sends REACT_FUNDING lREACT along so it can pay for its own react() runs and callbacks.
contract DeployReactive is Script {
    uint256 constant BASE_SEPOLIA = 84532;

    function run() external {
        address factory = vm.envAddress("FACTORY");
        uint256 funding = vm.envOr("REACT_FUNDING", uint256(7 ether));

        vm.startBroadcast();
        CopyReactive reactive = new CopyReactive{ value: funding }(BASE_SEPOLIA, factory);
        vm.stopBroadcast();

        console.log("CopyReactive ", address(reactive));
        console.log("Next: FACTORY=%s REACTIVE=%s forge script script/Configure.s.sol ...", factory, address(reactive));
    }
}
