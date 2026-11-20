// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice The one Uniswap v3 factory call the vault needs. Base Sepolia: 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24
interface IUniswapV3Factory {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address pool);
}
