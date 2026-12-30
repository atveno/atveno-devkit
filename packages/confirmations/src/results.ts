import type {
  Hash,
  ReplacementReason,
  Transaction,
  TransactionReceipt,
} from "viem";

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
    }
  /**
   * `block` includes `replacement`, another transaction with the same sender
   * and nonce. As long as it does, no block can include the transaction.
   */
  | {
      readonly status: "replaced";
      readonly replacement: Hash;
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

/** The transaction that took the place of the one that was waited for. */
export interface Replacement {
  /**
   * - `"repriced"`: it does the same (recipient, value and data), usually for a
   *   higher fee. This is what a wallet's "speed up" sends.
   * - `"cancelled"`: it sends nothing to the sender itself. This is what a
   *   wallet's "cancel" sends.
   * - `"replaced"`: it does something else.
   */
  readonly reason: ReplacementReason;
  readonly transaction: Transaction;
  readonly receipt: TransactionReceipt;
  readonly confirmations: number;
}

/**
 * Another transaction with the same sender and nonce has the confirmations that
 * were asked for, so this one will not be included.
 */
export interface ReplacedResult extends ResultBase {
  readonly status: "replaced";
  /**
   * `undefined` if the nonce was used in a block older than the ones that were
   * searched. It has more than enough confirmations then.
   */
  readonly replacement: Replacement | undefined;
}

/**
 * The node had the transaction and does not have it any more, no block includes
 * it, and its nonce is unused. This is not final: whoever has the signed
 * transaction can send it again, and it can still be included.
 */
export interface DroppedResult extends ResultBase {
  readonly status: "dropped";
}

/**
 * The node never had the transaction during the wait. The hash can be wrong or
 * from another network. If `transaction` was not given, it can also have been
 * replaced before the wait began.
 */
export interface NotFoundResult extends ResultBase {
  readonly status: "not-found";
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
export type ConfirmationResult =
  | ConfirmedResult
  | ReplacedResult
  | DroppedResult
  | NotFoundResult
  | TimeoutResult;
