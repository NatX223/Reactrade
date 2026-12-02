// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// Test fixture for script/proof/*.sh: emits the same events as the real Vault and
/// CopyReactive, for any swap hash, so the scripts' log parsing can run against anvil.
contract FakeVault {
    event CopyExecuted(
        address indexed trader,
        uint256 indexed originTxHash,
        address tokenIn,
        address tokenOut,
        uint256 traderAmountIn,
        uint256 traderAmountOut,
        uint256 amountIn,
        uint256 amountOut,
        uint256 originBlock
    );
    event CopySkipped(address indexed trader, uint256 indexed originTxHash, uint8 reason);
    event CopyRequested(address indexed trader, address indexed vault, uint256 indexed originTxHash);

    /// Stand-in for the trader's swap: any successful tx works as the "origin".
    function swap() external { }

    function fill(address trader, uint256 originTxHash) external {
        emit CopyExecuted(trader, originTxHash, address(1), address(2), 1e6, 3e14, 5e5, 1.5e14, block.number);
    }

    function skip(address trader, uint256 originTxHash, uint8 reason) external {
        emit CopySkipped(trader, originTxHash, reason);
    }

    function request(address trader, address vault, uint256 originTxHash) external {
        emit CopyRequested(trader, vault, originTxHash);
    }
}
