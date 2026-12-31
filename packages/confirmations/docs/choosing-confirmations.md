# Choosing the number of confirmations

**There is no official number of confirmations for Atveno.** The project will
announce its recommendation on
[Network Information](https://docs.atveno.ai/en/intro/network). Until then the
choice is yours. This page explains what the number does and how to arrive at
one. The numbers in it are examples, not recommendations.

## What a confirmation is

The block that includes your transaction is the first confirmation, and every
block on top of it is one more. With `confirmations: 12` the wait ends when
there are 11 blocks on top. If a number that you are given counts only the
blocks on top, add one.

A confirmed transaction is not final. Atveno follows the branch with the most
accumulated work, and a branch that overtakes it replaces its last blocks. More
confirmations make that less likely, but no number makes it impossible. There
are no `safe` or `finalized` blocks to ask for instead. See
[Confirmations & Reorgs](https://docs.atveno.ai/en/learn/finality) in the
official documentation.

## What can take a transaction out of the chain

- **An ordinary reorganisation.** Two miners find a block at about the same
  time, and the network keeps one of them. This happens on every proof-of-work
  chain without anybody meaning harm. It usually concerns the last block or
  two, and the transaction is normally included again soon after.
- **An attack.** Somebody pays you, mines a branch without the payment in
  secret, and publishes it once you have delivered. That takes a large share of
  the network's hash rate for as long as you wait.
- **A reset of the public test network.** The project says that one is possible.
  No number of confirmations helps against it.

## What waiting costs: time

Blocks come about 10.6 seconds apart on average, if the network meets its
target, but irregularly. This is how long it takes from sending a transaction to
its confirmations, in minutes and seconds, if the next block includes it:

| Confirmations | On average | 1 in 10 takes longer than | 1 in 1000 takes longer than |
| ---: | ---: | ---: | ---: |
| 1 | 0:11 | 0:24 | 1:13 |
| 3 | 0:32 | 0:56 | 1:59 |
| 6 | 1:04 | 1:38 | 2:54 |
| 12 | 2:07 | 2:56 | 4:31 |
| 24 | 4:14 | 5:23 | 7:25 |
| 48 | 8:29 | 10:05 | 12:46 |
| 96 | 16:58 | 19:13 | 22:49 |

The last column is a lower limit for `timeout`. Leave room above it: a full
block, a low fee or a drop in the hash rate makes the wait longer. A `timeout`
result does not mean that the transaction failed; wait again.

## What waiting buys: a smaller risk

This is how often an attacker with a given share of the network's hash rate
manages to take back a transaction that has the confirmations:

| Confirmations | 10% share | 20% share | 30% share | 40% share |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 20% | 40% | 60% | 80% |
| 3 | 1.7% | 12% | 33% | 63% |
| 6 | 0.06% | 2.3% | 16% | 49% |
| 12 | < 0.01% | 0.12% | 4.3% | 33% |
| 24 | < 0.01% | < 0.01% | 0.40% | 16% |
| 48 | < 0.01% | < 0.01% | < 0.01% | 4.8% |
| 96 | < 0.01% | < 0.01% | < 0.01% | 0.52% |

With half of the hash rate or more, an attacker who keeps going always
succeeds, whatever the number.

The figures come from a general model of proof-of-work chains
([Rosenfeld, 2014](https://arxiv.org/abs/1402.2009)), not from measurements of
Atveno. The model assumes that the attacker never gives up, that the shares
stay the same and that every block has the same difficulty. It leaves out what
the attack costs. Read the table for how the risk changes from row to row and
from column to column, not for an exact risk.

It also shows why a number cannot be copied from another chain. What counts is
the share that one party could get, and that differs from chain to chain. It is
easier to get on a network with a low hash rate.

## How to choose

1. **Start with what you lose** if the transaction disappears after you have
   acted on it. If you can undo your action, or only show a status, a few
   confirmations are enough. If you hand out something that you cannot take
   back, such as a withdrawal on another chain, plan for an attack.
2. **Assume a share** that an attacker could have. The `miner` field of recent
   blocks shows how the hash rate is spread. One address can stand for a pool
   of many miners, and one miner can use many addresses, so this is a hint and
   not proof.
3. **Pick a row** whose risk you can bear and whose time your users accept. If
   there is none, limit the amount instead of the risk: ask for more
   confirmations for larger amounts, and hold back the largest for a person to
   look at.
4. **Make it configuration**, not a constant. Change it when the hash rate
   changes, when you see deeper reorganisations, and when an official number is
   published.
5. **Record every `reorgedFrom` that is not empty.** It shows how often blocks
   leave the chain in practice, which no table can tell you.

For tests on the public test network a small number will do. Its coins have no
value, so choose what lets you test your application.

## In code

```ts
import { type Hash, type PublicClient, parseEther } from "viem";
import {
  type SentTransaction,
  waitForConfirmations,
} from "@atveno/confirmations";

// Examples, not recommendations. Read yours from your configuration.
const steps = [
  { upTo: parseEther("10"), confirmations: 6, timeout: 10 * 60_000 },
  { upTo: parseEther("1000"), confirmations: 24, timeout: 20 * 60_000 },
];

async function isSettled(
  client: PublicClient,
  hash: Hash,
  transaction: SentTransaction,
  // Not `transaction.value`, which is 0 when a token is transferred.
  atStake: bigint,
): Promise<boolean> {
  const step = steps.find(({ upTo }) => atStake <= upTo);
  if (step === undefined) return false; // for a person to look at

  const { confirmations, timeout } = step;
  const result = await waitForConfirmations(client, {
    hash,
    transaction,
    confirmations,
    timeout,
  });
  if (result.reorgedFrom.length > 0) console.warn(hash, result.reorgedFrom);
  return result.status === "confirmed" && result.receipt.status === "success";
}
```

A result describes the chain at the moment when the wait ended. If you act on it
later, call the function again right before: if nothing has changed, it returns
at the first poll.
