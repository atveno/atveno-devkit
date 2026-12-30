/** A chain option, such as an RPC or explorer URL, is not usable. */
export class InvalidChainOptionError extends Error {
  override readonly name = "InvalidChainOptionError";
}

/**
 * A chain cannot be built because some of its values have not been published
 * yet. `missing` names the configuration fields that are still empty.
 */
export class ChainNotConfiguredError extends Error {
  override readonly name = "ChainNotConfiguredError";
  readonly missing: readonly string[];

  constructor(chain: string, missing: readonly string[]) {
    super(
      `${chain} is not configured yet; missing: ${missing.join(", ")}. ` +
        "Its parameters have not been published.",
    );
    this.missing = missing;
  }
}
