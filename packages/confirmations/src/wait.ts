import type { Client } from "viem";
import { isMissingBlock } from "./chain-reader.ts";
import { type WaitForConfirmationsOptions, checkOptions } from "./options.ts";
import type { ConfirmationResult, TransactionState } from "./results.ts";
import { TransactionTracker } from "./tracker.ts";

/**
 * Waits until a transaction has a number of confirmations, on a chain that can
 * reorganise and has no `safe` or `finalized` blocks.
 *
 * Whatever happens on the chain is a result, and `status` says which. The
 * promise rejects only if an option is unusable (`InvalidWaitOptionError`), if
 * `signal` aborts the wait, if `onProgress` throws, or if the RPC fails at the
 * very first poll. A poll that fails later is skipped: the next one asks again,
 * until `timeout`. So is a poll, the first one included, that asks for a block
 * which has just left the chain.
 */
export async function waitForConfirmations(
  client: Client,
  options: WaitForConfirmationsOptions,
): Promise<ConfirmationResult> {
  checkOptions(options);
  const { timeout, signal, onProgress } = options;
  const pollingInterval = options.pollingInterval ?? client.pollingInterval;
  signal?.throwIfAborted();

  const tracker = new TransactionTracker(client, options);
  const interruption = interruptAfter(timeout, signal);
  let answered = false;
  let lastError: Error | undefined;
  let reported: TransactionState | undefined;
  try {
    for (;;) {
      const poll = await Promise.race([interruption.promise, attempt(tracker)]);
      if (poll === INTERRUPTED) break;
      if (
        poll.error !== undefined &&
        !answered &&
        !isMissingBlock(poll.error)
      ) {
        throw poll.error;
      }
      answered = true;
      lastError = poll.error;

      if (tracker.state !== undefined && tracker.state !== reported) {
        reported = tracker.state;
        onProgress?.(reported);
      }
      if (poll.result !== undefined) return poll.result;

      const next = await pause(pollingInterval, interruption.promise);
      if (next === INTERRUPTED) break;
    }
  } finally {
    interruption.release();
  }

  signal?.throwIfAborted();
  return {
    status: "timeout",
    lastState: tracker.state,
    lastError,
    reorgedFrom: tracker.reorgedFrom,
  };
}

async function attempt(
  tracker: TransactionTracker,
): Promise<{ result?: ConfirmationResult; error?: Error }> {
  try {
    return { result: await tracker.poll() };
  } catch (error) {
    if (error instanceof Error) return { error };
    throw error;
  }
}

const INTERRUPTED = Symbol("interrupted");
type Interrupted = typeof INTERRUPTED;

/**
 * A promise that resolves after `timeout` milliseconds or when `signal`
 * aborts. `release` frees the timer and the listener.
 */
function interruptAfter(
  timeout: number,
  signal: AbortSignal | undefined,
): { promise: Promise<Interrupted>; release: () => void } {
  const stopListening = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<Interrupted>((resolve) => {
    const interrupt = () => {
      resolve(INTERRUPTED);
    };
    if (timeout !== Infinity) timer = setTimeout(interrupt, timeout);
    signal?.addEventListener("abort", interrupt, {
      signal: stopListening.signal,
    });
  });
  return {
    promise,
    release: () => {
      clearTimeout(timer);
      stopListening.abort();
    },
  };
}

/** Waits for `delay` milliseconds, or less if `interruption` resolves. */
async function pause(
  delay: number,
  interruption: Promise<Interrupted>,
): Promise<Interrupted | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, delay, undefined);
  });
  try {
    return await Promise.race([interruption, elapsed]);
  } finally {
    clearTimeout(timer);
  }
}
