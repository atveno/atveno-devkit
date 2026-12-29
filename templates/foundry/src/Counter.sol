// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title Counter
/// @notice Sample contract: anyone may increment, only the owner may reset.
contract Counter {
    address public immutable owner;
    uint256 public number;

    event Incremented(address indexed by, uint256 number);
    event Reset(uint256 number);

    error NotOwner(address caller);

    constructor(uint256 initialNumber) {
        owner = msg.sender;
        number = initialNumber;
    }

    function increment() external returns (uint256 newNumber) {
        newNumber = ++number;
        emit Incremented(msg.sender, newNumber);
    }

    function reset(uint256 newNumber) external {
        if (msg.sender != owner) revert NotOwner(msg.sender);
        number = newNumber;
        emit Reset(newNumber);
    }
}
