// What a real node answers while its blocks and its pool change. Runs against
// the local chain that `make test-chain-confirmations` starts.

import { numberToHex } from "viem";
import { describe, expect, it } from "vitest";
import { peek } from "./harness.ts";
import {
  client,
  latest,
  mine,
  rpcUrl,
  send,
  sign,
  signCancellation,
  startWaitingFor,
  useLocalChain,
} from "./local-chain.ts";

// Deployed in the local chain's genesis. It rejects a call it does not know.
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";

describe.runIf(rpcUrl !== undefined)("waiting on a local chain", () => {
  useLocalChain();

  it("confirms a transaction at the depth that was asked for", async () => {
    const transaction = await sign();
    await send(transaction);
    const { result, reaches } = await startWaitingFor(transaction.hash);
    await reaches({ status: "pending" });

    await mine();
    const block = await latest();
    await reaches({ status: "included", block, confirmations: 1 });
    await mine();
    await reaches({ status: "included", block, confirmations: 2 });
    expect(await peek(result)).toBe("waiting");
    await mine();

    expect(await result).toEqual({
      status: "confirmed",
      confirmations: 3,
      receipt: await client.getTransactionReceipt(transaction),
      reorgedFrom: [],
    });
  });

  it("confirms a transaction that reverted", async () => {
    const transaction = await sign({
      to: MULTICALL3,
      value: 0n,
      input: "0xffffffff",
    });
    await send(transaction);
    await mine(3);
    const { result } = await startWaitingFor(transaction.hash);

    expect(await result).toMatchObject({
      status: "confirmed",
      receipt: { status: "reverted" },
    });
  });

  it("finds the transaction that replaced one in the pool", async () => {
    const transaction = await sign();
    const faster = await sign({ tip: 2_000_000_000n });
    await send(transaction);
    const { result, reaches } = await startWaitingFor(transaction.hash);
    await reaches({ status: "pending" });

    await send(faster);
    await mine();
    const block = await latest();
    await reaches({
      status: "replaced",
      replacement: faster.hash,
      block,
      confirmations: 1,
    });
    await mine(2);

    expect(await result).toEqual({
      status: "replaced",
      replacement: {
        reason: "repriced",
        transaction: await client.getTransaction(faster),
        receipt: await client.getTransactionReceipt(faster),
        confirmations: 3,
      },
      reorgedFrom: [],
    });
  });

  it("finds a replacement that is older than the wait", async () => {
    const transaction = await sign();
    const cancellation = await signCancellation();
    await send(cancellation);
    await mine(5);
    const { result } = await startWaitingFor(transaction.hash, {
      transaction: transaction.content,
    });

    expect(await result).toMatchObject({
      status: "replaced",
      replacement: {
        reason: "cancelled",
        transaction: { hash: cancellation.hash },
        confirmations: 5,
      },
    });
  });

  it("reports a transaction that the node drops from its pool", async () => {
    const transaction = await sign();
    await send(transaction);
    const { result, reaches } = await startWaitingFor(transaction.hash);
    await reaches({ status: "pending" });

    await client.dropTransaction(transaction);
    await reaches({ status: "missing" });
    await mine(2);
    expect(await peek(result)).toBe("waiting");
    await mine();

    expect(await result).toEqual({ status: "dropped", reorgedFrom: [] });
  });

  it("reports a hash that the node does not know", async () => {
    const { result } = await startWaitingFor(numberToHex(1, { size: 32 }));
    await mine(3);

    expect(await result).toEqual({ status: "not-found", reorgedFrom: [] });
  });
});
