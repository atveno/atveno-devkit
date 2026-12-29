import { InvalidChainOptionError } from "./errors.ts";

/**
 * Returns `value` if it is an absolute http(s) URL, and throws otherwise.
 * `label` names the option in the error message.
 */
export function requireHttpUrl(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InvalidChainOptionError(
      `${label} must be an absolute URL, got "${value}"`,
    );
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new InvalidChainOptionError(
      `${label} must use http or https, got "${value}"`,
    );
  }
  return value;
}

/**
 * Validates a block explorer base URL and removes trailing slashes, because
 * viem and wallets append paths such as `/tx/<hash>` to it.
 */
export function normalizeExplorerUrl(value: string, label: string): string {
  return requireHttpUrl(value, label).replace(/\/+$/, "");
}
