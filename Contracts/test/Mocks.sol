// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { ISwapRouter02 } from "../src/IUniswap/ISwapRouter02.sol";

/// Stands in for Reactive's system contract at 0x8888…8888 in local tests.
/// Records subscriptions and callback requests so tests can inspect them.
contract MockSystem {
    struct Sub { uint256 chainId; address contractAddr; uint256 t0; uint256 t1; uint256 t2; uint256 t3; bool active; }

    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;

    receive() external payable { }

    function debt(address) external pure returns (uint256) { return 0; }

    function subscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        subs.push(Sub(c, a, t0, t1, t2, t3, true));
    }

    function unsubscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        for (uint256 i = 0; i < subs.length; i++) {
            Sub storage s = subs[i];
            if (s.active && s.chainId == c && s.contractAddr == a && s.t0 == t0 && s.t1 == t1 && s.t2 == t2 && s.t3 == t3) {
                s.active = false;
            }
        }
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory cfg) external {
        _callbacks.push(cfg);
    }

    function activeSubs() external view returns (uint256 n) {
        for (uint256 i = 0; i < subs.length; i++) if (subs[i].active) n++;
    }

    function subCount() external view returns (uint256) { return subs.length; }

    function callbackCount() external view returns (uint256) { return _callbacks.length; }

    function callbackAt(uint256 i) external view returns (ISystemContract.CallbackConfiguration_V_1_0 memory) {
        return _callbacks[i];
    }
}

/// Stands in for the Base Sepolia callback proxy: only needs debt() for gasStatus().
contract MockProxy {
    receive() external payable { }
    function debt(address) external pure returns (uint256) { return 0; }
}

contract MockToken is ERC20 {
    uint8 private immutable _dec;
    constructor(string memory n, string memory s, uint8 d) ERC20(n, s) { _dec = d; }
    function decimals() public view override returns (uint8) { return _dec; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockWETH is ERC20 {
    constructor() ERC20("Wrapped Ether", "WETH") { }
    function deposit() external payable { _mint(msg.sender, msg.value); }
    function withdraw(uint256 wad) external {
        _burn(msg.sender, wad);
        (bool ok,) = msg.sender.call{ value: wad }("");
        require(ok, "eth");
    }
    receive() external payable { _mint(msg.sender, msg.value); }
}

/// getPool for a registered unordered pair + fee.
contract MockUniFactory {
    mapping(bytes32 => address) public pools;
    function setPool(address a, address b, uint24 fee, address pool) external { pools[_k(a, b, fee)] = pool; }
    function getPool(address a, address b, uint24 fee) external view returns (address) { return pools[_k(a, b, fee)]; }
    function _k(address a, address b, uint24 fee) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b, fee)) : keccak256(abi.encode(b, a, fee));
    }
}

/// A router that fills at a fixed rate out of its own balance, and reverts like Uniswap's
/// SwapRouter02 when the output is below the minimum.
contract MockRouter {
    mapping(address => mapping(address => uint256)) public num;
    mapping(address => mapping(address => uint256)) public den;
    bool public broken;

    function setRate(address tokenIn, address tokenOut, uint256 n, uint256 d) external {
        num[tokenIn][tokenOut] = n;
        den[tokenIn][tokenOut] = d;
    }

    function setBroken(bool b) external { broken = b; }

    function exactInputSingle(ISwapRouter02.ExactInputSingleParams calldata p) external payable returns (uint256 out) {
        require(!broken, "broken");
        out = p.amountIn * num[p.tokenIn][p.tokenOut] / den[p.tokenIn][p.tokenOut];
        require(out >= p.amountOutMinimum, "Too little received");
        IERC20(p.tokenIn).transferFrom(msg.sender, address(this), p.amountIn);
        IERC20(p.tokenOut).transfer(p.recipient, out);
    }
}
