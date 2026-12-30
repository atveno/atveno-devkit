// The production network's parameters have not been published. These tests
// prove that the package exports no usable production chain until they are.

import type { Chain } from "viem";
import { describe, expect, it } from "vitest";
import * as chains from "../src/index.ts";
import {
  ChainNotConfiguredError,
  atvenoMainnetConfig,
  getAtvenoMainnet,
  missingMainnetFields,
  toAddEthereumChainParameter,
} from "../src/index.ts";
import { buildMainnetChain, type AtvenoMainnetConfig } from "../src/mainnet.ts";

const missing = ["id", "name", "nativeCurrency", "rpcUrls"];

function isChainLike(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const { id, rpcUrls } = value as { id?: unknown; rpcUrls?: unknown };
  return typeof id === "number" && typeof rpcUrls === "object";
}

describe("production network", () => {
  it("has no published values", () => {
    expect(atvenoMainnetConfig).toStrictEqual({
      id: null,
      name: null,
      nativeCurrency: null,
      rpcUrls: [],
      blockExplorerUrl: null,
      multicall3: null,
      blockTime: null,
    });
    expect(missingMainnetFields(atvenoMainnetConfig)).toEqual(missing);
  });

  it("cannot be changed at run time", () => {
    expect(Object.isFrozen(atvenoMainnetConfig)).toBe(true);
    expect(Object.isFrozen(atvenoMainnetConfig.rpcUrls)).toBe(true);
  });

  it("throws instead of returning a chain", () => {
    expect(() => getAtvenoMainnet()).toThrow(ChainNotConfiguredError);
    try {
      getAtvenoMainnet();
    } catch (error) {
      expect(error).toBeInstanceOf(ChainNotConfiguredError);
      expect((error as ChainNotConfiguredError).missing).toEqual(missing);
    }
  });

  it("exports no chain object other than the test network", () => {
    const chainExports = Object.entries(chains)
      .filter(([, value]) => isChainLike(value))
      .map(([name]) => name);
    expect(chainExports).toEqual(["atvenoTestnet"]);
    expect(chains.atvenoTestnet.id).toBe(20_261_117);
  });

  it("does not export the builder that takes arbitrary values", () => {
    expect(Object.keys(chains)).not.toContain("buildMainnetChain");
  });

  it("has a configuration that is not a viem chain to the type checker", () => {
    // @ts-expect-error: id is null and rpcUrls is a list, so this is no Chain.
    const chain: Chain = atvenoMainnetConfig;
    // @ts-expect-error: the wallet parameter builder refuses it as well.
    expect(() => toAddEthereumChainParameter(atvenoMainnetConfig)).toThrow();
    expect(chain.id).toBeNull();
  });
});

describe("buildMainnetChain", () => {
  // Placeholder values that only exercise the fill-in path.
  const filled: AtvenoMainnetConfig = {
    id: 1_234_567,
    name: "Example",
    nativeCurrency: { name: "ATV", symbol: "ATV", decimals: 18 },
    rpcUrls: ["https://rpc.example"],
    blockExplorerUrl: "https://explorer.example/",
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
      blockCreated: 0,
    },
    blockTime: 10_000,
  };

  it("builds a chain once the required values are filled in", () => {
    const chain = buildMainnetChain(filled);
    expect(chain.id).toBe(1_234_567);
    expect(chain.testnet).toBe(false);
    expect(chain.rpcUrls.default.http).toEqual(["https://rpc.example"]);
    expect(chain.blockExplorers?.default.url).toBe("https://explorer.example");
    expect(chain.contracts?.multicall3?.address).toBe(
      "0xcA11bde05977b3631167028862bE2a173976CA11",
    );
    expect(toAddEthereumChainParameter(chain).chainId).toBe("0x12d687");
  });

  it("names each value that is still missing", () => {
    expect(() =>
      buildMainnetChain({ ...filled, id: null, rpcUrls: [] }),
    ).toThrow(/missing: id, rpcUrls/);
    expect(missingMainnetFields({ ...filled, nativeCurrency: null })).toEqual([
      "nativeCurrency",
    ]);
  });
});
