import { defineChain } from "viem";
import type { Address, Chain } from "viem";
import { ChainNotConfiguredError } from "./errors.ts";
import { normalizeExplorerUrl, requireHttpUrl } from "./urls.ts";

/**
 * Parameters of the Atveno production network. `null` and empty lists mean
 * "not decided yet".
 */
export interface AtvenoMainnetConfig {
  readonly id: number | null;
  readonly name: string | null;
  readonly nativeCurrency: Chain["nativeCurrency"] | null;
  /** Public HTTP RPC endpoints. */
  readonly rpcUrls: readonly string[];
  readonly blockExplorerUrl: string | null;
  /** Multicall3, if the production genesis or a later deployment has it. */
  readonly multicall3: {
    readonly address: Address;
    readonly blockCreated: number;
  } | null;
  /** Target block interval in milliseconds. */
  readonly blockTime: number | null;
}

/**
 * The production network will start from a new genesis with a new chain id.
 * None of its parameters have been published, so every value is empty and
 * {@link getAtvenoMainnet} throws. Fill the values in here once they are
 * published; nothing else needs to change.
 */
export const atvenoMainnetConfig: AtvenoMainnetConfig = Object.freeze({
  id: null,
  name: null,
  nativeCurrency: null,
  rpcUrls: Object.freeze([]),
  blockExplorerUrl: null,
  multicall3: null,
  blockTime: null,
});

/** Required fields of `config` that are still empty, in a stable order. */
export function missingMainnetFields(config: AtvenoMainnetConfig): string[] {
  const missing: string[] = [];
  if (config.id === null) missing.push("id");
  if (config.name === null) missing.push("name");
  if (config.nativeCurrency === null) missing.push("nativeCurrency");
  if (config.rpcUrls.length === 0) missing.push("rpcUrls");
  return missing;
}

/**
 * Builds a production chain definition from `config`. Not exported from the
 * package: callers use {@link getAtvenoMainnet}, which reads the published
 * values only. Exported from this module for tests.
 */
export function buildMainnetChain(config: AtvenoMainnetConfig): Chain {
  const { id, name, nativeCurrency, rpcUrls } = config;
  if (
    id === null ||
    name === null ||
    nativeCurrency === null ||
    rpcUrls.length === 0
  ) {
    throw new ChainNotConfiguredError(
      "The Atveno production network",
      missingMainnetFields(config),
    );
  }

  return defineChain({
    id,
    name,
    nativeCurrency,
    rpcUrls: {
      default: { http: rpcUrls.map((url) => requireHttpUrl(url, "rpcUrls")) },
    },
    blockExplorers:
      config.blockExplorerUrl === null
        ? undefined
        : {
            default: {
              name: "Explorer",
              url: normalizeExplorerUrl(
                config.blockExplorerUrl,
                "blockExplorerUrl",
              ),
            },
          },
    contracts:
      config.multicall3 === null
        ? undefined
        : { multicall3: { ...config.multicall3 } },
    blockTime: config.blockTime ?? undefined,
    testnet: false,
  });
}

/**
 * Returns the production network's chain definition once its parameters are
 * published. Until then it throws {@link ChainNotConfiguredError}; there is
 * deliberately no exported production chain object.
 */
export function getAtvenoMainnet(): Chain {
  return buildMainnetChain(atvenoMainnetConfig);
}
