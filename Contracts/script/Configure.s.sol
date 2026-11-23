// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { VaultFactory } from "../src/Vault/VaultFactory.sol";

/// Step 3, back on Base Sepolia. Tells the factory which reactive contract new vaults must trust.
/// Can only be done once, and createVault reverts until it is.
///
///   FACTORY=0x... REACTIVE=0x... forge script script/Configure.s.sol --rpc-url base_sepolia --broadcast --private-key $PK
contract Configure is Script {
    function run() external {
        VaultFactory factory = VaultFactory(payable(vm.envAddress("FACTORY")));
        address reactive = vm.envAddress("REACTIVE");

        vm.startBroadcast();
        factory.setCopyReactive(reactive);
        vm.stopBroadcast();

        console.log("Factory now trusts CopyReactive", reactive);
    }
}
