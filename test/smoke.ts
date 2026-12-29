// What the tests of a deployed template copy share. `make test-chain` uses the
// copies first (tools/smoke) and leaves its results in .cache/smoke.

import { readFileSync } from "node:fs";
import {
  type Address,
  type Hex,
  createPublicClient,
  http,
  parseAbi,
} from "viem";
import { expect } from "vitest";

/** Set by `npm run test:chain`; the suites are skipped without it. */
export const rpcUrl = process.env.ATVENO_LOCAL_RPC_URL;

export const client = createPublicClient({
  // A skipped suite's file still loads, and http() rejects a missing URL.
  transport: http(rpcUrl ?? "http://127.0.0.1:8545", { retryCount: 0 }),
});

type Template = "foundry" | "hardhat";

export interface Deployment {
  hash: Hex;
  address: Address;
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

// First development account of anvil.
const deployer: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

export function readResult(template: Template, name: string): string {
  return readFileSync(
    new URL(`../.cache/smoke/${template}/${name}`, import.meta.url),
    "utf8",
  );
}

/** Checks a Counter that was deployed with INITIAL_NUMBER=42. */
export async function expectDeployedCounter({
  hash,
  address,
}: Deployment): Promise<void> {
  const transaction = await client.getTransaction({ hash });
  expect(transaction.type).toBe("eip1559");
  const receipt = await client.getTransactionReceipt({ hash });
  expect(receipt.status).toBe("success");
  expect(receipt.contractAddress?.toLowerCase()).toBe(address.toLowerCase());

  const abi = parseAbi([
    "function owner() view returns (address)",
    "function number() view returns (uint256)",
  ]);
  await expect(
    client.readContract({ address, abi, functionName: "owner" }),
  ).resolves.toBe(deployer);
  await expect(
    client.readContract({ address, abi, functionName: "number" }),
  ).resolves.toBe(42n);
}

/**
 * Checks that the explorer got one verification request, for this address and
 * with the settings of the repository, and returns the rest of it.
 */
export function expectVerification(
  template: Template,
  address: Address,
): { parameters: VerificationRequest["parameters"]; sources: string[] } {
  const submissions = readResult(template, "verification.jsonl")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as VerificationRequest)
    .filter(({ parameters }) => parameters.action === "verifysourcecode");
  expect(submissions).toHaveLength(1);
  const [submission] = submissions;
  expect(submission?.path).toBe("/api/");
  const parameters = submission?.parameters ?? {};
  expect(parameters.contractaddress?.toLowerCase()).toBe(address.toLowerCase());
  expect(parameters.compilerversion).toBe("v0.8.24+commit.e11b9ed9");

  const input = JSON.parse(parameters.sourceCode ?? "") as CompilerInput;
  expect(input.settings.evmVersion).toBe("london");
  expect(input.settings.optimizer).toEqual({ enabled: true, runs: 200 });
  return { parameters, sources: Object.keys(input.sources) };
}

/** INITIAL_NUMBER, 42, as an ABI-encoded constructor argument. */
export const encodedInitialNumber = "2a".padStart(64, "0");
