# Atveno Hardhat template

A Hardhat 3 project for Atveno, a proof-of-work EVM chain. The compiler and the
simulated networks are set to London, the instruction set Atveno runs. Tested
with Hardhat 3.25.0 and Node 24.21.0.

| Path | Contents |
| --- | --- |
| `hardhat.config.ts` | compiler settings, networks and the block explorer |
| `contracts/Counter.sol` | sample contract |
| `test/Counter.ts` | its tests |
| `test/LondonEvm.ts` | fails if the compiler or a simulated network is raised above London |
| `scripts/deploy.ts` | deployment script |
| `.env.example` | variables the deployment script reads |

## Start

Copy this directory, then:

```bash
npm ci
npm run build
npm test
```

`npm ci` installs exactly what `package-lock.json` names, the versions this
template was tested with.

`npm run typecheck` also runs the TypeScript compiler. It builds first, because
Hardhat generates the contracts' types.

## Deploy to a local chain

Without `--network`, the script deploys to a simulated chain that is gone when
it ends:

```bash
npx hardhat run scripts/deploy.ts
```

For a chain that stays, start one in another terminal:

```bash
npx hardhat node
```

Copy `.env.example` to `.env` and set `DEPLOYER_PRIVATE_KEY` to one of the keys
it prints. Then:

```bash
npx hardhat run scripts/deploy.ts --network local
```

## Deploy to the test network

| Item | Value |
| --- | --- |
| Chain id | 20261117 |
| RPC | `https://rpc-testnet.atveno.ai` (`atvenoTestnet` in `hardhat.config.ts`) |
| Faucet | <https://faucet.atveno.ai/> |
| Explorer | <https://scan.atveno.ai/> |
| Coin | ATV, 18 decimals |

Put the key of an account that holds test coins in `.env`, then:

```bash
npx hardhat run scripts/deploy.ts --network atvenoTestnet
```

The target block interval is about 10.6 seconds, but proof-of-work blocks
arrive irregularly. The script prints the transaction's hash before it waits. If
it stops before it has seen the receipt, look the hash up in the explorer
instead of deploying a second time.

## Verify a contract

Verification publishes your source code on the test network's explorer,
<https://scan.atveno.ai/>, a Blockscout. Give the address and the constructor's
arguments; for the sample, that is the `INITIAL_NUMBER` you deployed with:

```bash
npx hardhat verify --network atvenoTestnet <address> 0
```

- Do not change the compiler settings between deployment and verification.
  If you verify on the explorer's web page, choose compiler 0.8.24, EVM version
  `london` and 200 optimizer runs.
- `hardhat.config.ts` disables Etherscan and Sourcify. Both are public services
  that `hardhat verify` otherwise tries as well.
- Keep the slash at the end of the explorer's `apiUrl`. Without it the explorer
  redirects the request, which loses its content on the way.
- `hardhat verify` refuses chain ids 31337 and 1337, so it does not work with a
  local chain that uses one of them.

## How Atveno differs from Ethereum

### Compiler and EVM

- **Keep `evmVersion: "london"` in both build profiles.** Solidity targets
  Shanghai or later by default since 0.8.20 and then emits `PUSH0`, which does
  not exist on Atveno. Deploying such code fails and uses up the transaction's
  gas. The missing instructions are `PUSH0`, `TLOAD`, `TSTORE`, `MCOPY`,
  `BLOBHASH` and `BLOBBASEFEE`. If you leave out the `production` profile,
  Hardhat derives it from `default` but drops the compiler settings.
- **Keep `hardfork: "london"`** on `default` and `node`, and set it on every
  simulated network you add. Hardhat's own default is later and accepts code
  that Atveno rejects.
- **OpenZeppelin Contracts: use v5.4.0.** From 5.5.0 on, `Strings` needs
  `mcopy` and does not compile for London. `ReentrancyGuardTransient` needs
  transient storage; use `ReentrancyGuard`.

  ```bash
  npm install --save-dev --save-exact @openzeppelin/contracts@5.4.0
  ```

- **Bytecode that you did not compile** (from an npm package, for example) must
  have been built for London or earlier.
- **`block.prevrandao` is not random.** It is the same instruction as
  `block.difficulty` and returns the proof-of-work difficulty.
- **Precompiles are `0x01` to `0x09`.** A call to a later address, such as
  `0x0a`, succeeds and returns nothing.
- **`SELFDESTRUCT` still deletes a contract**, as it did on Ethereum before
  Cancun. Solidity has deprecated `selfdestruct`; avoid it in new contracts.
- Contract code is limited to 24,576 bytes, as on Ethereum.

### Transactions

- Types 0, 1 and 2 are accepted; blob (3) and EIP-7702 (4) transactions are
  rejected. The deployment script sends type 2.
- A type 0 transaction needs an EIP-155 chain id. Deployment methods that
  replay a transaction signed without one ("keyless" deployment) do not work.

### Blocks and confirmations

- **There are no `safe` and `finalized` blocks.** viem's `blockTag: "safe"` and
  `blockTag: "finalized"` return an error.
- **The chain can reorganise.** One receipt does not make a deployment final:
  count the blocks after it, from `latest`. There is no official number of
  confirmations yet, so keep yours configurable.

### RPC

The public RPC has no `debug_*`, `trace_*`, `txpool_*` or `admin_*` methods, so
tools that trace do not work with it. The node holds no keys, so
`eth_sendTransaction` and `eth_sign*` are not available either; Hardhat signs
with the key in `accounts`.

### Predeployed contracts

The test network has these contracts from block 0, with the same code as on
Ethereum. Hardhat's simulated networks do not have them.

| Contract | Address |
| --- | --- |
| CREATE2 deployer | `0x4e59b44847b379578588920cA78FbF26c0B4956C` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| Safe Singleton Factory | `0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7` |
| CreateX | `0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed` |

CreateX mixes the chain id into salts that ask for cross-chain redeploy
protection, so those addresses differ from Ethereum's.
