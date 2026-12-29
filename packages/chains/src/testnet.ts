import { defineChain } from "viem";
import { atvenoTestnetPredeploys } from "./predeploys.ts";
import { normalizeExplorerUrl, requireHttpUrl } from "./urls.ts";

/** Chain id of the public test network (`0x13528fd`). */
export const ATVENO_TESTNET_CHAIN_ID = 20_261_117;

/** Public JSON-RPC endpoint of the test network (HTTP). */
export const ATVENO_TESTNET_RPC_URL = "https://rpc-testnet.atveno.ai";

/** Target block interval of the test network, in milliseconds. */
export const ATVENO_TESTNET_BLOCK_TIME_MS = 10_597;

/** A block explorer for {@link createAtvenoTestnet}. */
export interface BlockExplorerOption {
  /** Base URL, such as `https://explorer.example`. */
  readonly url: string;
  /** Display name. Defaults to `"Explorer"`. */
  readonly name?: string;
  /** API endpoint used by contract verification tools, if any. */
  readonly apiUrl?: string;
}

/** Options for {@link createAtvenoTestnet}. */
export interface AtvenoTestnetOptions {
  /** HTTP RPC endpoint to use instead of the public one, such as your own node. */
  readonly rpcUrl?: string;
  /**
   * The block explorer. The test network's public explorer URL has not been
   * published yet, so there is no default and the chain has no
   * `blockExplorers` unless one is given here.
   */
  readonly blockExplorer?: BlockExplorerOption;
}

/**
 * Builds the viem chain definition of the public test network.
 *
 * Atveno is a proof-of-work chain fixed at the London EVM. It has no `safe` or
 * `finalized` blocks and can reorganise: read from `latest` and count
 * confirmations yourself.
 */
export function createAtvenoTestnet(options: AtvenoTestnetOptions = {}) {
  const rpcUrl = requireHttpUrl(
    options.rpcUrl ?? ATVENO_TESTNET_RPC_URL,
    "rpcUrl",
  );
  const explorer = options.blockExplorer;

  return defineChain({
    id: ATVENO_TESTNET_CHAIN_ID,
    name: "Atveno Testnet",
    nativeCurrency: { name: "ATV", symbol: "ATV", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    blockExplorers:
      explorer === undefined
        ? undefined
        : {
            default: {
              name: explorer.name ?? "Explorer",
              url: normalizeExplorerUrl(explorer.url, "blockExplorer.url"),
              apiUrl:
                explorer.apiUrl === undefined
                  ? undefined
                  : requireHttpUrl(explorer.apiUrl, "blockExplorer.apiUrl"),
            },
          },
    contracts: {
      multicall3: {
        address: atvenoTestnetPredeploys.multicall3.address,
        blockCreated: atvenoTestnetPredeploys.multicall3.blockCreated,
      },
    },
    blockTime: ATVENO_TESTNET_BLOCK_TIME_MS,
    testnet: true,
  });
}

/**
 * The public test network with its public RPC and no block explorer. Use
 * {@link createAtvenoTestnet} to set an explorer or another RPC endpoint.
 */
export const atvenoTestnet = createAtvenoTestnet();
