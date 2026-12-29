// Deploys Counter. The deployer becomes its owner.
//
// Reads DEPLOYER_PRIVATE_KEY (through hardhat.config.ts) and, optionally,
// INITIAL_NUMBER from the environment. Without --network it deploys to a
// simulated chain that is gone when the script ends.

import { network } from "hardhat";

const initialNumber = BigInt(process.env.INITIAL_NUMBER ?? "0");

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();

// Sends an EIP-1559 (type 2) transaction. The hash is printed before the
// script waits: proof-of-work blocks arrive irregularly, so if waiting times
// out, look the transaction up instead of deploying a second time.
const { contract, deploymentTransaction } =
  await viem.sendDeploymentTransaction("Counter", [initialNumber]);
console.log("Chain id:", await publicClient.getChainId());
console.log("Transaction:", deploymentTransaction.hash);

const receipt = await publicClient.waitForTransactionReceipt({
  hash: deploymentTransaction.hash,
});
if (receipt.status !== "success") throw new Error("The deployment reverted.");
console.log("Counter:", contract.address);
