// Runs against the local chain that `make test-chain` starts, after
// tools/smoke/foundry.sh has deployed and verified a copy of the Foundry
// template on it.

import { readFileSync } from "node:fs";
import { atvenoTestnetPredeploys } from "@atveno/chains";
import {
  type Address,
  type Hex,
  createPublicClient,
  http,
  keccak256,
  parseAbi,
} from "viem";
import { describe, expect, it } from "vitest";

const rpcUrl = process.env.ATVENO_LOCAL_RPC_URL;

// First development account of anvil.
const deployer: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

interface Broadcast {
  chain: number;
  transactions: { hash: Hex; contractName: string; contractAddress: Address }[];
}

interface VerificationRequest {
  path: string;
  parameters: Partial<Record<string, string>>;
}

interface CompilerInput {
  sources: Record<string, { content: string }>;
  settings: {
    evmVersion: string;
    optimizer: { enabled: boolean; runs: number };
  };
}

function readResult(name: string): string {
  return readFileSync(
    new URL(`../.cache/smoke/foundry/${name}`, import.meta.url),
    "utf8",
  );
}

function readDeployment(): Broadcast["transactions"][number] {
  const { transactions } = JSON.parse(
    readResult("broadcast.json"),
  ) as Broadcast;
  expect(transactions).toHaveLength(1);
  const [deployment] = transactions;
  if (deployment === undefined) throw new Error("no deployment");
  return deployment;
}

describe.runIf(rpcUrl !== undefined)("local chain", () => {
  const client = createPublicClient({
    // A skipped suite's body still runs, and http() rejects a missing URL.
    transport: http(rpcUrl ?? "http://127.0.0.1:8545", { retryCount: 0 }),
  });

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

  it("has the contract of the copied Foundry template, deployed by a type 2 transaction", async () => {
    const deployment = readDeployment();
    const transaction = await client.getTransaction({ hash: deployment.hash });
    expect(transaction.type).toBe("eip1559");
    const receipt = await client.getTransactionReceipt({
      hash: deployment.hash,
    });
    expect(receipt.status).toBe("success");
    expect(receipt.contractAddress?.toLowerCase()).toBe(
      deployment.contractAddress.toLowerCase(),
    );

    const abi = parseAbi([
      "function owner() view returns (address)",
      "function number() view returns (uint256)",
    ]);
    const address = deployment.contractAddress;
    await expect(
      client.readContract({ address, abi, functionName: "owner" }),
    ).resolves.toBe(deployer);
    await expect(
      client.readContract({ address, abi, functionName: "number" }),
    ).resolves.toBe(42n);
  });

  it("got a verification request that matches the deployment", () => {
    const requests = readResult("verification.jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as VerificationRequest);
    const submissions = requests.filter(
      ({ parameters }) => parameters.action === "verifysourcecode",
    );
    expect(submissions).toHaveLength(1);
    const [submission] = submissions;
    expect(submission?.path).toBe("/api/");
    const parameters = submission?.parameters ?? {};
    expect(parameters.contractaddress?.toLowerCase()).toBe(
      readDeployment().contractAddress.toLowerCase(),
    );
    expect(parameters.contractname).toBe("src/Counter.sol:Counter");
    expect(parameters.compilerversion).toBe("v0.8.24+commit.e11b9ed9");
    // INITIAL_NUMBER, 42. Etherscan's API spells the parameter this way.
    expect(parameters.constructorArguements).toBe("2a".padStart(64, "0"));

    const input = JSON.parse(parameters.sourceCode ?? "") as CompilerInput;
    expect(Object.keys(input.sources)).toEqual(["src/Counter.sol"]);
    expect(input.settings.evmVersion).toBe("london");
    expect(input.settings.optimizer).toEqual({ enabled: true, runs: 200 });
  });
});
