// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Counter} from "../src/Counter.sol";
import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";

/// @notice Deploys Counter. The deployer becomes its owner.
/// @dev Reads DEPLOYER_PRIVATE_KEY and, optionally, INITIAL_NUMBER from the
/// environment. forge sends EIP-1559 (type 2) transactions unless it is given
/// --legacy.
contract Deploy is Script {
    function run() external returns (Counter counter) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 initialNumber = vm.envOr("INITIAL_NUMBER", uint256(0));

        vm.startBroadcast(deployerKey);
        counter = new Counter(initialNumber);
        vm.stopBroadcast();

        console.log("Chain id:", block.chainid);
        console.log("Counter:", address(counter));
    }
}
