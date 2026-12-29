import { numberToHex } from "viem";
import type { AddEthereumChainParameter, Chain } from "viem";
import { InvalidChainOptionError } from "./errors.ts";
import { normalizeExplorerUrl, requireHttpUrl } from "./urls.ts";

/** Options for {@link toAddEthereumChainParameter}. */
export interface AddEthereumChainOptions {
  /**
   * Block explorer URL to send. Defaults to the chain's own explorer; when
   * neither exists, `blockExplorerUrls` is left out.
   */
  readonly blockExplorerUrl?: string;
  /** Icon URLs for the wallet to show. */
  readonly iconUrls?: readonly string[];
}

/**
 * Builds the EIP-3085 parameter object for an EIP-1193 provider:
 *
 * ```ts
 * await provider.request({
 *   method: "wallet_addEthereumChain",
 *   params: [toAddEthereumChainParameter(atvenoTestnet)],
 * });
 * ```
 *
 * The result is plain JSON and shares no arrays with `chain`.
 */
export function toAddEthereumChainParameter(
  chain: Chain,
  options: AddEthereumChainOptions = {},
): AddEthereumChainParameter {
  const rpcUrls = chain.rpcUrls.default.http.map((url) =>
    requireHttpUrl(url, "rpcUrls.default.http"),
  );
  if (rpcUrls.length === 0) {
    throw new InvalidChainOptionError(
      `chain ${String(chain.id)} has no default HTTP RPC URL`,
    );
  }

  const explorerUrl =
    options.blockExplorerUrl ?? chain.blockExplorers?.default.url;

  const { name, symbol, decimals } = chain.nativeCurrency;
  const parameter: AddEthereumChainParameter = {
    chainId: numberToHex(chain.id),
    chainName: chain.name,
    nativeCurrency: { name, symbol, decimals },
    rpcUrls,
  };
  if (explorerUrl !== undefined) {
    parameter.blockExplorerUrls = [
      normalizeExplorerUrl(explorerUrl, "blockExplorerUrl"),
    ];
  }
  if (options.iconUrls !== undefined) {
    parameter.iconUrls = [...options.iconUrls];
  }
  return parameter;
}
