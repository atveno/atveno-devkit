import type { Address, Hex } from "viem";

/** A contract that is part of a network's genesis state. */
export interface Predeploy {
  /** Display name. */
  readonly name: string;
  /** Checksummed address. */
  readonly address: Address;
  /** keccak256 of the runtime code at `address`. */
  readonly codeHash: Hex;
  /** Block in which the code exists first: 0 for genesis allocations. */
  readonly blockCreated: number;
}

/**
 * Contracts predeployed in the public test network's genesis, with the same
 * runtime code as on Ethereum mainnet, so their usual addresses work.
 *
 * - `create2Deployer` is the deterministic deployment proxy that Foundry uses
 *   for CREATE2 deployments. Its usual keyless deployment transaction has no
 *   EIP-155 chain id, which Atveno rejects; that is why it is predeployed.
 * - `safeSingletonFactory` runs the same code as `create2Deployer`.
 * - `createX` mixes the chain id into salts that request cross-chain redeploy
 *   protection, so addresses derived from such salts differ from Ethereum's.
 *
 * Whether the production network will have these contracts has not been
 * published. Check for their code there before relying on them.
 */
export const atvenoTestnetPredeploys = {
  create2Deployer: {
    name: "CREATE2 deployer (deterministic deployment proxy)",
    address: "0x4e59b44847b379578588920cA78FbF26c0B4956C",
    codeHash:
      "0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989",
    blockCreated: 0,
  },
  multicall3: {
    name: "Multicall3",
    address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    codeHash:
      "0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891",
    blockCreated: 0,
  },
  safeSingletonFactory: {
    name: "Safe Singleton Factory",
    address: "0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7",
    codeHash:
      "0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989",
    blockCreated: 0,
  },
  createX: {
    name: "CreateX",
    address: "0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed",
    codeHash:
      "0xbd8a7ea8cfca7b4e5f5041d7d4b17bc317c5ce42cfbc42066a00cf26b43eb53f",
    blockCreated: 0,
  },
} as const satisfies Record<string, Predeploy>;

/** Key of a contract in {@link atvenoTestnetPredeploys}. */
export type AtvenoTestnetPredeployName = keyof typeof atvenoTestnetPredeploys;
