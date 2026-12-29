// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";

/// @notice Fails when the project's EVM version is raised above London, which
/// would hide instructions that Atveno rejects.
contract LondonEvmTest is Test {
    function test_AcceptsLondonCode() public {
        // PUSH1 0, PUSH1 0, RETURN
        assertTrue(_create(hex"60006000f3") != address(0));
    }

    function test_RejectsPush0() public {
        // PUSH0, PUSH0, RETURN
        assertEq(_create(hex"5f5ff3"), address(0));
    }

    function _create(bytes memory initCode) private returns (address created) {
        assembly {
            created := create(0, add(initCode, 0x20), mload(initCode))
        }
    }
}
