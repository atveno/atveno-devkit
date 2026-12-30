import { beforeEach, describe, expect, it, vi } from "vitest";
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
  newTransaction,
} from "./mock-chain.ts";

let chain: MockChain;
let transaction: MockTransaction;

useFakeTimers();

beforeEach(() => {
  chain = new MockChain();
  chain.mineEmpty(5);
  transaction = newTransaction();
  chain.pool.add(transaction);
});

function startWaiting(options: Partial<WaitForConfirmationsOptions> = {}) {
  return startWaitingFor(transaction.hash, chain, options);
}

describe("a transaction that the node drops", () => {
  it("is reported after three blocks without it", async () => {
    const { result, states } = await startWaiting();
    chain.pool.clear();
    await nextPoll();
    chain.mineEmpty(2);
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();
    expect(await result).toEqual({ status: "dropped", reorgedFrom: [] });
    expect(states).toEqual([{ status: "pending" }, { status: "missing" }]);
  });

  it("is reported after as many blocks as asked for", async () => {
    const { result } = await startWaiting({ maxMissingBlocks: 1 });
    chain.pool.clear();
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();
    expect(await result).toMatchObject({ status: "dropped" });
  });

  it("gets a new count when it comes back", async () => {
    const { result, states } = await startWaiting();
    for (let i = 0; i < 3; i += 1) {
      chain.pool.clear();
      await nextPoll();
      chain.mineEmpty(2);
      await nextPoll();
      chain.pool.add(transaction);
      await nextPoll();
    }
    expect(await peek(result)).toBe("waiting");
    chain.mine(transaction);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
    expect(states.map(({ status }) => status)).toEqual([
      "pending",
      "missing",
      "pending",
      "missing",
      "pending",
      "missing",
      "pending",
      "included",
    ]);
  });

  it("is not reported while no block arrives", async () => {
    const { result } = await startWaiting({ timeout: 30_000 });
    chain.pool.clear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await result).toMatchObject({
      status: "timeout",
      lastState: { status: "missing" },
    });
  });

  it("can be lost in a reorganisation", async () => {
    const block = chain.mine(transaction);
    const { result, states } = await startWaiting();
    chain.removeBlocks(1);
    chain.pool.clear();
    chain.mine();
    await nextPoll();
    chain.mineEmpty(3);
    await nextPoll();
    expect(await result).toEqual({
      status: "dropped",
      reorgedFrom: [reference(block)],
    });
    expect(states.map(({ status }) => status)).toEqual(["included", "missing"]);
  });

  it("is replaced, not dropped, if its nonce is used", async () => {
    const { result } = await startWaiting();
    chain.pool.clear();
    await nextPoll();
    chain.mine();
    const other = newTransaction({ value: 2n });
    chain.mine(other);
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({
      status: "replaced",
      replacement: { transaction: { hash: other.hash } },
    });
  });
});

describe("a transaction whose replacement leaves the chain", () => {
  it("gets a new count of blocks without it", async () => {
    const { result } = await startWaiting();
    chain.pool.clear();
    await nextPoll();
    const other = newTransaction({ value: 2n });
    chain.mineEmpty(1);
    chain.mine(other);
    await nextPoll();
    chain.removeBlocks(1);
    chain.mineEmpty(4);
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mineEmpty(3);
    await nextPoll();
    expect(await result).toMatchObject({ status: "dropped" });
  });
});

describe("a transaction that the node never had", () => {
  it.each([
    ["with only its hash", false],
    ["with its content", true],
  ])("is not found, %s", async (_, withContent) => {
    chain.pool.clear();
    const { result } = await startWaiting(withContent ? { transaction } : {});
    chain.mineEmpty(2);
    await nextPoll();
    expect(await peek(result)).toBe("waiting");
    chain.mine();
    await nextPoll();
    expect(await result).toEqual({ status: "not-found", reorgedFrom: [] });
  });

  it("is still confirmed if it arrives in time", async () => {
    chain.pool.clear();
    const { result, states } = await startWaiting();
    chain.mineEmpty(2);
    chain.mine(transaction);
    await nextPoll();
    chain.mineEmpty(2);
    await nextPoll();
    expect(await result).toMatchObject({ status: "confirmed" });
    expect(states.map(({ status }) => status)).toEqual([
      "missing",
      "included",
      "included",
    ]);
  });
});
