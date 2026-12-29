# Local chain

`make chain` starts anvil with the London rules and the contracts that the
public test network has in its genesis, on `http://127.0.0.1:18546`.
`make chain-stop` stops it. State is kept in memory only.

`genesis.json` holds the four predeploys (CREATE2 deployer, Multicall3, Safe
Singleton Factory, CreateX) with the nonce and runtime code of the test
network's genesis. `test/local-chain.test.ts` compares their code hashes with
the table in `packages/chains`. Anvil adds its funded development accounts.

Differences from the real chain:

- The chain id is 31337, not the test network's 20261117, so that a
  transaction signed for the local chain cannot be replayed there. CreateX
  salts with cross-chain redeploy protection therefore give other addresses.
- Anvil mines a block per transaction; there is no proof of work and no
  reorganisation unless a test asks for one.
- Anvil answers the `safe` and `finalized` block tags and has `anvil_*`,
  `debug_*` and signing methods. Atveno's public RPC does not.
