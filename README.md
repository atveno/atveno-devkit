# atveno-devkit

Tools for building on Atveno, a proof-of-work EVM chain: chain definitions,
project templates, a bytecode compatibility checker, a confirmation library,
examples and a website.

Atveno differs from Ethereum mainnet in ways that break default tool settings:

- Atveno runs the **London** instruction set. Compile with
  `evmVersion: "london"`; Solidity's default target since 0.8.20 emits `PUSH0`,
  which Atveno rejects.
- There are no `safe` or `finalized` blocks. The chain can reorganise, so
  count confirmations from `latest`. No official confirmation count exists
  yet; [this guide](packages/confirmations/docs/choosing-confirmations.md)
  helps you choose one.

The kit is under development. Packages are private and not published to npm.

## Public test network

| Item | Value |
| --- | --- |
| Chain id | 20261117 (`0x13528fd`) |
| RPC | `https://rpc-testnet.atveno.ai` |
| Faucet | `https://faucet.atveno.ai/` |
| Native coin | ATV, 18 decimals |
| Block explorer | `https://scan.atveno.ai/` (Blockscout) |

## Layout

| Path | Contents | Status |
| --- | --- | --- |
| [`packages/chains`](packages/chains) | viem chain definitions, predeploy addresses, wallet parameters | done |
| `packages/check` | London compatibility checker for compiled bytecode | planned |
| [`packages/confirmations`](packages/confirmations) | waiting for confirmations and reading logs on a chain that reorganises | in progress: no log reader yet |
| `packages/react` | add-to-wallet button and wagmi configuration helper | planned |
| [`templates/foundry`](templates/foundry) | Foundry project template for Atveno | done |
| [`templates/hardhat`](templates/hardhat) | Hardhat project template for Atveno | done |
| `examples/*` | small end-to-end examples | planned |
| `site/` | website for newcomers: first steps, tutorial, online tools, reference | planned |
| [`tools/local-chain`](tools/local-chain) | genesis of the local London chain, with the test network's predeploys | done |
| `tools/smoke` | what `make test-chain` does with a copy of each template, and a mock block explorer | done |
| `test/` | repository policy tests (pins, private packages, lockfile) and local-chain tests | done |

## Development

The host needs Docker, git and GNU make only. Node commands run in
`node:24.21.0-bookworm-slim` with the repository bind-mounted and
`node_modules` and Hardhat's compilers in Docker volumes; Foundry commands run
in the Foundry v1.11.0 image, pinned by digest. forge-std is a git submodule,
which `make deps` (part of `make check`) checks out.

```bash
make check      # every check: what must pass before a commit
make test       # unit tests only
make chain      # local London chain on http://127.0.0.1:18546
make chain-stop # stop it
make test-chain # on fresh local chains: build, test, deploy and verify a copy of each template, and test the confirmation library
make hardhat-check # build and test the Hardhat template, and run its deployment script
make test-live  # opt-in, read-only tests against the public RPC and explorer
make help       # every target
```

After editing a `package.json`, run `make lock` to update the lockfiles, then
`make check`. The Hardhat template has a lockfile of its own, for its copies.
`make npm ARGS="..."` runs any npm command in the container. `make clean`
removes the Docker volumes.

Conventions:

- TypeScript in strict mode, run directly from source. Relative imports name
  the `.ts` file, and only erasable syntax is allowed, so Node 24 can run a
  file without a build step.
- Every dependency is pinned to an exact version and locked in
  `package-lock.json`; `test/repository.test.ts` enforces this.
- Pinned versions: Node 24.21.0, npm 11.19.0, TypeScript 5.9.3, viem 2.58.8,
  Hardhat 3.25.0.
- Tests that read the public RPC only run when asked for
  (`ATVENO_LIVE_TESTS=1`, set by `make test-live`), are named
  `*.live.test.ts`, and never send transactions.

## License

[MIT](LICENSE)
