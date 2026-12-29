// Runs against the local chain that `make test-chain-foundry` starts.

import { atvenoTestnetPredeploys } from "@atveno/chains";
import { keccak256, parseAbi } from "viem";
import { describe, expect, it } from "vitest";
import { client, rpcUrl } from "./smoke.ts";

describe.runIf(rpcUrl !== undefined)("local chain", () => {
  it("has chain id 31337", async () => {
    await expect(client.getChainId()).resolves.toBe(31337);
  });

  it.each(Object.entries(atvenoTestnetPredeploys))(
    "has %s in block 0",
    async (_, { address, codeHash }) => {
      const code = await client.getCode({ address, blockNumber: 0n });
      expect(keccak256(code ?? "0x")).toBe(codeHash);
    },
  );

  it("runs London code and rejects PUSH0", async () => {
    // PUSH1 1, PUSH1 0, MSTORE8, PUSH1 1, PUSH1 0, RETURN: deploys 0x01.
    const london = await client.call({ data: "0x600160005360016000f3" });
    expect(london.data).toBe("0x01");
    // The same with PUSH0 in place of PUSH1 0.
    await expect(client.call({ data: "0x60015f5360015ff3" })).rejects.toThrow();
  });

  it("answers a Multicall3 call", async () => {
    const chainId = await client.readContract({
      address: atvenoTestnetPredeploys.multicall3.address,
      abi: parseAbi(["function getChainId() view returns (uint256)"]),
      functionName: "getChainId",
    });
    expect(chainId).toBe(31337n);
  });
});
