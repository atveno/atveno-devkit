import type { Hash, TransactionReceipt } from "viem";

/**
 * A block, named by its hash as well as its number: after a reorganisation
 * another block can have the same number.
 */
export interface BlockReference {
  readonly number: bigint;
  readonly hash: Hash;
}

/** Where a transaction stands while it is being waited for. */
export type TransactionState =
  /** The node does not know the transaction. */
  | { readonly status: "missing" }
  /** The node has the transaction, and no block includes it. */
  | { readonly status: "pending" }
  /** `block` includes the transaction. */
  | {
      readonly status: "included";
      readonly block: BlockReference;
      readonly confirmations: number;
    };

interface ResultBase {
  /**
   * Blocks that included the transaction and then left the chain in a
   * reorganisation, oldest first. Usually empty.
   */
  readonly reorgedFrom: readonly BlockReference[];
}

/** The transaction has the confirmations that were asked for. */
export interface ConfirmedResult extends ResultBase {
  readonly status: "confirmed";
  /**
   * Check `receipt.status`: a transaction that reverted is included in a block
   * and gets confirmations like any other.
   */
  readonly receipt: TransactionReceipt;
  /** At least the number that was asked for. */
  readonly confirmations: number;
}

/**
 * Time ran out. This says nothing about the transaction's fate: it can still be
 * included, or confirmed, later.
 */
export interface TimeoutResult extends ResultBase {
  readonly status: "timeout";
  /** The last known state, or `undefined` if the RPC never answered. */
  readonly lastState: TransactionState | undefined;
  /** Why the last poll failed, if it did. */
  readonly lastError: Error | undefined;
}

/** How a wait ended. */
export type ConfirmationResult = ConfirmedResult | TimeoutResult;
