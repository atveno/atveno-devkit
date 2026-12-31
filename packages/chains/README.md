# @atveno/chains

viem chain definitions, predeployed contract addresses and wallet parameters
for the Atveno chain. Private to this repository for now; it is not published
to npm.

## Test network

```ts
import { createPublicClient, http } from "viem";
import { atvenoTestnet } from "@atveno/chains";

const client = createPublicClient({ chain: atvenoTestnet, transport: http() });
```

`atvenoTestnet`:

| Field | Value |
| --- | --- |
| `id` | 20261117 (`0x13528fd`) |
| `name` | `Atveno Testnet` |
| `nativeCurrency` | ATV, 18 decimals |
| `rpcUrls.default.http` | `https://rpc-testnet.atveno.ai` |
| `contracts.multicall3` | `0xcA11bde05977b3631167028862bE2a173976CA11`, from genesis (block 0) |
| `blockTime` | 10600 ms, the target interval of about 10.6 seconds (viem derives its polling interval from it) |
| `blockExplorers.default` | `https://scan.atveno.ai`, a Blockscout; its Etherscan-compatible API is `https://scan.atveno.ai/api/`, with the trailing slash |

Test coins come from the faucet at `https://faucet.atveno.ai/`.

`createAtvenoTestnet(options)` returns the same definition with another RPC
endpoint, such as your own node, or another explorer:

```ts
import { createAtvenoTestnet } from "@atveno/chains";

const chain = createAtvenoTestnet({
  rpcUrl: "http://127.0.0.1:8545",
  blockExplorer: { url: "https://explorer.example", name: "Explorer" },
});
```

URLs must be absolute http or https URLs; anything else throws
`InvalidChainOptionError`.

### Things viem will not do for you

- Atveno has no `safe` or `finalized` blocks: requests with those tags fail.
  Read from `latest` and count confirmations. There is no official
  confirmation count yet, so make yours configurable.
- The EVM is London. Compile contracts with `evmVersion: "london"`.
- Transaction types 0 (with an EIP-155 chain id), 1 and 2 are accepted; types
  3 and 4 are rejected.

## Predeployed contracts

`atvenoTestnetPredeploys` lists the contracts in the test network genesis.
They run the same code as on Ethereum mainnet; `codeHash` is the keccak256 of
the runtime code.

| Key | Contract | Address |
| --- | --- | --- |
| `create2Deployer` | CREATE2 deployer (deterministic deployment proxy) | `0x4e59b44847b379578588920cA78FbF26c0B4956C` |
| `multicall3` | Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| `safeSingletonFactory` | Safe Singleton Factory | `0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7` |
| `createX` | CreateX | `0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed` |

The CREATE2 deployer is predeployed because its usual keyless deployment
transaction carries no EIP-155 chain id, which Atveno rejects. CreateX mixes
the chain id into salts that request cross-chain redeploy protection, so
addresses derived from such salts differ from Ethereum's.

## Adding the network to a wallet

`toAddEthereumChainParameter(chain, options)` builds the EIP-3085 parameters
for `wallet_addEthereumChain`:

```ts
import { atvenoTestnet, toAddEthereumChainParameter } from "@atveno/chains";

await window.ethereum.request({
  method: "wallet_addEthereumChain",
  params: [toAddEthereumChainParameter(atvenoTestnet)],
});
// params[0]: { chainId: "0x13528fd", chainName: "Atveno Testnet",
//   nativeCurrency: { name: "ATV", symbol: "ATV", decimals: 18 },
//   rpcUrls: ["https://rpc-testnet.atveno.ai"],
//   blockExplorerUrls: ["https://scan.atveno.ai"] }
```

`options.blockExplorerUrl` replaces the chain's explorer; for a chain without
one, `blockExplorerUrls` is left out. `options.iconUrls` is passed through.

## Production network

The production network is planned after the public test network. Its
parameters have not been published, so the package exports no production chain
object:

- `atvenoMainnetConfig` holds the values, all empty for now.
- `getAtvenoMainnet()` throws `ChainNotConfiguredError`, whose `missing` lists
  the fields still empty.
- `missingMainnetFields(config)` returns the same list.

When the values are published, fill them in `src/mainnet.ts` and update its
tests.

## Tests

From the repository root:

```bash
make test       # unit tests; the live test is skipped
make test-live  # reads the public RPC and the explorer
```

The live test checks the chain id, the predeploys' code and that the explorer
shows the same chain. It is read-only and sends eight requests without retries.
