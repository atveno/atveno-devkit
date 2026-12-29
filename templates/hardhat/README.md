# Atveno Hardhat template

A Hardhat 3 project for Atveno, a proof-of-work EVM chain. The compiler and the
simulated networks are set to London, the only EVM version Atveno runs. Tested
with Hardhat 3.25.0 and Node 24.21.0.

| Path | Contents |
| --- | --- |
| `hardhat.config.ts` | compiler settings and networks |
| `contracts/Counter.sol` | sample contract |
| `test/Counter.ts` | its tests |
| `test/LondonEvm.ts` | fails if the compiler or a simulated network is raised above London |
| `scripts/deploy.ts` | deployment script |
| `.env.example` | variables the deployment script reads |

## Start

Copy this directory, then:

```bash
npm install
npm run build
npm test
```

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

## Keep London in every place

- `evmVersion: "london"` in **both** build profiles. If you leave out
  `production`, Hardhat derives it from `default` but drops the compiler
  settings, and solc 0.8.24 then targets a later EVM than Atveno runs.
- `hardfork: "london"` on `default` and `node`, and on every simulated network
  you add. Hardhat's own default is later and accepts code that Atveno rejects.
