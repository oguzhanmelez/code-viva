import { stripVTControlCharacters } from "node:util";

/** A problem the developer can act on. The message is shown as it is. */
export class VivaError extends Error {
  /** Raw output behind the message, such as a failing test run. */
  readonly detail: string | undefined;

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    const detail = cause instanceof Error ? cause.message : cause;
    // Test runners colour their output even when nobody watches.
    this.detail = typeof detail === "string" ? stripVTControlCharacters(detail) : undefined;
  }
}
