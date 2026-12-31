// A chain in memory that answers the JSON-RPC methods the package needs, and
// can reorganise. It refuses every other method, and the block tags that
// Atveno does not have.

import {
  type Address,
  type CustomTransport,
  type Hash,
  type Hex,
  custom,
  isAddressEqual,
  numberToHex,
} from "viem";

export interface MockTransaction {
  readonly hash: Hash;
  readonly from: Address;
  readonly to: Address | null;
  readonly nonce: number;
  readonly value: bigint;
  readonly input: Hex;
  readonly reverted: boolean;
}

export interface MockBlock {
  readonly number: bigint;
  readonly hash: Hash;
  readonly parentHash: Hash;
  readonly transactions: readonly MockTransaction[];
}

export const alice: Address = "0x00000000000000000000000000000000000a11ce";
export const bob: Address = "0x0000000000000000000000000000000000000b0b";

let lastHash = 0;
function newHash(): Hash {
  lastHash += 1;
  return numberToHex(lastHash, { size: 32 });
}

export function newTransaction(
  fields: Partial<MockTransaction> = {},
): MockTransaction {
  return {
    hash: newHash(),
    from: alice,
    to: bob,
    nonce: 0,
    value: 1n,
    input: "0x",
    reverted: false,
    ...fields,
  };
}

export class MockChain {
  /** The chain, from block 0. */
  readonly #blocks: MockBlock[] = [];
  /** Every block ever mined: a node knows the ones that left the chain too. */
  readonly #known = new Map<Hash, MockBlock>();
  /** What the node's pool holds. */
  readonly pool = new Set<MockTransaction>();
  /** Every request so far, as `method(first parameter)`. */
  readonly requests: string[] = [];
  /**
   * Called before a request is answered: throw to make it fail, return an
   * answer to replace the usual one, or `undefined` to leave it alone.
   */
  intercept: ((method: string) => { answer: unknown } | undefined) | undefined;

  constructor() {
    this.mine();
  }

  get head(): MockBlock {
    const head = this.#blocks.at(-1);
    if (head === undefined) throw new Error("the chain has no block");
    return head;
  }

  /** Adds a block, and takes transactions it makes impossible from the pool. */
  mine(...transactions: MockTransaction[]): MockBlock {
    const parent = this.#blocks.at(-1);
    const block: MockBlock = {
      number: BigInt(this.#blocks.length),
      hash: newHash(),
      parentHash: parent?.hash ?? numberToHex(0, { size: 32 }),
      transactions,
    };
    this.#blocks.push(block);
    this.#known.set(block.hash, block);
    for (const { from, nonce } of transactions) {
      for (const pooled of this.pool) {
        if (pooled.from === from && pooled.nonce === nonce) {
          this.pool.delete(pooled);
        }
      }
    }
    return block;
  }

  mineEmpty(count: number): void {
    for (let i = 0; i < count; i += 1) this.mine();
  }

  /**
   * Removes the last `depth` blocks. Their transactions go back to the pool,
   * as in a real node. Mine the blocks of the new branch afterwards, or bring
   * the removed ones back with `restoreBlocks`.
   */
  removeBlocks(depth: number): readonly MockBlock[] {
    const removed = this.#blocks.splice(this.#blocks.length - depth);
    for (const block of removed) {
      for (const transaction of block.transactions) this.pool.add(transaction);
    }
    return removed;
  }

  restoreBlocks(blocks: readonly MockBlock[]): void {
    this.#blocks.push(...blocks);
  }

  transport(): CustomTransport {
    return custom(
      {
        // Async, so that what intercept() throws becomes a rejection.
        // eslint-disable-next-line @typescript-eslint/require-await
        request: async (call: { method: string; params?: unknown[] }) => {
          const { method, params = [] } = call;
          this.requests.push(`${method}(${String(params[0])})`);
          const replaced = this.intercept?.(method);
          return replaced ? replaced.answer : this.#answer(method, params);
        },
      },
      { retryCount: 0 },
    );
  }

  #answer(method: string, params: readonly unknown[]): unknown {
    const [first] = params;
    switch (method) {
      case "eth_getBlockByNumber":
        return formatBlock(this.#blockAt(first), params[1]);
      case "eth_getBlockByHash":
        return formatBlock(this.#known.get(first as Hash), params[1]);
      case "eth_getTransactionCount":
        return numberToHex(this.#nextNonce(first as Address, params[1]));
      case "eth_getTransactionReceipt":
        return this.#receipt(first);
      case "eth_getTransactionByHash":
        return this.#transaction(first);
      default:
        throw new Error(`the method ${method} is not available`);
    }
  }

  #blockAt(tagOrNumber: unknown): MockBlock | undefined {
    if (tagOrNumber === "latest") return this.head;
    if (typeof tagOrNumber === "string" && tagOrNumber.startsWith("0x")) {
      return this.#blocks[Number(tagOrNumber)];
    }
    throw new Error(`Unknown block: ${String(tagOrNumber)}`);
  }

  /** The next nonce of `address` in the state after a block. */
  #nextNonce(address: Address, at: unknown): number {
    let block = this.#known.get((at as { blockHash: Hash }).blockHash);
    if (block === undefined) throw blockNotFound();
    let nonce = 0;
    for (; block; block = this.#known.get(block.parentHash)) {
      for (const transaction of block.transactions) {
        if (isAddressEqual(transaction.from, address)) {
          nonce = Math.max(nonce, transaction.nonce + 1);
        }
      }
    }
    return nonce;
  }

  #includingBlock(hash: unknown): MockBlock | undefined {
    return this.#blocks.find((block) =>
      block.transactions.some((transaction) => transaction.hash === hash),
    );
  }

  #receipt(hash: unknown): object | null {
    const block = this.#includingBlock(hash);
    const transaction = block?.transactions.find((one) => one.hash === hash);
    return block && transaction ? formatReceipt(transaction, block) : null;
  }

  #transaction(hash: unknown): object | null {
    const block = this.#includingBlock(hash);
    const transaction = [...this.pool, ...(block?.transactions ?? [])].find(
      (one) => one.hash === hash,
    );
    return transaction ? formatTransaction(transaction, block) : null;
  }
}

/** What Atveno's RPC answers for the state at a block that it does not have. */
export function blockNotFound(): Error {
  return Object.assign(new Error("block not found"), { code: -32001 });
}

function formatBlock(
  block: MockBlock | undefined,
  includeTransactions: unknown,
): object | null {
  if (block === undefined) return null;
  return {
    number: numberToHex(block.number),
    hash: block.hash,
    parentHash: block.parentHash,
    transactions: block.transactions.map((transaction) =>
      includeTransactions === true
        ? formatTransaction(transaction, block)
        : transaction.hash,
    ),
  };
}

function formatTransaction(
  transaction: MockTransaction,
  block: MockBlock | undefined,
): object {
  return {
    type: "0x2",
    hash: transaction.hash,
    from: transaction.from,
    to: transaction.to,
    nonce: numberToHex(transaction.nonce),
    value: numberToHex(transaction.value),
    input: transaction.input,
    blockNumber: block ? numberToHex(block.number) : null,
    blockHash: block?.hash ?? null,
  };
}

/** The receipt that a node gives for `transaction` in `block`. */
export function formatReceipt(
  transaction: MockTransaction,
  block: MockBlock,
): object {
  return {
    type: "0x2",
    transactionHash: transaction.hash,
    from: transaction.from,
    to: transaction.to,
    status: transaction.reverted ? "0x0" : "0x1",
    blockNumber: numberToHex(block.number),
    blockHash: block.hash,
    logs: [],
  };
}
