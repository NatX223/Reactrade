// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { ProbeReactive } from "../src/debug/ProbeReactive.sol";

/// Debug only. On Lasna:
///   MUSDC=0x... WATCH=0x... forge script script/DeployProbe.s.sol --rpc-url https://lasna-rpc.rnk.dev/ --private-key $PRIVATE_KEY --broadcast
/// WATCH = an address you will send mUSDC to (e.g. the trader).
contract DeployProbe is Script {
    function run() external {
        vm.startBroadcast();
        ProbeReactive probe = new ProbeReactive{ value: 1 ether }(84532, vm.envAddress("MUSDC"), vm.envAddress("WATCH"));
        vm.stopBroadcast();
        console.log("Probe", address(probe));
    }
}