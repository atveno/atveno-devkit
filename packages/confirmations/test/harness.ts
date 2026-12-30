import { type Hash, createClient } from "viem";
import { afterEach, beforeEach, expect, vi } from "vitest";
import {
  type TransactionState,
  type WaitForConfirmationsOptions,
  waitForConfirmations,
} from "../src/index.ts";
import type { MockBlock, MockChain } from "./mock-chain.ts";

const POLLING_INTERVAL = 1_000;

/** Makes time stand still in a test file, except when a test moves it. */
export function useFakeTimers(): void {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    // Whatever the outcome, a finished wait leaves no timer behind.
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
}

/** Starts to wait for 3 confirmations, and lets the first poll finish. */
export async function startWaitingFor(
  hash: Hash,
  chain: MockChain,
  options: Partial<WaitForConfirmationsOptions> = {},
) {
  const states: TransactionState[] = [];
  const client = createClient({ transport: chain.transport() });
  const result = waitForConfirmations(client, {
    hash,
    confirmations: 3,
    timeout: 60_000,
    pollingInterval: POLLING_INTERVAL,
    onProgress: (state) => states.push(state),
    ...options,
  });
  // A test that expects a rejection looks at it later.
  result.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(0);
  return { result, states };
}

export function nextPoll() {
  return vi.advanceTimersByTimeAsync(POLLING_INTERVAL);
}

/** What `result` is now: its value, or "waiting". */
export function peek<T>(result: Promise<T>): Promise<T | "waiting"> {
  return Promise.race([result, Promise.resolve("waiting" as const)]);
}

export function reference({ number, hash }: MockBlock) {
  return { number, hash };
}
