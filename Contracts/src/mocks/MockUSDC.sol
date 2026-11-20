// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";

/// @title MockUSDC (testnet only)
/// @notice 6-decimal test dollar for the WETH/mUSDC pool. The owner and approved minters (the
///         VaultFactory, for starter grants) can mint.
contract MockUSDC is ERC20, Ownable {
    mapping(address => bool) public isMinter;

    event MinterSet(address indexed minter, bool allowed);

    error NotMinter();

    constructor() ERC20("Mock USDC", "mUSDC") Ownable(msg.sender) {
        isMinter[msg.sender] = true;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function setMinter(address minter, bool allowed) external onlyOwner {
        emit MinterSet(minter, allowed);
        // False positive: the change is announced by MinterSet just above.
        // forge-lint: disable-next-line(missing-events-access-control)
        isMinter[minter] = allowed;
    }

    function mint(address to, uint256 amount) external {
        if (!isMinter[msg.sender]) revert NotMinter();
        _mint(to, amount);
    }
}
