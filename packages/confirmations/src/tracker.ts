import type { Client, Hash, TransactionReceipt } from "viem";
import { getBlock } from "viem/actions";
import { findReceipt, findTransaction, isOnChain } from "./chain-reader.ts";
import type {
  BlockReference,
  ConfirmedResult,
  TransactionState,
} from "./results.ts";

export interface TrackerOptions {
  readonly hash: Hash;
  readonly confirmations: number;
}

/**
 * Follows one transaction. Each {@link poll} compares what the chain says now
 * with what it said before; the waiting itself is the caller's.
 */
export class TransactionTracker {
  readonly #client: Client;
  readonly #options: TrackerOptions;
  #state: TransactionState | undefined;
  #reorgedFrom: readonly BlockReference[] = [];
  /** The block that included the transaction when last seen. */
  #block: BlockReference | undefined;
  /** The head for which the state of an included transaction is up to date. */
  #upToDateAt: Hash | undefined;

  constructor(client: Client, options: TrackerOptions) {
    this.#client = client;
    this.#options = options;
  }

  /** The state after the last poll. A new object only when it changed. */
  get state(): TransactionState | undefined {
    return this.#state;
  }

  get reorgedFrom(): readonly BlockReference[] {
    return this.#reorgedFrom;
  }

  /** Looks at the chain once. Returns a result when the wait is over. */
  async poll(): Promise<ConfirmedResult | undefined> {
    const head = await getBlock(this.#client, { blockTag: "latest" });
    // Only a new head can change anything for an included transaction.
    if (head.hash === this.#upToDateAt) return undefined;

    const receipt = await findReceipt(this.#client, this.#options.hash);
    if (this.#block !== undefined && this.#block.hash !== receipt?.blockHash) {
      // If the block is still there, the answer came from a node that is
      // behind others at the same URL. The next poll asks again.
      if (await isOnChain(this.#client, this.#block)) return undefined;
      this.#reorgedFrom = [...this.#reorgedFrom, this.#block];
      this.#block = undefined;
    }
    this.#upToDateAt = undefined;
    if (receipt !== undefined) return this.#follow(receipt, head);

    const transaction = await findTransaction(this.#client, this.#options.hash);
    this.#setState({
      status: transaction === undefined ? "missing" : "pending",
    });
    return undefined;
  }

  async #follow(
    receipt: TransactionReceipt,
    head: BlockReference,
  ): Promise<ConfirmedResult | undefined> {
    const block = { number: receipt.blockNumber, hash: receipt.blockHash };
    const confirmations = countConfirmations(block, head);
    this.#block = block;
    if (confirmations >= this.#options.confirmations) {
      // The receipt can come from a node that has not seen a reorganisation
      // yet, so ask for the block itself before calling it confirmed.
      if (!(await isOnChain(this.#client, block))) return undefined;
      this.#setState({ status: "included", block, confirmations });
      const reorgedFrom = this.#reorgedFrom;
      return { status: "confirmed", receipt, confirmations, reorgedFrom };
    }
    this.#setState({ status: "included", block, confirmations });
    this.#upToDateAt = head.hash;
    return undefined;
  }

  #setState(state: TransactionState): void {
    if (!isSameState(this.#state, state)) this.#state = state;
  }
}

/** Confirmations of `block` on the chain that ends at `head`; its own is 1. */
function countConfirmations(
  block: BlockReference,
  head: BlockReference,
): number {
  // The head was read first, so the block can already be a newer one.
  return block.number >= head.number
    ? 1
    : Number(head.number - block.number) + 1;
}

function isSameState(
  a: TransactionState | undefined,
  b: TransactionState,
): boolean {
  if (a?.status !== "included" || b.status !== "included") {
    return a?.status === b.status;
  }
  return a.block.hash === b.block.hash && a.confirmations === b.confirmations;
}
