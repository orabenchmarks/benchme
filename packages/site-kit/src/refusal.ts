import { AuthError } from "./auth-service.js";
import { DomainError } from "./domain-error.js";
import { SignInRequired } from "./doors/sign-in.js";

/**
 * What a site says when it refuses something: a reason code a caller can act on, the words, the HTTP status, and
 * whether the same request may succeed if simply made again (only a DomainError that says so: a refused sign-in or a
 * write by nobody stays refused until something else is done first).
 */
export type Refusal = { code: string; message: string; status: number; retryable: boolean };

/** The refusal an error carries, or null for anything that is not the site saying no (a bug, a lost connection). */
export function refusalOf(err: unknown): Refusal | null {
  if (err instanceof DomainError) return { code: err.code, message: err.message, status: err.status, retryable: err.retryable };
  return err instanceof AuthError || err instanceof SignInRequired ? { code: err.code, message: err.message, status: err.status, retryable: false } : null;
}

/** A refusal as a described tool answers it, and as a cuj-v2 site's REST API does: `{ error, message, retryable }`. */
export const refusalBody = (refusal: Refusal): { error: string; message: string; retryable: boolean } => ({ error: refusal.code, message: refusal.message, retryable: refusal.retryable });
