// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Script, console } from "forge-std/Script.sol";
import { ISwapRouter02 } from "../src/IUniswap/ISwapRouter02.sol";
import { IWETH9 } from "../src/IUniswap/IWETH9.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// A demo trader's swap on Base Sepolia, through the real Uniswap router.
/// Run it with the trader's key; every vault following that wallet should echo it ~1s later.
///
///   USDC=0x... DIRECTION=buy  AMOUNT=30000000          forge script script/DemoSwap.s.sol --rpc-url base_sepolia --broadcast --private-key $TRADER_PK
///   USDC=0x... DIRECTION=sell AMOUNT=10000000000000000 forge script ...
///
/// buy  = spend AMOUNT mUSDC (6 decimals) for WETH
/// sell = spend AMOUNT WETH (wei) for mUSDC; wraps ETH first if the trader lacks WETH
contract DemoSwap is Script {
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant WETH = 0x4200000000000000000000000000000000000006;
    uint24 constant FEE = 3000;

    function run() external {
        address usdc = vm.envAddress("USDC");
        bool buy = keccak256(bytes(vm.envString("DIRECTION"))) == keccak256("buy");
        uint256 amount = vm.envUint("AMOUNT");
        (address tokenIn, address tokenOut) = buy ? (usdc, WETH) : (WETH, usdc);

        vm.startBroadcast();
        if (!buy) {
            uint256 have = IWETH9(WETH).balanceOf(msg.sender);
            if (have < amount) IWETH9(WETH).deposit{ value: amount - have }();
        }
        IERC20(tokenIn).approve(ROUTER, amount);
        uint256 out = ISwapRouter02(ROUTER).exactInputSingle(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: tokenIn, tokenOut: tokenOut, fee: FEE, recipient: msg.sender,
                amountIn: amount, amountOutMinimum: 0, sqrtPriceLimitX96: 0
            })
        );
        vm.stopBroadcast();

        console.log("swapped in ", amount);
        console.log("got out    ", out);
    }
}
