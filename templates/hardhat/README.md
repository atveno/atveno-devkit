# Atveno Hardhat template

A Hardhat 3 project for Atveno, a proof-of-work EVM chain. The compiler and the
simulated networks are set to London, the only EVM version Atveno runs. Tested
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

## Deploy

Without `--network`, the script deploys to a simulated chain that is gone when
it ends:

```bash
npx hardhat run scripts/deploy.ts
```

For a local chain, start one in another terminal:

```bash
npx hardhat node
```

Copy `.env.example` to `.env` and set `DEPLOYER_PRIVATE_KEY` to one of the keys
it prints. Then:

```bash
npx hardhat run scripts/deploy.ts --network local
```

For the test network (chain id 20261117), put the key of an account that holds
test coins from the [faucet](https://faucet.atveno.ai/) in `.env`, and use
`--network atvenoTestnet`. The chain can reorganise, so one receipt does not
make a deployment final.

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

## Keep London in every place

- `evmVersion: "london"` in **both** build profiles. If you leave out
  `production`, Hardhat derives it from `default` but drops the compiler
  settings, and solc 0.8.24 then targets a later EVM than Atveno runs.
- `hardfork: "london"` on `default` and `node`, and on every simulated network
  you add. Hardhat's own default is later and accepts code that Atveno rejects.
