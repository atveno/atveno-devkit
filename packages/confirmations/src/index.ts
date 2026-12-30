export { InvalidWaitOptionError } from "./errors.ts";
export type {
  SentTransaction,
  WaitForConfirmationsOptions,
} from "./options.ts";
export type {
  BlockReference,
  ConfirmationResult,
  ConfirmedResult,
  ReplacedResult,
  Replacement,
  TimeoutResult,
  TransactionState,
} from "./results.ts";
export { waitForConfirmations } from "./wait.ts";
