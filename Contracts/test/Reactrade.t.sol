// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";

import { VaultFactory } from "../src/Vault/VaultFactory.sol";
import { Vault } from "../src/Vault/Vault.sol";
import { CopyReactive } from "../src/Reactive/CopyReactive.sol";
import { MockUSDC } from "../src/mocks/MockUSDC.sol";
import { Limits, TokenRule, SkipReason } from "../src/Vault/ReactradeTypes.sol";
import { MockSystem, MockProxy, MockWETH, MockUniFactory, MockRouter } from "./Mocks.sol";

contract ReactradeTest is Test {
    address constant SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 constant ORIGIN = 84532;
    uint256 constant TRANSFER = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;
    uint256 constant FOLLOWED = 0x6178e95c138f06036cdc07a49ed6a3d23008969fa143baeceb037ebae22e8d14;
    uint256 constant UNFOLLOWED = 0x25b48012798806863072289354ed0b3849b73152482d9c6694e5cbb35f38d5e3;
    uint24 constant FEE = 3000;

    MockSystem sys;
    MockProxy proxy;
    MockWETH weth;
    MockUSDC usdc;
    MockUniFactory uni;
    MockRouter router;
    VaultFactory factory;
    CopyReactive reactive;

    address pool = makeAddr("pool");
    address trader = makeAddr("trader");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    event CopyExecuted(address indexed trader, uint256 indexed originTxHash, address tokenIn, address tokenOut,
        uint256 traderAmountIn, uint256 traderAmountOut, uint256 amountIn, uint256 amountOut, uint256 originBlock);
    event CopySkipped(address indexed trader, uint256 indexed originTxHash, SkipReason reason);

    function setUp() public {
        vm.etch(SYSTEM, address(new MockSystem()).code);
        sys = MockSystem(payable(SYSTEM));

        proxy = new MockProxy();
        weth = new MockWETH();
        usdc = new MockUSDC();
        uni = new MockUniFactory();
        router = new MockRouter();

        factory = new VaultFactory(address(proxy), address(router), address(weth), address(uni), address(usdc));
        factory.setPoolFee(address(weth), address(usdc), FEE);
        uni.setPool(address(weth), address(usdc), FEE, pool);
        usdc.setMinter(address(factory), true);

        reactive = new CopyReactive(ORIGIN, address(factory));
        factory.setCopyReactive(address(reactive));

        factory.setGrant(0.003 ether, 1000e6, true);
        vm.deal(address(this), 200 ether);
        factory.fundGrantPool{ value: 1 ether }();

        // Router liquidity at 1 WETH = 3000 mUSDC.
        usdc.mint(address(router), 10_000_000e6);
        weth.deposit{ value: 100 ether }();
        weth.transfer(address(router), 100 ether);
        router.setRate(address(usdc), address(weth), 1e18, 3000e6);
        router.setRate(address(weth), address(usdc), 3000e6, 1e18);
    }

    // ── helpers ────────────────────────────────────────────────

    function _limits() internal pure returns (Limits memory) {
        return Limits({ sizeBps: 1000, maxSlippageBps: 100, cooldown: 60 }); // 10%, 1%, 60 s
    }

    function _createVault(address user) internal returns (Vault) {
        address[] memory tokens = new address[](2);
        tokens[0] = address(usdc);
        tokens[1] = address(weth);
        TokenRule[] memory rules = new TokenRule[](2);
        rules[0] = TokenRule({ allowed: true, maxPerTrade: 200e6, maxPerDay: 1000e6 });
        rules[1] = TokenRule({ allowed: true, maxPerTrade: 1 ether, maxPerDay: 5 ether });
        vm.deal(user, 1 ether);
        vm.prank(user);
        return Vault(payable(factory.createVault{ value: 0.1 ether }(trader, _limits(), tokens, rules, 0.01 ether)));
    }

    function _log(address emitter, uint256 t0, uint256 t1, uint256 t2, bytes memory data, uint256 txHash, uint256 logIndex)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        l.chainId = ORIGIN;
        l.contractAddress = emitter;
        l.topic0 = t0;
        l.topic1 = t1;
        l.topic2 = t2;
        l.data = data;
        l.blockNumber = 1234;
        l.opCode = 3;
        l.txHash = txHash;
        l.logIndex = logIndex;
    }

    function _react(IReactive.LogRecord memory l) internal {
        vm.prank(SYSTEM);
        reactive.react(l);
    }

    function _follow(address vault) internal {
        _react(_log(address(factory), FOLLOWED, uint256(uint160(trader)), uint256(uint160(vault)), "", 1, 0));
    }

    function _transfer(address token, address from, address to, uint256 amount, uint256 txHash, uint256 logIndex) internal {
        _react(_log(token, TRANSFER, uint256(uint160(from)), uint256(uint160(to)), abi.encode(amount), txHash, logIndex));
    }

    /// The trader swaps 1,200 mUSDC for 0.4 WETH through `pool`, logged the way a v3 router logs it:
    /// output first, then input.
    function _traderSwap(uint256 txHash) internal {
        _transfer(address(weth), pool, trader, 0.4 ether, txHash, 0);
        _transfer(address(usdc), trader, pool, 1200e6, txHash, 1);
    }

    /// Delivers a recorded callback the way the proxy would: injects the reactive address as arg 1.
    function _deliver(uint256 i) internal returns (bool ok) {
        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(i);
        bytes memory payload = cb.payload;
        address rvm = address(reactive);
        assembly { mstore(add(payload, 36), rvm) }
        vm.prank(address(proxy));
        (ok,) = cb.recipient.call{ gas: cb.gasLimit }(payload);
    }

    function _copy(Vault v, address counterparty, uint256 usdcIn, uint256 wethOut, uint256 txHash) internal {
        vm.prank(address(proxy));
        v.executeCopy(address(reactive), trader, counterparty, address(usdc), address(weth), usdcIn, wethOut, 1234, txHash);
    }

    // ── CopyReactive: follows and subscriptions ────────────────

    function test_ConstructorSubscribesToFactory() public view {
        assertEq(sys.activeSubs(), 2);
    }

    function test_FirstFollowWatchesTrader() public {
        Vault v = _createVault(alice);
        _follow(address(v));
        assertTrue(reactive.isWatched(trader));
        assertEq(reactive.vaultsOf(trader).length, 1);
        assertEq(sys.activeSubs(), 4); // + Transfer from trader, + Transfer to trader
    }

    function test_SecondFollowerAddsNoSubscriptions() public {
        _follow(address(_createVault(alice)));
        _react(_log(address(factory), FOLLOWED, uint256(uint160(trader)), uint256(uint160(address(_createVault(bob)))), "", 2, 0));
        assertEq(reactive.vaultsOf(trader).length, 2);
        assertEq(sys.activeSubs(), 4);
    }

    function test_LastUnfollowUnsubscribes() public {
        Vault v = _createVault(alice);
        _follow(address(v));
        _react(_log(address(factory), UNFOLLOWED, uint256(uint160(trader)), uint256(uint160(address(v))), "", 3, 0));
        assertFalse(reactive.isWatched(trader));
        assertEq(sys.activeSubs(), 2);
    }

    function test_FollowFromOtherContractIgnored() public {
        _react(_log(makeAddr("spammer"), FOLLOWED, uint256(uint160(trader)), uint256(uint160(alice)), "", 1, 0));
        assertFalse(reactive.isWatched(trader));
    }

    function test_ReactOnlyFromSystem() public {
        vm.expectRevert();
        reactive.react(_log(address(factory), FOLLOWED, 1, 2, "", 1, 0));
    }

    // ── CopyReactive: pairing ──────────────────────────────────

    function test_PairInThenOut_RequestsOneCallbackPerVault() public {
        Vault v = _createVault(alice);
        _follow(address(v));
        _traderSwap(0xabc);
        assertEq(sys.callbackCount(), 1);
        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(0);
        assertEq(cb.recipient, address(v));
        assertEq(cb.chainId, ORIGIN);
        assertEq(cb.gasLimit, 1_000_000);
    }

    function test_PairOutThenIn() public {
        _follow(address(_createVault(alice)));
        _transfer(address(usdc), trader, pool, 1200e6, 0xabc, 0);
        _transfer(address(weth), pool, trader, 0.4 ether, 0xabc, 1);
        assertEq(sys.callbackCount(), 1);
    }

    function test_LoneTransferWaits() public {
        _follow(address(_createVault(alice)));
        _transfer(address(usdc), makeAddr("friend"), trader, 50e6, 0xdef, 0);
        assertEq(sys.callbackCount(), 0);
    }

    function test_TwoOutflowsInOneTxIgnored() public {
        _follow(address(_createVault(alice)));
        _transfer(address(usdc), trader, pool, 600e6, 0xabc, 0);
        _transfer(address(weth), trader, pool, 0.1 ether, 0xabc, 1);
        _transfer(address(weth), pool, trader, 0.4 ether, 0xabc, 2);
        assertEq(sys.callbackCount(), 0);
    }

    function test_DifferentCounterpartiesIgnored() public {
        _follow(address(_createVault(alice)));
        _transfer(address(weth), makeAddr("someone"), trader, 0.4 ether, 0xabc, 0);
        _transfer(address(usdc), trader, pool, 1200e6, 0xabc, 1);
        assertEq(sys.callbackCount(), 0);
    }

    function test_DuplicateLogDoesNotDoubleCopy() public {
        _follow(address(_createVault(alice)));
        _traderSwap(0xabc);
        _traderSwap(0xabc); // same tx hash and log indexes delivered again
        assertEq(sys.callbackCount(), 1);
    }

    function test_UnwatchedWalletIgnored() public {
        _traderSwap(0xabc);
        assertEq(sys.callbackCount(), 0);
    }

    // ── VaultFactory: one-tx onboarding and grant ──────────────

    function test_CreateVault_FundsWrapsGrantsAndFollows() public {
        Vault v = _createVault(alice);
        assertEq(v.owner(), alice);
        assertEq(v.trader(), trader);
        assertEq(address(v).balance, 0.013 ether);          // 0.01 user gas + 0.003 grant
        assertEq(weth.balanceOf(address(v)), 0.09 ether);   // 0.1 sent, 0.01 kept as gas
        assertEq(usdc.balanceOf(address(v)), 1000e6);       // starter mUSDC
        assertTrue(factory.hasClaimedGrant(alice));
        assertEq(factory.vaultOf(alice), address(v));
    }

    function test_OneVaultPerWallet() public {
        _createVault(alice);
        vm.expectRevert(VaultFactory.VaultExists.selector);
        _createVault(alice);
    }

    function test_NoGrantWhenPoolEmpty() public {
        factory.withdrawGrantPool(1 ether, payable(address(this)));
        Vault v = _createVault(alice);
        assertEq(address(v).balance, 0.01 ether);
        assertEq(usdc.balanceOf(address(v)), 0);
        assertFalse(factory.hasClaimedGrant(alice));
    }

    function test_OnlyVaultsCanNotify() public {
        vm.expectRevert(VaultFactory.NotVault.selector);
        factory.notifyFollow(trader);
    }

    // ── Vault: the copy ────────────────────────────────────────

    function test_Copy_FillsProportionally() public {
        Vault v = _createVault(alice);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopyExecuted(trader, 0xabc, address(usdc), address(weth), 1200e6, 0.4 ether, 120e6, 0.04 ether, 1234);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
        assertEq(usdc.balanceOf(address(v)), 880e6);
        assertEq(weth.balanceOf(address(v)), 0.13 ether);
        assertEq(v.spentToday(address(usdc)), 120e6);
        assertEq(usdc.allowance(address(v), address(router)), 0);
    }

    function test_Copy_ClipsToPerTradeCap() public {
        Vault v = _createVault(alice);
        _copy(v, pool, 5000e6, 1.6667 ether, 0xabc); // 10% = 500, cap = 200
        assertEq(usdc.balanceOf(address(v)), 800e6);
    }

    function test_Skip_NotASwap() public {
        Vault v = _createVault(alice);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.NotASwap);
        _copy(v, makeAddr("fakePool"), 1200e6, 0.4 ether, 0xabc);
    }

    function test_Skip_Paused() public {
        Vault v = _createVault(alice);
        vm.prank(alice);
        v.setPaused(true);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.Paused);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
    }

    function test_Skip_NotFollowing() public {
        Vault v = _createVault(alice);
        vm.prank(proxy_());
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(makeAddr("other"), 0xabc, SkipReason.NotFollowing);
        v.executeCopy(address(reactive), makeAddr("other"), pool, address(usdc), address(weth), 1200e6, 0.4 ether, 1, 0xabc);
    }

    function test_Skip_TokenNotAllowed() public {
        Vault v = _createVault(alice);
        vm.prank(alice);
        v.setTokenRule(address(weth), TokenRule({ allowed: false, maxPerTrade: 0, maxPerDay: 0 }));
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.TokenNotAllowed);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
    }

    function test_Skip_Cooldown() public {
        Vault v = _createVault(alice);
        _copy(v, pool, 1200e6, 0.4 ether, 0x1);
        vm.warp(vm.getBlockTimestamp() + 30);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0x2, SkipReason.Cooldown);
        _copy(v, pool, 1200e6, 0.4 ether, 0x2);
        vm.warp(vm.getBlockTimestamp() + 31);
        _copy(v, pool, 1200e6, 0.4 ether, 0x3); // past the cooldown: fills
        assertEq(usdc.balanceOf(address(v)), 760e6);
    }

    function test_Skip_DailyCap() public {
        Vault v = _createVault(alice);
        vm.prank(alice);
        v.setTokenRule(address(usdc), TokenRule({ allowed: true, maxPerTrade: 200e6, maxPerDay: 100e6 }));
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.DailyCap);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
    }

    function test_Skip_InsufficientBalance() public {
        Vault v = _createVault(alice);
        vm.prank(alice);
        v.withdraw(address(usdc), 950e6, alice);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.InsufficientBalance);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
    }

    function test_Skip_Slippage() public {
        Vault v = _createVault(alice);
        router.setRate(address(usdc), address(weth), 1e18, 3100e6); // price moved ~3.3% against us
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.Slippage);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
        assertEq(usdc.balanceOf(address(v)), 1000e6);
        assertEq(usdc.allowance(address(v), address(router)), 0);
    }

    function test_Skip_SwapFailed() public {
        Vault v = _createVault(alice);
        router.setBroken(true);
        vm.expectEmit(true, true, false, true, address(v));
        emit CopySkipped(trader, 0xabc, SkipReason.SwapFailed);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
    }

    function test_SameOriginTxCopiedOnce() public {
        Vault v = _createVault(alice);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
        vm.warp(vm.getBlockTimestamp() + 120);
        _copy(v, pool, 1200e6, 0.4 ether, 0xabc);
        assertEq(usdc.balanceOf(address(v)), 880e6);
    }

    // ── Vault: auth and funds ──────────────────────────────────

    function test_Auth_DirectCallReverts() public {
        Vault v = _createVault(alice);
        vm.expectRevert();
        v.executeCopy(address(reactive), trader, pool, address(usdc), address(weth), 1, 1, 1, 1);
    }

    function test_Auth_WrongReactiveReverts() public {
        Vault v = _createVault(alice);
        vm.prank(address(proxy));
        vm.expectRevert();
        v.executeCopy(makeAddr("otherReactive"), trader, pool, address(usdc), address(weth), 1, 1, 1, 1);
    }

    function test_WithdrawWorksWhilePaused() public {
        Vault v = _createVault(alice);
        vm.startPrank(alice);
        v.setPaused(true);
        v.withdraw(address(usdc), 1000e6, alice);
        vm.stopPrank();
        assertEq(usdc.balanceOf(alice), 1000e6);
    }

    function test_OnlyOwnerCanWithdraw() public {
        Vault v = _createVault(alice);
        vm.prank(bob);
        vm.expectRevert(Vault.NotOwner.selector);
        v.withdraw(address(usdc), 1, bob);
    }

    function test_UnwrapSendsEthAndKeepsGasTank() public {
        Vault v = _createVault(alice);
        uint256 before = alice.balance;
        vm.prank(alice);
        v.unwrap(0.05 ether, payable(alice));
        assertEq(alice.balance, before + 0.05 ether);
        assertEq(address(v).balance, 0.013 ether);
    }

    function test_FundSplitsGasAndTrading() public {
        Vault v = _createVault(alice);
        vm.prank(alice);
        v.fund{ value: 0.2 ether }(0.05 ether);
        assertEq(address(v).balance, 0.063 ether);
        assertEq(weth.balanceOf(address(v)), 0.24 ether);
    }

    function test_UnfollowThenFollowAgain() public {
        Vault v = _createVault(alice);
        vm.startPrank(alice);
        v.unfollow();
        assertEq(v.trader(), address(0));
        v.follow(bob, _limits());
        vm.stopPrank();
        assertEq(v.trader(), bob);
    }

    // ── The full loop, simulated end to end ────────────────────

    function test_FullLoop_SwapToCopy() public {
        Vault v = _createVault(alice);
        _follow(address(v));
        _traderSwap(0xabc);
        assertEq(sys.callbackCount(), 1);
        assertTrue(_deliver(0));
        assertEq(usdc.balanceOf(address(v)), 880e6);
        assertEq(weth.balanceOf(address(v)), 0.13 ether);
    }

    function test_FullLoop_TwoFollowersBothCopy() public {
        Vault a = _createVault(alice);
        Vault b = _createVault(bob);
        _follow(address(a));
        _react(_log(address(factory), FOLLOWED, uint256(uint160(trader)), uint256(uint160(address(b))), "", 2, 0));
        _traderSwap(0xabc);
        assertEq(sys.callbackCount(), 2);
        assertTrue(_deliver(0));
        assertTrue(_deliver(1));
        assertEq(usdc.balanceOf(address(a)), 880e6);
        assertEq(usdc.balanceOf(address(b)), 880e6);
    }

    function proxy_() internal view returns (address) {
        return address(proxy);
    }

    receive() external payable { }
}
