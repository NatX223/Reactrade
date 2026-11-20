// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { MockUSDC } from "../src/mocks/MockUSDC.sol";
import { VaultFactory } from "../src/Vault/VaultFactory.sol";
import { IWETH9 } from "../src/IUniswap/IWETH9.sol";
import { INonfungiblePositionManager } from "../src/IUniswap/INonfungiblePositionManager.sol";

/// Step 1, on Base Sepolia. Deploys mUSDC + VaultFactory, creates the WETH/mUSDC 0.3% pool at
/// 1 WETH = 3000 mUSDC, seeds full-range liquidity, and funds the starter grant.
///
///   forge script script/DeployBase.s.sol --rpc-url base_sepolia --broadcast --private-key $PK
///
/// Needs ~ SEED_WETH + GRANT_POOL + gas in Base Sepolia ETH.
contract DeployBase is Script {
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant UNI_FACTORY = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant NPM = 0x27F971cb582BF9E50F397e4d29a5C7A34f11faA2;
    address constant WETH = 0x4200000000000000000000000000000000000006;

    uint24 constant FEE = 3000;
    int24 constant TICK_LO = -887220; // full range for tick spacing 60
    int24 constant TICK_HI = 887220;

    // sqrt(price) * 2^96 for 1 WETH = 3000 mUSDC, depending on which token sorts first.
    uint160 constant SQRT_WETH_FIRST = 4339505179874779489431521;              // price = 3000e6 / 1e18
    uint160 constant SQRT_USDC_FIRST = 1446501726624926496477173928747177;     // price = 1e18 / 3000e6

    uint256 constant SEED_WETH = 0.05 ether;
    uint256 constant SEED_USDC = 150e6;
    uint256 constant GRANT_GAS = 0.003 ether;
    uint256 constant GRANT_USDC = 1000e6;
    uint256 constant GRANT_POOL = 0.03 ether; // ten grants

    function run() external {
        address me = msg.sender;
        vm.startBroadcast();

        MockUSDC usdc = new MockUSDC();
        VaultFactory factory = new VaultFactory(PROXY, ROUTER, WETH, UNI_FACTORY, address(usdc));

        usdc.setMinter(address(factory), true);
        factory.setPoolFee(WETH, address(usdc), FEE);
        factory.setGrant(GRANT_GAS, GRANT_USDC, true);
        factory.fundGrantPool{ value: GRANT_POOL }();

        // Pool + liquidity
        bool wethFirst = WETH < address(usdc);
        (address t0, address t1) = wethFirst ? (WETH, address(usdc)) : (address(usdc), WETH);
        (uint256 a0, uint256 a1) = wethFirst ? (SEED_WETH, SEED_USDC) : (SEED_USDC, SEED_WETH);
        address pool = INonfungiblePositionManager(NPM).createAndInitializePoolIfNecessary(
            t0, t1, FEE, wethFirst ? SQRT_WETH_FIRST : SQRT_USDC_FIRST
        );

        IWETH9(WETH).deposit{ value: SEED_WETH }();
        usdc.mint(me, SEED_USDC);
        IWETH9(WETH).approve(NPM, SEED_WETH);
        usdc.approve(NPM, SEED_USDC);
        INonfungiblePositionManager(NPM).mint(
            INonfungiblePositionManager.MintParams({
                token0: t0, token1: t1, fee: FEE, tickLower: TICK_LO, tickUpper: TICK_HI,
                amount0Desired: a0, amount1Desired: a1, amount0Min: 0, amount1Min: 0,
                recipient: me, deadline: block.timestamp + 600
            })
        );

        vm.stopBroadcast();

        console.log("mUSDC        ", address(usdc));
        console.log("VaultFactory ", address(factory));
        console.log("Pool         ", pool);
        console.log("Next: deploy CopyReactive on Lasna with FACTORY=%s", address(factory));
    }
}
