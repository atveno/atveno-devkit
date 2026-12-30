import { createClient, createPublicClient } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  InvalidWaitOptionError,
  type TransactionState,
  type WaitForConfirmationsOptions,
  waitForConfirmations,
} from "../src/index.ts";
import {
  MockChain,
  type MockBlock,
  type MockTransaction,
  formatReceipt,
  newTransaction,
} from "./mock-chain.ts";

const POLLING_INTERVAL = 1_000;

let chain: MockChain;
let transaction: MockTransaction;

beforeEach(() => {
  vi.useFakeTimers();
  chain = new MockChain();
  chain.mineEmpty(5);
  transaction = newTransaction();
  chain.pool.add(transaction);
});

afterEach(() => {
  // Whatever the outcome, a finished wait leaves no timer behind.
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

/** Starts to wait for 3 confirmations, and lets the first poll finish. */
async function startWaiting(
  options: Partial<WaitForConfirmationsOptions> = {},
) {
  const states: TransactionState[] = [];
  const client = createClient({ transport: chain.transport() });
  const result = waitForConfirmations(client, {
    hash: transaction.hash,
    confirmations: 3,
    timeout: 60_000,
    pollingInterval: POLLING_INTERVAL,
    onProgress: (state) => states.push(state),
    ...options,
  });
  // A test that expects a rejection looks at it later.
  result.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(0);
  return { result, states };
}

function nextPoll() {
  return vi.advanceTimersByTimeAsync(POLLING_INTERVAL);
}

/** What `result` is now: its value, or "waiting". */
function peek<T>(result: Promise<T>): Promise<T | "waiting"> {
  return Promise.race([result, Promise.resolve("waiting" as const)]);
}

function reference({ number, hash }: MockBlock) {
  return { number, hash };
}

describe("confirmations", () => {
  it("counts the including block as the first one", async () => {
    const { result, states } = await startWaiting();
    const block = reference(chain.mine(transaction));
    await nextPoll();
    chain.mine();
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();

    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 3,
      reorgedFrom: [],
      receipt: { transactionHash: transaction.hash, status: "success" },
    });
    expect(states).toEqual([
      { status: "pending" },
      { status: "included", block, confirmations: 1 },
      { status: "included", block, confirmations: 2 },
      { status: "included", block, confirmations: 3 },
    ]);
  });

  it("needs no further block for one confirmation", async () => {
    const { result } = await startWaiting({ confirmations: 1 });
    chain.mine(transaction);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 1,
    });
  });

  it("returns at the first poll if there are enough already", async () => {
    chain.mine(transaction);
    chain.mineEmpty(9);
    const { result } = await startWaiting();
    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 10,
    });
  });

  it("confirms a reverted transaction and says that it reverted", async () => {
    transaction = newTransaction({ reverted: true });
    chain.mine(transaction);
    chain.mineEmpty(2);
    const { result } = await startWaiting();
    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { status: "reverted" },
    });
  });

  it("reports a transaction that the node learns about later", async () => {
    chain.pool.clear();
    const { result, states } = await startWaiting({ confirmations: 1 });
    chain.pool.add(transaction);
    await nextPoll();
    chain.mine(transaction);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
    expect(states.map(({ status }) => status)).toEqual([
      "missing",
      "pending",
      "included",
    ]);
  });

  it("reads only the head while no block arrives", async () => {
    const block = chain.mine(transaction);
    const { result } = await startWaiting();
    chain.requests.length = 0;
    await nextPoll();
    await nextPoll();
    expect(chain.requests).toEqual([
      "eth_getBlockByNumber(latest)",
      "eth_getBlockByNumber(latest)",
    ]);

    // The last poll also makes sure that the block is still on the chain.
    chain.requests.length = 0;
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
    expect(chain.requests).toEqual([
      "eth_getBlockByNumber(latest)",
      `eth_getTransactionReceipt(${transaction.hash})`,
      `eth_getBlockByNumber(0x${block.number.toString(16)})`,
    ]);
  });
});

describe("reorganisations", () => {
  it("starts again when the transaction moves to another block", async () => {
    const first = chain.mine(transaction);
    chain.mine();
    const { result, states } = await startWaiting();

    chain.removeBlocks(2);
    chain.mine();
    chain.mine();
    const second = chain.mine(transaction);
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mineEmpty(2);
    await nextPoll();

    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 3,
      receipt: { blockHash: second.hash },
      reorgedFrom: [reference(first)],
    });
    expect(states).toEqual([
      { status: "included", block: reference(first), confirmations: 2 },
      { status: "included", block: reference(second), confirmations: 1 },
      { status: "included", block: reference(second), confirmations: 3 },
    ]);
  });

  it("notices another block at the same height", async () => {
    const first = chain.mine(transaction);
    const { result, states } = await startWaiting();
    chain.removeBlocks(1);
    const second = chain.mine(transaction);
    expect(second.number).toBe(first.number);
    await nextPoll();
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { blockHash: second.hash },
      reorgedFrom: [reference(first)],
    });
    expect(states[1]).toEqual({
      status: "included",
      block: reference(second),
      confirmations: 1,
    });
  });

  it("follows the transaction back to the pool and into a new block", async () => {
    const blocks: MockBlock[] = [];
    const { result, states } = await startWaiting();
    for (let i = 0; i < 2; i += 1) {
      blocks.push(chain.mine(transaction));
      chain.mine();
      await nextPoll();
      chain.removeBlocks(2);
      chain.mineEmpty(3);
      await nextPoll();
    }
    chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      reorgedFrom: blocks.map(reference),
    });
    expect(states.map(({ status }) => status)).toEqual([
      "pending",
      "included",
      "pending",
      "included",
      "pending",
      "included",
    ]);
  });

  it("ignores a reorganisation above the transaction's block", async () => {
    const block = chain.mine(transaction);
    chain.mine();
    const { result } = await startWaiting();
    chain.removeBlocks(1);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { blockHash: block.hash },
      reorgedFrom: [],
    });
  });

  // Several nodes can answer behind one URL, and not all are up to date.
  it("does not take a node that is behind for a reorganisation", async () => {
    chain.mine(transaction);
    const { result, states } = await startWaiting();
    chain.mine();
    chain.intercept = (method) =>
      method === "eth_getTransactionReceipt" ? { answer: null } : undefined;
    await nextPoll();
    chain.intercept = undefined;
    await nextPoll();
    chain.mine();
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      reorgedFrom: [],
    });
    expect(states.map(({ status }) => status)).toEqual([
      "included",
      "included",
      "included",
    ]);
  });

  it("does not confirm by a receipt from a block that left the chain", async () => {
    const orphan = chain.mine(transaction);
    chain.removeBlocks(1);
    chain.mineEmpty(8);
    chain.intercept = (method) =>
      method === "eth_getTransactionReceipt"
        ? { answer: formatReceipt(transaction, orphan) }
        : undefined;
    const { result } = await startWaiting();
    await nextPoll();
    expect(await peek(result)).toBe("waiting");

    chain.intercept = undefined;
    const block = chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { blockHash: block.hash },
      reorgedFrom: [reference(orphan)],
    });
  });
});

describe("timeout", () => {
  it("ends the wait at the given time with the last state", async () => {
    const block = reference(chain.mine(transaction));
    const { result } = await startWaiting({ timeout: 5_500 });
    await vi.advanceTimersByTimeAsync(5_499);
    expect(await peek(result)).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({
      status: "timeout",
      lastState: { status: "included", block, confirmations: 1 },
      lastError: undefined,
      reorgedFrom: [],
    });
  });

  it("does not wait for a request that hangs", async () => {
    chain.intercept = () => ({ answer: new Promise(() => undefined) });
    const { result, states } = await startWaiting({ timeout: 5_000 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toMatchObject({
      status: "timeout",
      lastState: undefined,
    });
    expect(states).toEqual([]);
  });

  it("does not come with Infinity", async () => {
    const { result } = await startWaiting({ timeout: Infinity });
    await vi.advanceTimersByTimeAsync(60 * 60 * 1_000);
    expect(await peek(result)).toBe("waiting");
    chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
  });
});

describe("a failing RPC", () => {
  const fail = () => {
    throw new Error("service unavailable");
  };

  it("rejects when the first poll fails", async () => {
    chain.intercept = fail;
    const { result } = await startWaiting();
    await expect(result).rejects.toThrow("service unavailable");
  });

  it("goes on after a failure in between", async () => {
    const { result } = await startWaiting();
    chain.intercept = fail;
    await nextPoll();
    chain.mine(transaction);
    await nextPoll();
    chain.intercept = undefined;
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
  });

  it("is named in the timeout result, unless it recovered", async () => {
    const failing = await startWaiting({ timeout: 3_500 });
    chain.intercept = fail;
    await vi.advanceTimersByTimeAsync(3_500);
    expect(await failing.result).toMatchObject({
      status: "timeout",
      lastState: { status: "pending" },
      lastError: {
        message: expect.stringContaining("service unavailable") as string,
      },
    });

    chain.intercept = undefined;
    const recovered = await startWaiting({ timeout: 3_500 });
    chain.intercept = fail;
    await nextPoll();
    chain.intercept = undefined;
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await recovered.result).toMatchObject({
      status: "timeout",
      lastError: undefined,
    });
  });
});

describe("abort signal", () => {
  it("rejects with the signal's reason during a pause", async () => {
    const controller = new AbortController();
    const { result } = await startWaiting({ signal: controller.signal });
    const reason = new Error("page closed");
    controller.abort(reason);
    await expect(result).rejects.toBe(reason);
  });

  it("rejects during a request that hangs", async () => {
    const controller = new AbortController();
    const { result } = await startWaiting({ signal: controller.signal });
    chain.intercept = () => ({ answer: new Promise(() => undefined) });
    await nextPoll();
    controller.abort();
    await expect(result).rejects.toThrow("aborted");
  });

  it("sends nothing if it is aborted beforehand", async () => {
    const { result } = await startWaiting({ signal: AbortSignal.abort() });
    await expect(result).rejects.toThrow("aborted");
    expect(chain.requests).toEqual([]);
  });
});

describe("options", () => {
  it.each<[string, Partial<WaitForConfirmationsOptions>]>([
    ["hash", { hash: "0x1234" }],
    ["confirmations", { confirmations: 0 }],
    ["confirmations", { confirmations: 1.5 }],
    ["confirmations", { confirmations: NaN }],
    ["timeout", { timeout: 0 }],
    ["timeout", { timeout: NaN }],
    ["timeout", { timeout: 2 ** 31 }],
    ["pollingInterval", { pollingInterval: -1 }],
    ["pollingInterval", { pollingInterval: Infinity }],
  ])("rejects an unusable %s: %o", async (name, options) => {
    const { result } = await startWaiting(options);
    await expect(result).rejects.toThrow(InvalidWaitOptionError);
    await expect(result).rejects.toThrow(name);
    expect(chain.requests).toEqual([]);
  });

  it("polls at the client's interval by default", async () => {
    // For a chain with a block time, viem derives the interval from it.
    const client = createPublicClient({
      chain: { ...mainnet, blockTime: 3_000 },
      transport: chain.transport(),
    });
    expect(client.pollingInterval).toBe(1_500);
    const result = waitForConfirmations(client, {
      hash: transaction.hash,
      confirmations: 1,
      timeout: 60_000,
    });
    await vi.advanceTimersByTimeAsync(0);
    chain.requests.length = 0;
    await vi.advanceTimersByTimeAsync(client.pollingInterval - 1);
    expect(chain.requests).toEqual([]);
    chain.mine(transaction);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatchObject({ status: "confirmed" });
  });

  it("rejects when onProgress throws", async () => {
    const { result } = await startWaiting({
      onProgress: () => {
        throw new Error("cannot draw");
      },
    });
    await expect(result).rejects.toThrow("cannot draw");
  });
});
