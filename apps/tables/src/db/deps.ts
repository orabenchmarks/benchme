import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { DomainError, type Faults, type Payments, type Quote, type Quotes } from "@benchme/site-kit";
import type { TablesStore } from "./store.js";
import type { HoldPayload, HoldView } from "./tables-repo.js";

/** What the site's reads and writes are made with. */
export type RepoDeps = {
  store: TablesStore;
  /** A hold's terms are a quote of this kind: fixed, good once, for five minutes of `now`. */
  quotes: Quotes;
  payments: Payments;
  faults: Faults;
  /** The name a booking is made in: the account holder's. */
  guestName: (ws: string, email: string) => Promise<string>;
  /** The wall clock holds lapse on: the one thing on the site it decides. Injected, so a test can move it. */
  now: () => Date;
  /** The scenario's clock, which every rule reads. */
  clock: rules.Clock;
};

/** The kind a hold's quote is kept under. */
export const HOLD_KIND = "table";

/** Refuses with a rule's problem: the code, the words and the status are the rule's. */
export function refuse(problem: rules.Problem & { retryable?: boolean }): never {
  throw new DomainError(problem.code, problem.message, problem.status, problem.retryable ?? false);
}

export const unknownRestaurant = (id: string): never => refuse(rules.problem("UNKNOWN_RESTAURANT", `no restaurant ${id}`, 404));
export const unknownReservation = (id: string): never => refuse(rules.problem("UNKNOWN_RESERVATION", `no reservation ${id}`, 404));

/** A quote's refusals in the site's own words: here a quote is a held table. */
const HOLD_REFUSALS: Readonly<Record<string, rules.Problem>> = {
  QUOTE_NOT_FOUND: rules.problem("HOLD_NOT_FOUND", "no such hold: hold the table again", 404),
  QUOTE_EXPIRED: rules.problem("HOLD_EXPIRED", "that hold has lapsed and the table was let go: hold it again", 409),
  QUOTE_USED: rules.problem("HOLD_USED", "that hold has already been booked", 409),
};
/** A hold a newer hold of the same account replaced: an account holds one table at a time. */
export const HOLD_REPLACED = rules.problem("HOLD_REPLACED", "that hold was let go when you held another table: hold this one again", 409);
export const HOLD_ERRORS = ["HOLD_NOT_FOUND", "HOLD_EXPIRED", "HOLD_USED", "HOLD_REPLACED"] as const;

/** A hold's quote, read or used up by `run`; a quote's refusal becomes the hold's. */
export async function holdQuote(run: () => Promise<Quote<HoldPayload>>): Promise<Quote<HoldPayload>> {
  try {
    return await run();
  } catch (err) {
    const refusal = err instanceof DomainError ? HOLD_REFUSALS[err.code] : undefined;
    if (refusal) refuse(refusal);
    throw err;
  }
}

export const holdView = (quote: Pick<Quote<HoldPayload>, "id" | "expiresAt" | "payload" | "total">): HoldView => ({
  ...quote.payload.offer,
  holdId: quote.id,
  expiresAt: quote.expiresAt,
  restaurantName: quote.payload.restaurantName,
  reservationId: quote.payload.reservationId,
  change: quote.payload.change,
  // For a change, what is due now is what the change adds, not what the changed booking carries.
  dueNow: quote.total,
});

/** The declared faults that have happened, of those given. */
export async function happened(d: RepoDeps, ws: string, declared: readonly T.TablesFault[]): Promise<Set<string>> {
  const taken = new Set<string>();
  for (const fault of declared) if (await d.faults.taken(ws, fault.key)) taken.add(fault.key);
  return taken;
}

/**
 * Everything that decides what is free at a restaurant on a date: other guests' tables, the reservations that
 * stand, the holds that have not lapsed, and what the faults that have happened there left behind.
 */
export async function dayState(d: RepoDeps, ws: string, restaurantId: string, date: string): Promise<rules.DayState> {
  const taken = await d.store.taken(ws, date, d.now(), restaurantId);
  const declared = await d.store.declaredFaults(ws, restaurantId);
  const after = rules.faultAftermath(declared, await happened(d, ws, declared), restaurantId);
  return { blocks: [...taken.blocks, ...after.blocks], reservations: taken.reservations, holds: taken.holds, overrides: after.overrides };
}
