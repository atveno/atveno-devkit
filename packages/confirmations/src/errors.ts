/** An option of `waitForConfirmations` is not usable. */
export class InvalidWaitOptionError extends Error {
  override readonly name = "InvalidWaitOptionError";
}
