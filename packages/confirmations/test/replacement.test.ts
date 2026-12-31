import { getAddress } from "viem";
import { beforeEach, describe, expect, it } from "vitest";
import type { WaitForConfirmationsOptions } from "../src/index.ts";
import {
  nextPoll,
  peek,
  reference,
  startWaitingFor,
  useFakeTimers,
} from "./harness.ts";
import {
  MockChain,
  type MockTransaction,
  alice,
  bob,
  newTransaction,
} from "./mock-chain.ts";

let chain: MockChain;
let transaction: MockTransaction;
/** The same transaction again, as a wallet sends it with a higher fee. */
let faster: MockTransaction;

useFakeTimers();

beforeEach(() => {
  chain = new MockChain();
  chain.mine(newTransaction({ nonce: 0 }), newTransaction({ from: bob }));
  chain.mineEmpty(5);
  const content = { nonce: 1, value: 7n, input: "0xc0ffee" } as const;
  transaction = newTransaction(content);
  faster = newTransaction(content);
  chain.pool.add(transaction);
});

function startWaiting(options: Partial<WaitForConfirmationsOptions> = {}) {
  return startWaitingFor(transaction.hash, chain, options);
}

describe("a replaced transaction", () => {
  it("is reported when its replacement has the confirmations", async () => {
    const { result, states } = await startWaiting();
    const block = reference(chain.mine(faster));
    await nextPoll();
    chain.mine();
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();

    expect(await result).toMatchObject({
      status: "replaced",
      replacement: {
        reason: "repriced",
        transaction: { hash: faster.hash, nonce: 1 },
        receipt: { transactionHash: faster.hash, blockHash: block.hash },
        confirmations: 3,
      },
      reorgedFrom: [],
    });
    const replaced = { status: "replaced", replacement: faster.hash, block };
    expect(states).toEqual([
      { status: "pending" },
      { ...replaced, confirmations: 1 },
      { ...replaced, confirmations: 2 },
      { ...replaced, confirmations: 3 },
    ]);
  });

  it.each<[string, Partial<MockTransaction>]>([
    ["repriced", { value: 7n, input: "0xC0FFEE" }],
    ["cancelled", { to: alice, value: 0n }],
    ["replaced", { value: 8n, input: "0xc0ffee" }],
    ["replaced", { value: 7n, input: "0xdecaf0" }],
    ["replaced", { to: alice, value: 7n, input: "0xc0ffee" }],
    ["replaced", { to: null, value: 0n }],
  ])("is %s by %o", async (reason, fields) => {
    const { result } = await startWaiting({ confirmations: 1 });
    chain.mine(newTransaction({ nonce: 1, ...fields }));
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: { reason },
    });
  });

  it("can be the creation of a contract", async () => {
    transaction = newTransaction({ nonce: 1, to: null });
    chain.pool.clear();
    chain.pool.add(transaction);
    const { result } = await startWaiting({ confirmations: 1 });
    chain.mine(newTransaction({ nonce: 1, to: null }));
    await nextPoll();
    expect(await result).toMatchObject({ replacement: { reason: "repriced" } });
  });

  it("is noticed when several blocks came between two polls", async () => {
    const { result } = await startWaiting();
    chain.mine(newTransaction({ from: bob, nonce: 1 }), faster);
    chain.mine(newTransaction({ nonce: 2 }));
    chain.mine(newTransaction({ from: bob, nonce: 2 }));
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: { transaction: { hash: faster.hash }, confirmations: 3 },
    });
  });

  it("is read once and then followed by its receipt", async () => {
    const { result } = await startWaiting();
    chain.mine(faster);
    await nextPoll();
    chain.requests.length = 0;
    await nextPoll();
    expect(chain.requests).toEqual(["eth_getBlockByNumber(latest)"]);

    chain.requests.length = 0;
    chain.mine();
    await nextPoll();
    expect(chain.requests).not.toContainEqual(
      expect.stringContaining("eth_getBlockByHash"),
    );
    chain.mine();
    await nextPoll();
    expect(await result).toMatchObject({ status: "replaced" });
  });

  it("is told from one that other transactions overtake", async () => {
    const { result, states } = await startWaiting();
    chain.mine(newTransaction({ from: bob, nonce: 1 }));
    chain.mine(newTransaction({ from: bob, nonce: 2 }));
    await nextPoll();
    expect(states).toEqual([{ status: "pending" }]);
    chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
  });
});

describe("a replacement in a reorganisation", () => {
  it("gives way when the original is included after all", async () => {
    const { result, states } = await startWaiting();
    chain.mine(faster);
    chain.mine();
    await nextPoll();
    chain.removeBlocks(2);
    chain.pool.add(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { transactionHash: transaction.hash },
    });
    expect(states.map(({ status }) => status)).toEqual([
      "pending",
      "replaced",
      "pending",
      "included",
    ]);
  });

  it("starts again when it moves to another block", async () => {
    const { result, states } = await startWaiting();
    chain.mine(faster);
    chain.mine();
    await nextPoll();
    chain.removeBlocks(2);
    chain.mineEmpty(2);
    const block = reference(chain.mine(faster));
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    expect(states.at(-1)).toMatchObject({ block, confirmations: 1 });
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: { receipt: { blockHash: block.hash }, confirmations: 3 },
    });
  });

  it("can itself be replaced", async () => {
    const { result } = await startWaiting();
    chain.mine(faster);
    chain.mine();
    await nextPoll();
    chain.removeBlocks(2);
    const cancel = newTransaction({ nonce: 1, to: alice, value: 0n });
    chain.mine(cancel);
    chain.mineEmpty(2);
    // The first poll finds out that the block is gone, the next one searches.
    await nextPoll();
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: {
        reason: "cancelled",
        transaction: { hash: cancel.hash },
      },
    });
  });

  it("can take the place of a transaction that was included", async () => {
    const block = chain.mine(transaction);
    const { result, states } = await startWaiting();
    chain.removeBlocks(1);
    chain.mine(faster);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: { transaction: { hash: faster.hash } },
      reorgedFrom: [reference(block)],
    });
    expect(states.map(({ status }) => status)).toEqual([
      "included",
      "replaced",
    ]);
  });
});

describe("a transaction that the node has forgotten", () => {
  it("is recognised as replaced by its content", async () => {
    chain.mine(faster);
    chain.mineEmpty(19);
    const { result } = await startWaiting({
      transaction: { ...transaction, from: getAddress(transaction.from) },
    });
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: {
        reason: "repriced",
        transaction: { hash: faster.hash },
        confirmations: 20,
      },
    });
  });

  it("is replaced by an unknown one if that is long ago", async () => {
    chain.mine(faster);
    chain.mineEmpty(32);
    const { result } = await startWaiting({ transaction });
    expect(await result).toEqual({
      status: "replaced",
      replacement: undefined,
      reorgedFrom: [],
    });
  });

  it("is searched for as far back as the confirmations reach", async () => {
    chain.mine(faster);
    chain.mineEmpty(48);
    const { result } = await startWaiting({ transaction, confirmations: 50 });
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();
    expect(await result).toMatchObject({
      replacement: { transaction: { hash: faster.hash }, confirmations: 50 },
    });
  });

  it("is searched for again if a block is gone during the search", async () => {
    chain.mine(faster);
    chain.mineEmpty(2);
    chain.intercept = (method) => {
      if (method !== "eth_getBlockByHash") return undefined;
      chain.intercept = undefined;
      return { answer: null };
    };
    const { result } = await startWaiting({ transaction });
    expect(await peek(result)).toBe("waiting");
    await nextPoll();
    expect(await result).toMatchObject({
      replacement: { transaction: { hash: faster.hash }, confirmations: 3 },
    });
  });

  it("is not taken for its own replacement", async () => {
    chain.mine(transaction);
    chain.mineEmpty(5);
    // The receipt is there only when it is asked for a second time.
    chain.intercept = (method) => {
      if (method !== "eth_getTransactionReceipt") return undefined;
      chain.intercept = undefined;
      return { answer: null };
    };
    const { result } = await startWaiting({ transaction });
    expect(await peek(result)).toBe("waiting");
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
  });
});
