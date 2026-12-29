// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Counter} from "../src/Counter.sol";
import {Test} from "forge-std/Test.sol";

contract CounterTest is Test {
    Counter internal counter;
    address internal owner = makeAddr("owner");

    function setUp() public {
        vm.prank(owner);
        counter = new Counter(7);
    }

    function test_StartsWithConstructorValues() public view {
        assertEq(counter.owner(), owner);
        assertEq(counter.number(), 7);
    }

    function test_AnyoneIncrements() public {
        address caller = makeAddr("caller");
        vm.expectEmit(address(counter));
        emit Counter.Incremented(caller, 8);
        vm.prank(caller);
        assertEq(counter.increment(), 8);
        assertEq(counter.number(), 8);
    }

    function testFuzz_OwnerResets(uint256 newNumber) public {
        vm.expectEmit(address(counter));
        emit Counter.Reset(newNumber);
        vm.prank(owner);
        counter.reset(newNumber);
        assertEq(counter.number(), newNumber);
    }

    function testFuzz_OthersCannotReset(address caller) public {
        vm.assume(caller != owner);
        vm.expectRevert(abi.encodeWithSelector(Counter.NotOwner.selector, caller));
        vm.prank(caller);
        counter.reset(0);
    }
}
