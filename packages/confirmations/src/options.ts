import { isHash } from "viem";
import type { Hash } from "viem";
import { InvalidWaitOptionError } from "./errors.ts";
import type { TransactionState } from "./results.ts";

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
  const { hash, confirmations, timeout, pollingInterval } = options;
  if (!isHash(hash)) {
    throw new InvalidWaitOptionError(
      `hash must be a transaction hash, got "${String(hash)}"`,
    );
  }
  requireCount(confirmations, "confirmations");
  if (timeout !== Infinity) requireDelay(timeout, "timeout");
  if (pollingInterval !== undefined) {
    requireDelay(pollingInterval, "pollingInterval");
  }
}

function requireCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new InvalidWaitOptionError(
      `${label} must be a whole number of at least 1, got ${String(value)}`,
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
