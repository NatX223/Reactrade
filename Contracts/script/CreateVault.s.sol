// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { VaultFactory } from "../src/Vault/VaultFactory.sol";
import { Vault } from "../src/Vault/Vault.sol";
import { Limits, TokenRule } from "../src/Vault/ReactradeTypes.sol";

/// The follower's side, on Base Sepolia: create a vault that copies TRADER, in one transaction.
/// Uses the app's "Balanced" preset unless overridden. Run it with the FOLLOWER's key.
///
///   FACTORY=0x... MUSDC=0x... TRADER=0x... forge script script/CreateVault.s.sol \
///     --rpc-url https://sepolia.base.org --broadcast --private-key $FOLLOWER_PK
///
/// Optional env:
///   AMOUNT      ETH to send in wei (default 0.01 ether). Can be 0: the starter grant still pays.
///   GAS_PCT     share of AMOUNT kept as gas, 0-100 (default 50; the rest is wrapped to WETH)
///   SIZE_BPS    share of the trader's size (default 1000 = 10%)
///   SLIP_BPS    max slippage vs the trader's fill (default 200 = 2%: the test pool is thin)
///   COOLDOWN    seconds between copies (default 0 for testing; the app's Balanced preset uses 60)
contract CreateVault is Script {
    address constant WETH = 0x4200000000000000000000000000000000000006;

    function run() external {
        VaultFactory factory = VaultFactory(payable(vm.envAddress("FACTORY")));
        address musdc = vm.envAddress("MUSDC");
        address trader = vm.envAddress("TRADER");

        uint256 amount = vm.envOr("AMOUNT", uint256(0.01 ether));
        uint256 gasPortion = amount * vm.envOr("GAS_PCT", uint256(50)) / 100;

        Limits memory limits = Limits({
            sizeBps: uint16(vm.envOr("SIZE_BPS", uint256(1000))),
            maxSlippageBps: uint16(vm.envOr("SLIP_BPS", uint256(200))),
            cooldown: uint32(vm.envOr("COOLDOWN", uint256(0)))
        });

        // Balanced caps: 200 mUSDC per trade, 1,000 per day; WETH caps at the 3,000 mUSDC reference price.
        address[] memory tokens = new address[](2);
        tokens[0] = musdc;
        tokens[1] = WETH;
        TokenRule[] memory rules = new TokenRule[](2);
        rules[0] = TokenRule({ allowed: true, maxPerTrade: 200e6, maxPerDay: 1000e6 });
        rules[1] = TokenRule({ allowed: true, maxPerTrade: 0.0667 ether, maxPerDay: 0.3334 ether });

        vm.startBroadcast();
        address vault = factory.createVault{ value: amount }(trader, limits, tokens, rules, gasPortion);
        vm.stopBroadcast();

        (uint256 tank, uint256 debt) = Vault(payable(vault)).gasStatus();
        console.log("Vault          ", vault);
        console.log("Following      ", Vault(payable(vault)).trader());
        console.log("Gas tank (wei) ", tank);
        console.log("Debt (wei)     ", debt);
        console.log("Grant claimed  ", factory.hasClaimedGrant(msg.sender));
    }
}
