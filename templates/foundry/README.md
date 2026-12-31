# Atveno Foundry template

A Foundry project for Atveno, a proof-of-work EVM chain. The compiler and the
test EVM are set to London, the instruction set Atveno runs. Tested with
Foundry v1.11.0.

| Path | Contents |
| --- | --- |
| `src/Counter.sol` | sample contract |
| `test/Counter.t.sol` | its tests |
| `test/LondonEvm.t.sol` | fails if the project's EVM version is raised above London |
| `script/Deploy.s.sol` | deployment script |
| `.env.example` | variables the script and the verification command read |

## Start

Copy this directory, then install the pinned dependency if `lib/forge-std` is
missing or empty:

```bash
git init
forge install foundry-rs/forge-std@v1.18.0
```

Build and test:

```bash
forge build
forge test
```

## Deploy to a local chain

Start a local chain in another terminal:

```bash
anvil --hardfork london
```

Copy `.env.example` to `.env` and set `DEPLOYER_PRIVATE_KEY` to one of the
keys anvil prints. Then:

```bash
forge script script/Deploy.s.sol --rpc-url local --broadcast
```

A plain anvil has the CREATE2 deployer but not the test network's other
predeployed contracts (see below).

## Deploy to the test network

| Item | Value |
| --- | --- |
| Chain id | 20261117 |
| RPC | `https://rpc-testnet.atveno.ai` (`atveno_testnet` in `foundry.toml`) |
| Faucet | <https://faucet.atveno.ai/> |
| Explorer | <https://scan.atveno.ai/> |
| Coin | ATV, 18 decimals |

Put the key of an account that holds test coins in `.env`. Without
`--broadcast` the script is only simulated, which is a good first step:

```bash
forge script script/Deploy.s.sol --rpc-url atveno_testnet
```

```bash
forge script script/Deploy.s.sol --rpc-url atveno_testnet --broadcast
```

The target block interval is about 10.6 seconds, but proof-of-work blocks
arrive irregularly. If forge stops before it has seen the receipt, repeat the
command with `--resume` instead of deploying a second time.

## Verify a contract

Verification publishes your source code on the test network's explorer,
<https://scan.atveno.ai/>, a Blockscout. forge reads the URL of the explorer's
API from `VERIFIER_URL` in `.env`; `.env.example` has it.

```bash
forge verify-contract <address> src/Counter.sol:Counter \
  --chain 20261117 \
  --verifier blockscout \
  --constructor-args $(cast abi-encode "constructor(uint256)" 0) \
  --watch
```

- The result is at `https://scan.atveno.ai/address/<address>`. The link that
  forge prints does not work, because it is built from the API's URL.
- **Set both `VERIFIER_URL` and `--verifier`.** With neither, forge sends your
  source code to Sourcify, a public service. With the URL alone, it speaks
  Sourcify's protocol to the explorer and fails.
- **Keep the `?` at the end of `VERIFIER_URL`.** The API is at `/api/`, and
  forge drops a final slash. The explorer then redirects the request, which
  loses its content on the way, and the answer is `Params 'module' and 'action'
  are required parameters`.
- The constructor argument is the `INITIAL_NUMBER` you deployed with.
- Do not change the compiler settings between deployment and verification.
  forge sends the ones in `foundry.toml`. If you verify on the explorer's web
  page, choose compiler 0.8.24, EVM version `london` and 200 optimizer runs.

## How Atveno differs from Ethereum

### Compiler and EVM

- **Keep `evm_version = "london"`.** Solidity targets Shanghai or later by
  default since 0.8.20 and then emits `PUSH0`, which does not exist on Atveno.
  Deploying such code fails and uses up the transaction's gas. The missing
  instructions are `PUSH0`, `TLOAD`, `TSTORE`, `MCOPY`, `BLOBHASH` and
  `BLOBBASEFEE`.
- **OpenZeppelin Contracts: use v5.4.0.** From 5.5.0 on, `Strings` needs
  `mcopy` and does not compile for London. `ReentrancyGuardTransient` needs
  transient storage; use `ReentrancyGuard`. This template lists its remappings
  by hand, so add one after installing:

  ```bash
  forge install OpenZeppelin/openzeppelin-contracts@v5.4.0
  ```

  ```toml
  remappings = [
      "forge-std/=lib/forge-std/src/",
      "@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/",
  ]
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
  rejected. forge sends type 2.
- A type 0 transaction needs an EIP-155 chain id. Deployment methods that
  replay a transaction signed without one ("keyless" deployment) do not work.

### Blocks and confirmations

- **There are no `safe` and `finalized` blocks.** Asking for them returns an
  error.
- **The chain can reorganise.** One receipt does not make a deployment final:
  count the blocks after it, from `latest`. There is no official number of
  confirmations yet, so keep yours configurable.

### RPC

The public RPC has no `debug_*`, `trace_*`, `txpool_*` or `admin_*` methods, so
`cast run` and other tools that trace do not work with it. The node holds no
keys: `eth_sendTransaction` and `eth_sign*` are not available either.

### Predeployed contracts

The test network has these contracts from block 0, with the same code as on
Ethereum:

| Contract | Address |
| --- | --- |
| CREATE2 deployer, which forge uses for `new C{salt: ...}()` | `0x4e59b44847b379578588920cA78FbF26c0B4956C` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| Safe Singleton Factory | `0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7` |
| CreateX | `0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed` |

CreateX mixes the chain id into salts that ask for cross-chain redeploy
protection, so those addresses differ from Ethereum's.
