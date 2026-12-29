// Runs against the local chain that `make test-chain-foundry` starts, after
// tools/smoke/foundry.sh has deployed and verified a copy of the template.

import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import {
  type Deployment,
  encodedInitialNumber,
  expectDeployedCounter,
  expectVerification,
  readResult,
  rpcUrl,
} from "./smoke.ts";

interface Broadcast {
  transactions: { hash: Hex; contractName: string; contractAddress: Address }[];
}

function readDeployment(): Deployment {
  const { transactions } = JSON.parse(
    readResult("foundry", "broadcast.json"),
  ) as Broadcast;
  expect(transactions).toHaveLength(1);
  const [deployment] = transactions;
  if (deployment === undefined) throw new Error("no deployment");
  return { hash: deployment.hash, address: deployment.contractAddress };
}

describe.runIf(rpcUrl !== undefined)("copy of the Foundry template", () => {
  it("deployed its contract by a type 2 transaction", async () => {
    await expectDeployedCounter(readDeployment());
  });

  it("sent a verification request that matches the deployment", () => {
    const { address } = readDeployment();
    const { parameters, sources } = expectVerification("foundry", address);
    expect(parameters.contractname).toBe("src/Counter.sol:Counter");
    expect(sources).toEqual(["src/Counter.sol"]);
    // Etherscan's API spells the parameter this way.
    expect(parameters.constructorArguements).toBe(encodedInitialNumber);
  });
});
