import { DomainError, refusalBody } from "@benchme/site-kit";
import type { FastifyReply } from "fastify";
import type { z } from "zod";

/**
 * A refusal as the REST door answers it: the rule's status, and `{ error, message, retryable }`. Anything else is
 * not a refusal and is thrown on; a request by nobody (SignInRequired) is the door's own to answer.
 */
export async function answered(reply: FastifyReply, run: () => Promise<unknown>, status = 200): Promise<unknown> {
  try {
    return reply.code(status).send(await run());
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
  }
}

/** A bad query or body is the caller's to fix: BAD_REQUEST in zod's own words, never a 500. */
export function parsed<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  throw new DomainError("BAD_REQUEST", r.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "), 400);
}

export function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new DomainError("NOT_FOUND", `${what} not found`, 404);
  return value;
}

export type Owned = { email?: string };
