// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice The one Uniswap v3 SwapRouter02 call the vault needs.
/// SwapRouter02's struct has NO deadline field (the old SwapRouter's does, with a different selector).
/// Base Sepolia: 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4
interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}
