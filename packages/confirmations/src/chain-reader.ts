// Reads that answer "not there" with undefined or false. viem throws an error
// for each of them, which would look like a failure of the RPC.

import {
  BlockNotFoundError,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
} from "viem";
import type { Client, Hash, Transaction, TransactionReceipt } from "viem";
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
