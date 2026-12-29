import { describe, expect, it } from "vitest";
import {
  InvalidChainOptionError,
  atvenoTestnet,
  createAtvenoTestnet,
  toAddEthereumChainParameter,
} from "../src/index.ts";

describe("toAddEthereumChainParameter", () => {
  it("builds the EIP-3085 parameters of the test network", () => {
    expect(toAddEthereumChainParameter(atvenoTestnet)).toStrictEqual({
      chainId: "0x13528fd",
      chainName: "Atveno Testnet",
      nativeCurrency: { name: "ATV", symbol: "ATV", decimals: 18 },
      rpcUrls: ["https://rpc-testnet.atveno.ai"],
      blockExplorerUrls: ["https://scan.atveno.ai"],
    });
  });

  it("leaves out blockExplorerUrls when there is no explorer", () => {
    const chain = { ...atvenoTestnet, blockExplorers: undefined };
    expect(toAddEthereumChainParameter(chain)).not.toHaveProperty(
      "blockExplorerUrls",
    );
  });

  it("uses the chain's own explorer", () => {
    const chain = createAtvenoTestnet({
      blockExplorer: { url: "https://explorer.example" },
    });
    expect(toAddEthereumChainParameter(chain).blockExplorerUrls).toEqual([
      "https://explorer.example",
    ]);
  });

  it("prefers an explorer given in the options, without trailing slash", () => {
    const chain = createAtvenoTestnet({
      blockExplorer: { url: "https://explorer.example" },
    });
    const parameter = toAddEthereumChainParameter(chain, {
      blockExplorerUrl: "https://other.example/",
    });
    expect(parameter.blockExplorerUrls).toEqual(["https://other.example"]);
  });

  it("rejects an explorer URL that is not http or https", () => {
    expect(() =>
      toAddEthereumChainParameter(atvenoTestnet, {
        blockExplorerUrl: "javascript:alert(1)",
      }),
    ).toThrow(InvalidChainOptionError);
  });

  it("passes icon URLs through", () => {
    const parameter = toAddEthereumChainParameter(atvenoTestnet, {
      iconUrls: ["https://icons.example/atv.svg"],
    });
    expect(parameter.iconUrls).toEqual(["https://icons.example/atv.svg"]);
  });

  it("rejects a chain without an RPC URL", () => {
    const chain = {
      ...atvenoTestnet,
      rpcUrls: { default: { http: [] } },
    };
    expect(() => toAddEthereumChainParameter(chain)).toThrow(
      InvalidChainOptionError,
    );
  });

  it("returns plain JSON that shares no arrays with the chain", () => {
    const parameter = toAddEthereumChainParameter(atvenoTestnet);
    expect(JSON.parse(JSON.stringify(parameter))).toStrictEqual(parameter);
    expect(parameter.rpcUrls).not.toBe(atvenoTestnet.rpcUrls.default.http);
  });
});
