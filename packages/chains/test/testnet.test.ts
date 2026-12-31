import { createPublicClient, custom, getChainContractAddress } from "viem";
import { describe, expect, it } from "vitest";
import {
  ATVENO_TESTNET_CHAIN_ID,
  ATVENO_TESTNET_EXPLORER_API_URL,
  ATVENO_TESTNET_EXPLORER_URL,
  ATVENO_TESTNET_RPC_URL,
  InvalidChainOptionError,
  atvenoTestnet,
  atvenoTestnetPredeploys,
  createAtvenoTestnet,
} from "../src/index.ts";

describe("atvenoTestnet", () => {
  it("has the test network's chain id", () => {
    expect(atvenoTestnet.id).toBe(20_261_117);
    expect(ATVENO_TESTNET_CHAIN_ID).toBe(20_261_117);
    expect(`0x${atvenoTestnet.id.toString(16)}`).toBe("0x13528fd");
  });

  it("is marked as a test network with ATV as its native coin", () => {
    expect(atvenoTestnet.name).toBe("Atveno Testnet");
    expect(atvenoTestnet.testnet).toBe(true);
    expect(atvenoTestnet.nativeCurrency).toEqual({
      name: "ATV",
      symbol: "ATV",
      decimals: 18,
    });
  });

  it("uses the public RPC only", () => {
    expect(ATVENO_TESTNET_RPC_URL).toBe("https://rpc-testnet.atveno.ai");
    expect(atvenoTestnet.rpcUrls).toEqual({
      default: { http: ["https://rpc-testnet.atveno.ai"] },
    });
  });

  it("points viem at the predeployed Multicall3 from genesis", () => {
    expect(atvenoTestnet.contracts.multicall3).toEqual({
      address: atvenoTestnetPredeploys.multicall3.address,
      blockCreated: 0,
    });
    expect(
      getChainContractAddress({
        chain: atvenoTestnet,
        contract: "multicall3",
      }),
    ).toBe("0xcA11bde05977b3631167028862bE2a173976CA11");
  });

  it("sets the target block interval", () => {
    expect(atvenoTestnet.blockTime).toBe(10_600);
  });

  it("has the public block explorer", () => {
    expect(atvenoTestnet.blockExplorers).toEqual({
      default: {
        name: "Blockscout",
        url: "https://scan.atveno.ai",
        apiUrl: "https://scan.atveno.ai/api/",
      },
    });
    expect(ATVENO_TESTNET_EXPLORER_URL).toBe("https://scan.atveno.ai");
    expect(ATVENO_TESTNET_EXPLORER_API_URL).toBe("https://scan.atveno.ai/api/");
  });

  it("works as the chain of a viem client", async () => {
    const methods: string[] = [];
    const client = createPublicClient({
      chain: atvenoTestnet,
      transport: custom({
        request: ({ method }: { method: string }) => {
          methods.push(method);
          return Promise.resolve("0x13528fd");
        },
      }),
    });
    await expect(client.getChainId()).resolves.toBe(ATVENO_TESTNET_CHAIN_ID);
    expect(methods).toEqual(["eth_chainId"]);
  });
});

describe("createAtvenoTestnet", () => {
  it("replaces the block explorer when one is given", () => {
    const chain = createAtvenoTestnet({
      blockExplorer: {
        url: "https://explorer.example/",
        apiUrl: "https://explorer.example/api",
      },
    });
    expect(chain.blockExplorers.default).toEqual({
      name: "Explorer",
      url: "https://explorer.example",
      apiUrl: "https://explorer.example/api",
    });
    expect(chain.id).toBe(ATVENO_TESTNET_CHAIN_ID);
  });

  it("keeps a given explorer name", () => {
    const chain = createAtvenoTestnet({
      blockExplorer: { url: "https://explorer.example", name: "Scan" },
    });
    expect(chain.blockExplorers.default.name).toBe("Scan");
  });

  it("does not mix the public explorer's API with another explorer", () => {
    const chain = createAtvenoTestnet({
      blockExplorer: { url: "https://explorer.example" },
    });
    expect(chain.blockExplorers.default.apiUrl).toBeUndefined();
  });

  it("replaces only the RPC endpoint when one is given", () => {
    const chain = createAtvenoTestnet({ rpcUrl: "http://127.0.0.1:18546" });
    expect(chain.rpcUrls.default.http).toEqual(["http://127.0.0.1:18546"]);
    expect(chain.blockExplorers).toEqual(atvenoTestnet.blockExplorers);
  });

  it("does not change the default chain object", () => {
    createAtvenoTestnet({
      rpcUrl: "http://127.0.0.1:18546",
      blockExplorer: { url: "https://explorer.example" },
    });
    expect(atvenoTestnet.rpcUrls.default.http).toEqual([
      ATVENO_TESTNET_RPC_URL,
    ]);
    expect(atvenoTestnet.blockExplorers.default.url).toBe(
      ATVENO_TESTNET_EXPLORER_URL,
    );
  });

  it.each([
    ["not a url"],
    ["ftp://explorer.example"],
    ["explorer.example"],
    [""],
  ])("rejects the explorer URL %j", (url) => {
    expect(() => createAtvenoTestnet({ blockExplorer: { url } })).toThrow(
      InvalidChainOptionError,
    );
  });

  it("rejects an RPC URL that is not http or https", () => {
    expect(() =>
      createAtvenoTestnet({ rpcUrl: "ws://127.0.0.1:18546" }),
    ).toThrow(InvalidChainOptionError);
  });
});
