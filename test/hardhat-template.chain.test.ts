// Runs against the local chain that `make test-chain-hardhat` starts, after
// tools/smoke/hardhat.sh has deployed and verified a copy of the template.

import { isAddress, isHash } from "viem";
import { describe, expect, it } from "vitest";
import {
  type Deployment,
  encodedInitialNumber,
  expectDeployedCounter,
  expectVerification,
  readResult,
  rpcUrl,
} from "./smoke.ts";

// What scripts/deploy.ts printed.
function readDeployment(): Deployment {
  const output = readResult("hardhat", "deploy.txt");
  const hash = /^Transaction: (\S+)$/m.exec(output)?.[1] ?? "";
  const address = /^Counter: (\S+)$/m.exec(output)?.[1] ?? "";
  if (!isHash(hash) || !isAddress(address)) throw new Error("no deployment");
  return { hash, address };
}

describe.runIf(rpcUrl !== undefined)("copy of the Hardhat template", () => {
  it("deployed its contract by a type 2 transaction", async () => {
    await expectDeployedCounter(readDeployment());
  });

  it("sent a verification request that matches the deployment", () => {
    const { address } = readDeployment();
    const { parameters, sources } = expectVerification("hardhat", address);
    expect(parameters.contractname).toBe(
      "project/contracts/Counter.sol:Counter",
    );
    expect(sources).toEqual(["project/contracts/Counter.sol"]);
    expect(parameters.constructorArguments).toBe(encodedInitialNumber);
  });
});
