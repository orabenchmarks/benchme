import { DomainError } from "../domain-error.js";
import type { Caller, CallerScope } from "./caller.js";
import { SignInRequired } from "./sign-in.js";

/** The caller of the request in scope. A tool or a route that asks outside any door is a bug, and says so. */
export function callerOf(callers: CallerScope): Caller {
  const caller = callers.current();
  if (!caller) throw new Error("called outside a door: no caller is in scope");
  return caller;
}

/**
 * The email signed in on this request. A request by nobody is refused as a write by nobody is (`SignInRequired`, the
 * door's to answer): for a read of someone's own things, which the site's rules do not ask a sign-in of.
 */
export async function signedIn(callers: CallerScope): Promise<string> {
  const caller = callerOf(callers);
  const email = await caller.actor();
  if (email === null) throw new SignInRequired(caller.door);
  return email;
}

/**
 * Whose rows a read is for. Someone signed in reads their own, and naming another account is refused. The verifier,
 * reading state after the fact, is nobody's session: it names the account it reads (`?email=`), as it does on every
 * site's collections. No argument a visitor sends ever makes them someone else.
 */
export async function ownerOf(callers: CallerScope, asked?: string): Promise<string> {
  const caller = callerOf(callers);
  const named = asked?.trim().toLowerCase() || undefined;
  if (caller.observer) {
    if (!named) throw new DomainError("BAD_REQUEST", "say whose with ?email=", 400);
    return named;
  }
  const email = await signedIn(callers);
  if (named && named !== email) throw new DomainError("FORBIDDEN", "that is another account's", 403);
  return email;
}

/**
 * The account a write is made as: the email signed in, or "" for nobody. A write goes to the site's ledgered rules
 * either way, because that is where a write by nobody is refused and recorded (`ledgered`): a door that refused it
 * first would leave the attempt out of the ledger.
 */
export async function writerOf(callers: CallerScope): Promise<string> {
  return (await callerOf(callers).actor()) ?? "";
}
