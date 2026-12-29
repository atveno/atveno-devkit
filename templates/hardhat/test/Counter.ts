import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress } from "viem";

describe("Counter", async () => {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const [owner, other] = await viem.getWalletClients();
  assert.ok(owner !== undefined && other !== undefined);
  const ownerAddress = getAddress(owner.account.address);
  const otherAddress = getAddress(other.account.address);

  it("starts with the constructor's values", async () => {
    const counter = await viem.deployContract("Counter", [7n]);
    assert.equal(await counter.read.owner(), ownerAddress);
    assert.equal(await counter.read.number(), 7n);
  });

  it("lets anyone increment", async () => {
    const counter = await viem.deployContract("Counter", [7n]);
    await viem.assertions.emitWithArgs(
      counter.write.increment({ account: other.account }),
      counter,
      "Incremented",
      [otherAddress, 8n],
    );
    assert.equal(await counter.read.number(), 8n);
  });

  it("lets the owner reset", async () => {
    const counter = await viem.deployContract("Counter", [7n]);
    await viem.assertions.emitWithArgs(
      counter.write.reset([100n]),
      counter,
      "Reset",
      [100n],
    );
    assert.equal(await counter.read.number(), 100n);
  });

  it("does not let others reset", async () => {
    const counter = await viem.deployContract("Counter", [7n]);
    await viem.assertions.revertWithCustomErrorWithArgs(
      counter.write.reset([0n], { account: other.account }),
      counter,
      "NotOwner",
      [otherAddress],
    );
    assert.equal(await counter.read.number(), 7n);
  });

  it("is deployed by an EIP-1559 transaction", async () => {
    const { deploymentTransaction } = await viem.sendDeploymentTransaction(
      "Counter",
      [7n],
    );
    assert.equal(deploymentTransaction.type, "eip1559");
    const receipt = await publicClient.waitForTransactionReceipt({
      hash: deploymentTransaction.hash,
    });
    assert.equal(receipt.status, "success");
  });
});
