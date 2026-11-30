/** Thrown by a tool/domain operation to render a structured error (never a 500). */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 422,
    /**
     * Whether the very same request may succeed if it is simply made again (something failed that has nothing to do
     * with what was asked). False for a rule's refusal, which asking again does not change.
     */
    readonly retryable = false,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
