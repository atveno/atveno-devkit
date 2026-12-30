// Reads that answer "not there" with undefined or false. viem throws an error
// for each of them, which would look like a failure of the RPC.

import {
  BlockNotFoundError,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  isAddressEqual,
} from "viem";
import type {
  Address,
  Client,
  Hash,
  Transaction,
  TransactionReceipt,
} from "viem";
import { getBlock, getTransaction, getTransactionReceipt } from "viem/actions";
import type { BlockReference } from "./results.ts";

export async function findReceipt(
  client: Client,
  hash: Hash,
): Promise<TransactionReceipt | undefined> {
  try {
    return await getTransactionReceipt(client, { hash });
  } catch (error) {
    if (error instanceof TransactionReceiptNotFoundError) return undefined;
    throw error;
  }
}

/** Finds a transaction in a block or in the node's pool. */
export async function findTransaction(
  client: Client,
  hash: Hash,
): Promise<Transaction | undefined> {
  try {
    return await getTransaction(client, { hash });
  } catch (error) {
    if (error instanceof TransactionNotFoundError) return undefined;
    throw error;
  }
}

/** Whether the chain has this very block at the block's height. */
export async function isOnChain(
  client: Client,
  block: BlockReference,
): Promise<boolean> {
  try {
    const current = await getBlock(client, { blockNumber: block.number });
    return current.hash === block.hash;
  } catch (error) {
    if (error instanceof BlockNotFoundError) return false;
    throw error;
  }
}

/**
 * Finds the transaction that used `nonce`, in the `depth` blocks that end at
 * `head`. It goes from parent to parent, not by number, so that a
 * reorganisation in the meantime cannot make it skip a block.
 */
export async function findByNonce(
  client: Client,
  { from, nonce }: { from: Address; nonce: number },
  head: Hash,
  depth: number,
): Promise<Transaction | undefined> {
  let hash = head;
  for (let i = 0; i < depth; i += 1) {
    const block = await getBlock(client, {
      blockHash: hash,
      includeTransactions: true,
    });
    const found = block.transactions.find(
      (one) => one.nonce === nonce && isAddressEqual(one.from, from),
    );
    if (found !== undefined || block.number === 0n) return found;
    hash = block.parentHash;
  }
  return undefined;
}
