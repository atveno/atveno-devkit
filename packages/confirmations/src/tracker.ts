import { isAddressEqual } from "viem";
import type {
  Address,
  Client,
  Hash,
  ReplacementReason,
  Transaction,
  TransactionReceipt,
} from "viem";
import { getBlock, getTransactionCount } from "viem/actions";
import {
  findByNonce,
  findReceipt,
  findTransaction,
  isOnChain,
} from "./chain-reader.ts";
import type { SentTransaction } from "./options.ts";
import type {
  BlockReference,
  ConfirmationResult,
  TimeoutResult,
  TransactionState,
} from "./results.ts";

/** A result that the chain gives. Running out of time is up to the caller. */
type ChainResult = Exclude<ConfirmationResult, TimeoutResult>;

export interface TrackerOptions {
  readonly hash: Hash;
  readonly confirmations: number;
  readonly transaction?: SentTransaction;
  readonly maxMissingBlocks?: number;
}

/**
 * How many blocks to search at least for the transaction that used the nonce.
 * Usually it is in one of the last few; only a wait that starts long after the
 * replacement has to look further back.
 */
const MIN_SEARCHED_BLOCKS = 32;

const DEFAULT_MAX_MISSING_BLOCKS = 3;

/**
 * Follows one transaction. Each {@link poll} compares what the chain says now
 * with what it said before; the waiting itself is the caller's.
 */
export class TransactionTracker {
  readonly #client: Client;
  readonly #hash: Hash;
  readonly #confirmations: number;
  readonly #maxMissingBlocks: number;
  #state: TransactionState | undefined;
  #reorgedFrom: readonly BlockReference[] = [];
  /** The transaction's content, once the caller or the node has given it. */
  #content: SentTransaction | undefined;
  /** The block that included the transaction when last seen. */
  #block: BlockReference | undefined;
  /** The transaction that used the nonce instead, when last seen. */
  #replacement: Transaction | undefined;
  /** Whether the node has known the transaction at any time. */
  #wasKnown = false;
  /** The head's number when the node was first found not to know it. */
  #missingSince: bigint | undefined;
  /** The head for which the state cannot change until there is another one. */
  #upToDateAt: Hash | undefined;

  constructor(client: Client, options: TrackerOptions) {
    this.#client = client;
    this.#hash = options.hash;
    this.#confirmations = options.confirmations;
    this.#content = options.transaction;
    this.#maxMissingBlocks =
      options.maxMissingBlocks ?? DEFAULT_MAX_MISSING_BLOCKS;
  }

  /** The state after the last poll. A new object only when it changed. */
  get state(): TransactionState | undefined {
    return this.#state;
  }

  get reorgedFrom(): readonly BlockReference[] {
    return this.#reorgedFrom;
  }

  /** Looks at the chain once. Returns a result when the wait is over. */
  async poll(): Promise<ChainResult | undefined> {
    const head = await getBlock(this.#client, { blockTag: "latest" });
    if (head.hash === this.#upToDateAt) return undefined;

    const receipt = await findReceipt(this.#client, this.#hash);
    if (this.#block !== undefined && this.#block.hash !== receipt?.blockHash) {
      // If the block is still there, the answer came from a node that is
      // behind others at the same URL. The next poll asks again.
      if (await isOnChain(this.#client, this.#block)) return undefined;
      this.#reorgedFrom = [...this.#reorgedFrom, this.#block];
      this.#block = undefined;
    }
    this.#upToDateAt = undefined;

    // An included transaction is read once as well: if a reorganisation takes
    // it out of its block, only its nonce can show what became of it.
    let transaction: Transaction | undefined;
    if (receipt === undefined || this.#content === undefined) {
      transaction = await findTransaction(this.#client, this.#hash);
      this.#content = transaction ?? this.#content;
    }
    if (receipt !== undefined || transaction !== undefined) {
      this.#wasKnown = true;
      this.#missingSince = undefined;
    }
    if (receipt !== undefined) return this.#follow(receipt, head);

    if (this.#content !== undefined) {
      const nextNonce = await getTransactionCount(this.#client, {
        address: this.#content.from,
        blockHash: head.hash,
      });
      if (nextNonce > this.#content.nonce) {
        this.#missingSince = undefined;
        return this.#followReplacement(this.#content, head);
      }
    }
    if (transaction === undefined) return this.#countMissing(head);
    this.#setState({ status: "pending" });
    return undefined;
  }

  #countMissing(head: BlockReference): ChainResult | undefined {
    this.#setState({ status: "missing" });
    this.#missingSince ??= head.number;
    if (head.number - this.#missingSince < this.#maxMissingBlocks) {
      return undefined;
    }
    return {
      status: this.#wasKnown ? "dropped" : "not-found",
      reorgedFrom: this.#reorgedFrom,
    };
  }

  async #follow(
    receipt: TransactionReceipt,
    head: BlockReference,
  ): Promise<ChainResult | undefined> {
    this.#block = blockOf(receipt);
    const depth = await this.#depthOf(this.#block, head);
    if (depth === undefined) return undefined;
    this.#setState({ status: "included", ...depth });
    if (depth.confirmations < this.#confirmations) return undefined;
    return {
      status: "confirmed",
      receipt,
      confirmations: depth.confirmations,
      reorgedFrom: this.#reorgedFrom,
    };
  }

  /** Follows whatever used the nonce of `content` on the chain at `head`. */
  async #followReplacement(
    content: SentTransaction,
    head: BlockReference,
  ): Promise<ChainResult | undefined> {
    const transaction =
      this.#replacement ??
      (await findByNonce(
        this.#client,
        content,
        head.hash,
        Math.max(this.#confirmations, MIN_SEARCHED_BLOCKS),
      ));
    if (transaction === undefined) {
      // Used before the searched blocks, which are at least as many as the
      // confirmations asked for.
      return {
        status: "replaced",
        replacement: undefined,
        reorgedFrom: this.#reorgedFrom,
      };
    }
    // The transaction itself is in a block, and its receipt is not there yet.
    if (transaction.hash === this.#hash) return undefined;

    const receipt = await findReceipt(this.#client, transaction.hash);
    // Without a receipt it has left the chain: the next poll searches again.
    this.#replacement = receipt && transaction;
    if (receipt === undefined) return undefined;
    const depth = await this.#depthOf(blockOf(receipt), head);
    if (depth === undefined) return undefined;
    this.#setState({
      status: "replaced",
      replacement: transaction.hash,
      ...depth,
    });
    if (depth.confirmations < this.#confirmations) return undefined;
    return {
      status: "replaced",
      replacement: {
        reason: replacementReason(content, transaction),
        transaction,
        receipt,
        confirmations: depth.confirmations,
      },
      reorgedFrom: this.#reorgedFrom,
    };
  }

  /**
   * Counts the confirmations of `block`. If they are enough, it also makes sure
   * that `block` and `head` are on the chain now, and returns `undefined` if
   * not: a receipt can come from a node that has not seen a reorganisation yet,
   * and one can happen between two requests.
   */
  async #depthOf(
    block: BlockReference,
    head: BlockReference,
  ): Promise<{ block: BlockReference; confirmations: number } | undefined> {
    // The head was read first, so the block can already be a newer one.
    const confirmations =
      block.number >= head.number ? 1 : Number(head.number - block.number) + 1;
    if (confirmations >= this.#confirmations) {
      if (!(await isOnChain(this.#client, block))) return undefined;
      if (!(await isOnChain(this.#client, head))) return undefined;
    } else {
      this.#upToDateAt = head.hash;
    }
    return { block, confirmations };
  }

  #setState(state: TransactionState): void {
    if (!isSameState(this.#state, state)) this.#state = state;
  }
}

function blockOf(receipt: TransactionReceipt): BlockReference {
  return { number: receipt.blockNumber, hash: receipt.blockHash };
}

function isSameState(
  a: TransactionState | undefined,
  b: TransactionState,
): boolean {
  if (a?.status !== b.status) return false;
  if (!("block" in a) || !("block" in b)) return true;
  // A block has only one transaction with a given sender and nonce.
  return a.block.hash === b.block.hash && a.confirmations === b.confirmations;
}

function replacementReason(
  original: SentTransaction,
  replacement: Transaction,
): ReplacementReason {
  const { from, to, value, input } = replacement;
  if (
    isSameRecipient(to, original.to) &&
    value === original.value &&
    input.toLowerCase() === original.input.toLowerCase()
  ) {
    return "repriced";
  }
  if (isSameRecipient(to, from) && value === 0n) return "cancelled";
  return "replaced";
}

/** Compares recipients; `null` is the creation of a contract. */
function isSameRecipient(a: Address | null, b: Address | null): boolean {
  return a === null || b === null ? a === b : isAddressEqual(a, b);
}
