# @atveno/confirmations

Waits until a transaction has as many confirmations as you ask for, and tells
you what happened if it does not get them. Private to this repository for now;
it is not published to npm.

Atveno has no `safe` or `finalized` blocks, and its chain can reorganise: a
block that included your transaction can be replaced by another one that does
not. One receipt is therefore not the end of the story. The deeper a block is,
the less likely it is to leave the chain, so an application waits for a number
of blocks that fits what it has at stake.

## Usage

```ts
import { createPublicClient, http } from "viem";
import { atvenoTestnet } from "@atveno/chains";
import { waitForConfirmations } from "@atveno/confirmations";

const client = createPublicClient({ chain: atvenoTestnet, transport: http() });

const result = await waitForConfirmations(client, {
  hash,
  confirmations: 12, // an example, not a recommendation
  timeout: 10 * 60_000,
  onProgress: (state) => console.log(state),
});

switch (result.status) {
  case "confirmed":
    // A transaction that reverted gets confirmations too.
    console.log(result.receipt.status, result.confirmations);
    break;
  case "replaced":
    console.log(
      result.replacement?.reason,
      result.replacement?.transaction.hash,
    );
    break;
  case "dropped":
  case "not-found":
  case "timeout":
    console.log(result.status);
    break;
}
```

`confirmations` and `timeout` have no default. There is no official number of
confirmations for Atveno yet, so make yours configurable.
[Choosing the number of confirmations](docs/choosing-confirmations.md) explains
what the number buys, how long it takes and how to arrive at one. For example,
12 confirmations take about two minutes, and rarely more than five.

| Option | Meaning |
| --- | --- |
| `hash` | the transaction to wait for |
| `confirmations` | how many to wait for; the block that includes the transaction is the first |
| `timeout` | how long to wait, in milliseconds; `Infinity` for no limit |
| `transaction` | the transaction as you sent it (`from`, `nonce`, `to`, `value`, `input`); see [Replaced transactions](#replaced-transactions) |
| `maxMissingBlocks` | how many new blocks may arrive while the node does not know the transaction; 3 by default |
| `pollingInterval` | pause between two polls, in milliseconds; the client's by default |
| `signal` | an `AbortSignal` that stops the wait |
| `onProgress` | called with each new state: `missing`, `pending`, `included` or `replaced`, the last two with the block and its confirmations |

## Results

| `status` | What happened | What to do |
| --- | --- | --- |
| `confirmed` | The transaction has the confirmations. | Check `receipt.status`: it is `"reverted"` if the transaction failed. |
| `replaced` | Another transaction with the same sender and nonce has the confirmations. This one will not be included. | Look at `replacement`. |
| `dropped` | The node had the transaction and no longer does, and its nonce is unused. | Send the same signed transaction again. It can still be included until its nonce is used. |
| `not-found` | The node never had the transaction during the wait. | Check the hash and the network. |
| `timeout` | Time ran out. `lastState` is the last known state, and `lastError` says why the last poll failed, if it did. | Wait again, or tell the user that the transaction is still open. |

Every result has `reorgedFrom`: the blocks that included the transaction and
then left the chain. It is usually empty.

The promise rejects only if an option is unusable (`InvalidWaitOptionError`), if
`signal` aborts the wait, if `onProgress` throws, or if the RPC fails at the
first poll. A poll that fails later is skipped, and the next one asks again.

### Replaced transactions

A wallet's "speed up" and "cancel" send a second transaction with the same
nonce, and only one of the two can be included. `replacement.reason` is

- `"repriced"` if the second one does the same. For your user the action went
  through under another hash; check `replacement.receipt.status`;
- `"cancelled"` if it sends nothing, to the sender itself;
- `"replaced"` if it does something else.

To recognise a replacement, the wait must know the sender and the nonce. It asks
the node for them, but a node forgets a transaction once it is replaced. If you
start to wait later, for example after a page was reloaded, pass the
`transaction` you sent; without it the result is `not-found`.

`replacement` is `undefined` if the nonce was used long ago. The search covers
the last 32 blocks, or as many as `confirmations` if that is more.

## How it counts

- Every poll starts from the `latest` block. The tags `safe` and `finalized` are
  never used.
- A block is identified by its hash. If the transaction moves to another block,
  even one with the same number, the count starts from that block.
- Before it returns `confirmed` or a `replacement`, it checks that the block and
  the head it counted from are both on the chain.
- Several nodes can answer behind one URL. An answer from one that is behind
  does not count as a reorganisation.
- A poll that asks for a block which has just left the chain is skipped, even
  if it is the first one.

No number of confirmations rules out a deeper reorganisation later. The result
describes the chain at the moment of the last poll.

## Requests

While a transaction is included and no new block arrives, a poll is one request.
Otherwise it is two to four, and a few more when a replacement is searched for
and before a result. The methods are `eth_getBlockByNumber`,
`eth_getBlockByHash`, `eth_getTransactionReceipt`, `eth_getTransactionByHash`
and `eth_getTransactionCount`, all of which the public RPC has.

## Tests

From the repository root:

- `make test` runs the unit tests. They use a chain in memory
  (`test/mock-chain.ts`) that can reorganise, and need no network.
- `make test-chain-confirmations` runs the tests named `*.chain.test.ts`
  against a real node, a [local chain](../../tools/local-chain) of their own
  that they reorganise.
