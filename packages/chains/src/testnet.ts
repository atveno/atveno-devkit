import { defineChain } from "viem";
import { atvenoTestnetPredeploys } from "./predeploys.ts";
import { normalizeExplorerUrl, requireHttpUrl } from "./urls.ts";

/** Chain id of the public test network (`0x13528fd`). */
export const ATVENO_TESTNET_CHAIN_ID = 20_261_117;

/** Public JSON-RPC endpoint of the test network (HTTP). */
export const ATVENO_TESTNET_RPC_URL = "https://rpc-testnet.atveno.ai";

/** Public block explorer of the test network, a Blockscout. */
export const ATVENO_TESTNET_EXPLORER_URL = "https://scan.atveno.ai";

/**
 * The explorer's Etherscan-compatible API, which contract verification tools
 * use. The trailing slash matters: the explorer redirects `/api` to `/api/`,
 * and a redirected POST request loses its body.
 */
export const ATVENO_TESTNET_EXPLORER_API_URL = `${ATVENO_TESTNET_EXPLORER_URL}/api/`;

/** Target block interval of the test network: about 10.6 seconds. */
export const ATVENO_TESTNET_BLOCK_TIME_MS = 10_600;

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
  /** Block explorer to use instead of the public one, such as your own. */
  readonly blockExplorer?: BlockExplorerOption;
}

const publicExplorer: BlockExplorerOption = {
  url: ATVENO_TESTNET_EXPLORER_URL,
  name: "Blockscout",
  apiUrl: ATVENO_TESTNET_EXPLORER_API_URL,
};

/**
 * Builds the viem chain definition of the public test network.
 *
 * Atveno is a proof-of-work chain that runs the London instruction set. It has
 * no `safe` or `finalized` blocks and can reorganise: read from `latest` and
 * count confirmations yourself.
 */
export function createAtvenoTestnet(options: AtvenoTestnetOptions = {}) {
  const rpcUrl = requireHttpUrl(
    options.rpcUrl ?? ATVENO_TESTNET_RPC_URL,
    "rpcUrl",
  );
  const explorer = options.blockExplorer ?? publicExplorer;

  return defineChain({
    id: ATVENO_TESTNET_CHAIN_ID,
    name: "Atveno Testnet",
    nativeCurrency: { name: "ATV", symbol: "ATV", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    blockExplorers: {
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
 * The public test network with its public RPC and block explorer. Use
 * {@link createAtvenoTestnet} for another endpoint or explorer.
 */
export const atvenoTestnet = createAtvenoTestnet();
