import { isAddress, isHash } from "viem";
import type { Address, Hash, Hex } from "viem";
import { InvalidWaitOptionError } from "./errors.ts";
import type { TransactionState } from "./results.ts";

/** What tells a transaction's replacement from others, named as in viem. */
export interface SentTransaction {
  readonly from: Address;
  readonly nonce: number;
  readonly to: Address | null;
  readonly value: bigint;
  readonly input: Hex;
}

/** Options for `waitForConfirmations`. */
export interface WaitForConfirmationsOptions {
  /** Hash of the transaction to wait for. */
  readonly hash: Hash;
  /**
   * How many confirmations to wait for. The block that includes the
   * transaction is the first one. There is no default, because Atveno has no
   * official number: choose it for what your application has at stake.
   */
  readonly confirmations: number;
  /**
   * How long to wait, in milliseconds. `Infinity` waits without a limit. There
   * is no default: blocks come at irregular intervals, so the right limit
   * depends on `confirmations` and on your application.
   */
  readonly timeout: number;
  /**
   * The transaction as you sent it, if you have it. The wait asks the node for
   * it, but a node forgets a transaction that was replaced: without this, a
   * wait that starts after that cannot tell what happened.
   */
  readonly transaction?: SentTransaction;
  /**
   * How many new blocks may arrive while the node does not know the
   * transaction, before the wait ends with `"dropped"` or `"not-found"`. It
   * takes a node a moment to learn about a transaction, or to put it back in its
   * pool after a reorganisation. Defaults to 3.
   */
  readonly maxMissingBlocks?: number;
  /**
   * Pause between two polls, in milliseconds. Defaults to the client's
   * `pollingInterval`, which viem derives from the chain's block time.
   */
  readonly pollingInterval?: number;
  /** Stops the wait. The promise then rejects with the signal's reason. */
  readonly signal?: AbortSignal;
  /** Called with each new state of the transaction, the last one included. */
  readonly onProgress?: (state: TransactionState) => void;
}

// A timer with a longer delay fires at once.
const MAX_TIMER_DELAY = 2 ** 31 - 1;

/** Throws {@link InvalidWaitOptionError} for a value that makes no sense. */
export function checkOptions(options: WaitForConfirmationsOptions): void {
  const { hash, confirmations, timeout } = options;
  const { transaction, maxMissingBlocks, pollingInterval } = options;
  if (!isHash(hash)) {
    throw new InvalidWaitOptionError(
      `hash must be a transaction hash, got "${String(hash)}"`,
    );
  }
  requireInteger(confirmations, 1, "confirmations");
  if (timeout !== Infinity) requireDelay(timeout, "timeout");
  if (pollingInterval !== undefined) {
    requireDelay(pollingInterval, "pollingInterval");
  }
  if (maxMissingBlocks !== undefined) {
    requireInteger(maxMissingBlocks, 1, "maxMissingBlocks");
  }
  if (transaction !== undefined) {
    if (!isAddress(transaction.from, { strict: false })) {
      throw new InvalidWaitOptionError(
        `transaction.from must be an address, got "${String(transaction.from)}"`,
      );
    }
    requireInteger(transaction.nonce, 0, "transaction.nonce");
  }
}

function requireInteger(value: number, minimum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new InvalidWaitOptionError(
      `${label} must be a whole number of at least ${String(minimum)}, ` +
        `got ${String(value)}`,
    );
  }
}

function requireDelay(value: number, label: string): void {
  if (!(value > 0 && value <= MAX_TIMER_DELAY)) {
    throw new InvalidWaitOptionError(
      `${label} must be more than 0 and at most ${String(MAX_TIMER_DELAY)} ` +
        `milliseconds, got ${String(value)}`,
    );
  }
}
