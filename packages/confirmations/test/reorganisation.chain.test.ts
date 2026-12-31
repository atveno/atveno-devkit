// Waits for a transaction while the chain replaces its last blocks. Runs
// against the local chain that `make test-chain-confirmations` starts.

import { type EIP1193Parameters, createClient, custom } from "viem";
import { describe, expect, it } from "vitest";
import { peek } from "./harness.ts";
import {
  client,
  latest,
  mine,
  reorganise,
  rpcUrl,
  send,
  sign,
  signCancellation,
  startWaitingFor,
  useLocalChain,
} from "./local-chain.ts";

describe.runIf(rpcUrl !== undefined)("a reorganisation", () => {
  useLocalChain();

  /** Starts a wait, and gives the transaction 2 of 3 confirmations. */
  async function startWithTwoConfirmations() {
    const transaction = await sign();
    await mine();
    await send(transaction);
    const wait = await startWaitingFor(transaction.hash);
    await mine();
    const block = await latest();
    await mine();
    await wait.reaches({ status: "included", block, confirmations: 2 });
    return { ...wait, transaction, block };
  }

  it("makes the count start again in the transaction's new block", async () => {
    const { result, reaches, transaction, block } =
      await startWithTwoConfirmations();

    // The new branch has it in its second block, which is the head.
    await reorganise(2, [transaction, 1]);
    const newBlock = await latest();
    await reaches({ status: "included", block: newBlock, confirmations: 1 });
    await mine();
    await reaches({ status: "included", block: newBlock, confirmations: 2 });
    expect(await peek(result)).toBe("waiting");
    await mine();

    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 3,
      receipt: { blockHash: newBlock.hash, blockNumber: newBlock.number },
      reorgedFrom: [block],
    });
  });

  it("is noticed when the new block has the same number", async () => {
    const { result, reaches, transaction, block } =
      await startWithTwoConfirmations();

    await reorganise(2, [transaction, 0]);
    const { hash } = await client.getBlock({ blockNumber: block.number });
    expect(hash).not.toBe(block.hash);
    const newBlock = { number: block.number, hash };
    await reaches({ status: "included", block: newBlock, confirmations: 2 });
    await mine();

    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { blockHash: hash },
      reorgedFrom: [block],
    });
  });

  it("puts the transaction back to pending until it is included again", async () => {
    const { result, reaches, transaction, block } =
      await startWithTwoConfirmations();

    await reorganise(2);
    await reaches({ status: "missing" });
    await send(transaction);
    await reaches({ status: "pending" });
    await mine();
    const newBlock = await latest();
    await reaches({ status: "included", block: newBlock, confirmations: 1 });
    await mine(2);

    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { blockHash: newBlock.hash },
      reorgedFrom: [block],
    });
  });

  it("can leave the transaction out for good", async () => {
    const { result, reaches, block } = await startWithTwoConfirmations();

    await reorganise(2);
    await reaches({ status: "missing" });
    await mine(3);

    expect(await result).toEqual({ status: "dropped", reorgedFrom: [block] });
  });

  it("can include another transaction with the same nonce", async () => {
    const { result, reaches, block } = await startWithTwoConfirmations();

    const cancellation = await signCancellation();
    await reorganise(2, [cancellation, 0]);
    await reaches({
      status: "replaced",
      replacement: cancellation.hash,
      confirmations: 2,
    });
    expect(await peek(result)).toBe("waiting");
    await mine();

    expect(await result).toMatchObject({
      status: "replaced",
      replacement: {
        reason: "cancelled",
        transaction: { hash: cancellation.hash },
        confirmations: 3,
      },
      reorgedFrom: [block],
    });
  });

  it("can take the replacement out and bring the transaction back", async () => {
    const { result, reaches, transaction, block } =
      await startWithTwoConfirmations();
    const cancellation = await signCancellation();
    await reorganise(2, [cancellation, 0]);
    await reaches({ status: "replaced", confirmations: 2 });

    await reorganise(2, [transaction, 0]);
    await reaches({ status: "included", confirmations: 2 });
    await mine();

    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { transactionHash: transaction.hash },
      reorgedFrom: [block],
    });
  });

  it("can make the chain shorter", async () => {
    const { result, reaches, transaction, block } =
      await startWithTwoConfirmations();
    const { number: oldHead } = await latest();

    await client.request({ method: "anvil_rollback", params: [3] });
    await send(transaction);
    await mine();
    const newBlock = await latest();
    expect(newBlock.number).toBeLessThan(oldHead);
    await reaches({ status: "included", block: newBlock, confirmations: 1 });
    await mine(2);

    expect(await result).toMatchObject({
      status: "confirmed",
      confirmations: 3,
      receipt: { blockHash: newBlock.hash },
      reorgedFrom: [block],
    });
  });

  it("can come between two requests of the first poll", async () => {
    const transaction = await sign();
    await send(transaction);
    await mine();
    const asked: string[] = [];
    const interrupted = createClient({
      transport: custom(
        {
          request: async (call: EIP1193Parameters) => {
            asked.push(call.method);
            // The head was read, and is gone when its state is asked for.
            if (asked.length === 2) await reorganise(1);
            return client.request(call as never);
          },
        },
        { retryCount: 0 },
      ),
    });
    const { result, reaches } = await startWaitingFor(
      transaction.hash,
      { transaction: transaction.content },
      interrupted,
    );
    expect(asked.slice(0, 5)).toEqual([
      "eth_getBlockByNumber",
      "eth_getTransactionReceipt",
      "eth_getTransactionByHash",
      "eth_getTransactionCount",
      // The second poll.
      "eth_getBlockByNumber",
    ]);
    await reaches({ status: "missing" });
    await send(transaction);
    await mine(3);

    expect(await result).toMatchObject({ status: "confirmed" });
  });

  it("is not seen by a wait that is over, but by a new one", async () => {
    const { result, transaction } = await startWithTwoConfirmations();
    await mine();
    expect(await result).toMatchObject({ status: "confirmed" });

    await reorganise(3);
    const again = await startWaitingFor(transaction.hash, {
      transaction: transaction.content,
    });
    await again.reaches({ status: "missing" });
    await mine(3);

    expect(await again.result).toMatchObject({ status: "not-found" });
  });
});
