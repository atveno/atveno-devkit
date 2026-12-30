import { existsSync } from "node:fs";
import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatVerify from "@nomicfoundation/hardhat-verify";
import hardhatViem from "@nomicfoundation/hardhat-viem";
import hardhatViemAssertions from "@nomicfoundation/hardhat-viem-assertions";
import { configVariable, defineConfig } from "hardhat/config";

// Hardhat does not read .env by itself. Variables that are already set win.
const envFile = new URL(".env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Only read when a command uses a network that needs it.
const deployerKey = configVariable("DEPLOYER_PRIVATE_KEY");

const solc = {
  version: "0.8.24",
  // The compiler's official WebAssembly build, the same on every machine.
  // Without this, Hardhat compiles with an unofficial build on ARM64 Linux.
  preferWasm: true,
  settings: {
    // Atveno runs the London instruction set. Do not raise this: from Shanghai
    // on, the compiler emits instructions (PUSH0, MCOPY, ...) that Atveno
    // rejects.
    evmVersion: "london",
    optimizer: { enabled: true, runs: 200 },
  },
};

export default defineConfig({
  plugins: [
    hardhatViem,
    hardhatViemAssertions,
    hardhatNodeTestRunner,
    hardhatVerify,
  ],
  // Both profiles are written out on purpose: a "production" profile that
  // Hardhat derives by itself drops these settings, evmVersion included.
  solidity: { profiles: { default: solc, production: solc } },
  chainDescriptors: {
    20261117: {
      name: "Atveno Testnet",
      chainType: "l1",
      blockExplorers: {
        blockscout: {
          url: "https://scan.atveno.ai",
          // Keep the final slash. The explorer redirects /api to /api/, and a
          // redirected verification request loses its content.
          apiUrl: "https://scan.atveno.ai/api/",
        },
      },
    },
  },
  // `hardhat verify` sends your source code to the explorer above only. Both of
  // these services are public, and Hardhat uses them unless they are disabled.
  verify: { etherscan: { enabled: false }, sourcify: { enabled: false } },
  networks: {
    // The simulated network of `hardhat test`, and of `hardhat run` without
    // --network. Hardhat's own default is a later hardfork.
    default: { type: "edr-simulated", chainType: "l1", hardfork: "london" },
    // The network of `hardhat node`.
    node: { type: "edr-simulated", chainType: "l1", hardfork: "london" },
    // A local chain: `hardhat node`, or `anvil --hardfork london`.
    local: {
      type: "http",
      chainType: "l1",
      url: "http://127.0.0.1:8545",
      accounts: [deployerKey],
    },
    atvenoTestnet: {
      type: "http",
      chainType: "l1",
      chainId: 20261117,
      url: "https://rpc-testnet.atveno.ai",
      accounts: [deployerKey],
    },
  },
});
