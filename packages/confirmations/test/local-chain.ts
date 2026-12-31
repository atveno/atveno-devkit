// The chain that `make test-chain-confirmations` starts: anvil, which mines and
// reorganises only when a test tells it to.

import {
  type Address,
  type Client,
  type Hash,
  type Hex,
  createTestClient,
  http,
  keccak256,
  publicActions,
  rpcSchema,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { afterEach, beforeEach, expect, vi } from "vitest";
import {
  type SentTransaction,
  type TransactionState,
  type WaitForConfirmationsOptions,
  waitForConfirmations,
} from "../src/index.ts";

/** Set by `npm run test:chain`; the suites are skipped without it. */
export const rpcUrl = process.env.ATVENO_LOCAL_RPC_URL;

const CHAIN_ID = 31337;

/** What anvil has and viem's test client does not. */
type OtherAnvilMethods = [
  {
    Method: "anvil_dropAllTransactions";
    Parameters?: undefined;
    ReturnType: null;
  },
  {
    Method: "anvil_reorg";
    Parameters: [depth: number, transactions: [raw: Hex, block: number][]];
    ReturnType: null;
  },
  {
    Method: "anvil_rollback";
    Parameters: [depth: number];
    ReturnType: null;
  },
];

export const client = createTestClient({
  mode: "anvil",
  rpcSchema: rpcSchema<OtherAnvilMethods>(),
  // A skipped suite's file still loads, and http() rejects a missing URL.
  transport: http(rpcUrl ?? "http://127.0.0.1:8545", { retryCount: 0 }),
}).extend(publicActions);

/** Every test starts from the same block, whatever the one before it did. */
export function useLocalChain(): void {
  let snapshot: Hex;
  beforeEach(async () => {
    snapshot = await client.snapshot();
  });
  afterEach(async () => {
    await client.request({ method: "anvil_dropAllTransactions" });
    await client.revert({ id: snapshot });
  });
}

/** The first account that anvil gives coins to. Anvil publishes its key. */
export const sender = mnemonicToAccount(
  "test test test test test test test test test test test junk",
);

export const recipient: Address = "0x0000000000000000000000000000000000000b0b";

export interface SignedTransaction {
  readonly hash: Hash;
  readonly raw: Hex;
  readonly content: SentTransaction;
}

interface TransactionFields extends Partial<
  Pick<SentTransaction, "to" | "value" | "input">
> {
  readonly tip?: bigint;
}

/**
 * Signs the sender's first transaction. Of two, the pool keeps the one with the
 * higher `tip`.
 */
export async function sign({
  to = recipient,
  value = 1n,
  input = "0x",
  tip = 1_000_000_000n,
}: TransactionFields = {}): Promise<SignedTransaction> {
  const nonce = 0;
  const raw = await sender.signTransaction({
    type: "eip1559",
    chainId: CHAIN_ID,
    nonce,
    to,
    value,
    data: input,
    gas: 100_000n,
    maxPriorityFeePerGas: tip,
    maxFeePerGas: 10n * tip,
  });
  const content = { from: sender.address, nonce, to, value, input };
  return { hash: keccak256(raw), raw, content };
}

/** Signs what a wallet's "cancel" sends. */
export function signCancellation(): Promise<SignedTransaction> {
  return sign({ to: sender.address, value: 0n });
}

export async function send({ raw }: SignedTransaction): Promise<void> {
  await client.sendRawTransaction({ serializedTransaction: raw });
}

/** Mines blocks, the first one with everything that is in the pool. */
export async function mine(blocks = 1): Promise<void> {
  await client.mine({ blocks });
}

/**
 * Replaces the last `depth` blocks by as many new ones. The new blocks are
 * empty except for `transactions`, each with the index of its block, from 0.
 * Unlike most nodes, anvil forgets the transactions of the blocks it removes.
 */
export async function reorganise(
  depth: number,
  ...transactions: [SignedTransaction, number][]
): Promise<void> {
  await client.request({
    method: "anvil_reorg",
    params: [depth, transactions.map(([{ raw }, block]) => [raw, block])],
  });
}

/** The latest block, as the package names it. */
export async function latest() {
  const { number, hash } = await client.getBlock();
  return { number, hash };
}

/**
 * Starts to wait for 3 confirmations, and returns when a first state has been
 * reported. `reaches` resolves when the last one has these fields. A poll can
 * fall in the middle of a change to the chain, so tests do not rely on the
 * exact list of states.
 */
export async function startWaitingFor(
  hash: Hash,
  options: Partial<WaitForConfirmationsOptions> = {},
  waitingClient: Client = client,
) {
  const states: TransactionState[] = [];
  const result = waitForConfirmations(waitingClient, {
    hash,
    confirmations: 3,
    timeout: 20_000,
    pollingInterval: 20,
    onProgress: (state) => states.push(state),
    ...options,
  });
  // A test that fails earlier does not look at it.
  result.catch(() => undefined);
  const eventually = (check: () => void) =>
    vi.waitFor(check, { timeout: 10_000, interval: 10 });
  await eventually(() => {
    expect(states).not.toHaveLength(0);
  });
  const reaches = (state: Partial<TransactionState>) =>
    eventually(() => {
      expect(states.at(-1)).toMatchObject(state);
    });
  return { result, reaches };
}
