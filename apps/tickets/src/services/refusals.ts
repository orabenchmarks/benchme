import { TICKETS_EXCHANGE_CHECKS, TICKETS_PARTY_CHECKS, TICKETS_SELECTION_CHECKS, type TicketsProblem } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * The HTTP status of a refusal, by its reason code: 409 for what someone else's doing (or the clock) made
 * impossible and asking differently may get past, 404 for what is not there. Any other rule's refusal is 422: the
 * request itself is what the rule refuses.
 */
const STATUS: Readonly<Record<string, number>> = {
  ...Object.fromEntries(["SEAT_TAKEN", "SEATS_TAKEN", "SOLD_OUT", "NOT_ENOUGH_SEATS", "CANNOT_SEAT_TOGETHER", "NO_WHEELCHAIR_SPACE", "SHOWING_CANCELLED", "SHOWING_STARTED", "EXCHANGE_WINDOW_CLOSED", "REFUND_WINDOW_CLOSED", "ALREADY_REFUNDED", "ORDER_REFUNDED", "EVENT_PASSED", "PRICE_CHANGED"].map((code) => [code, 409])),
  UNKNOWN_SEAT: 404,
  UNKNOWN_TIER: 404,
};

/** A rule's refusal as the doors answer it. */
export const refuse = (problem: TicketsProblem): DomainError => new DomainError(problem.code, problem.message, STATUS[problem.code] ?? 422);

export const notFound = (code: string, what: string): DomainError => new DomainError(code, `no ${what}`, 404);

/** The reason codes a hold can be refused with by the rules: what `hold_seats` publishes, read off the rules' own registries. */
export const HOLD_RULE_ERRORS: readonly string[] = [
  "SHOWING_CANCELLED", "SHOWING_STARTED", "BAD_SELECTION", "FLEX_NOT_OFFERED", "EXTRA_NOT_OFFERED", "EXTRA_TWICE",
  ...TICKETS_PARTY_CHECKS.map((c) => c.code),
  ...TICKETS_SELECTION_CHECKS.map((c) => c.code),
  "UNKNOWN_TIER", "SOLD_OUT", "NOT_ENOUGH_SEATS", "CANNOT_SEAT_TOGETHER", "NAME_THE_SEATS", "NO_WHEELCHAIR_SPACE",
];
/** The codes an exchange adds, at the hold and again at the commit. */
export const EXCHANGE_RULE_ERRORS: readonly string[] = TICKETS_EXCHANGE_CHECKS.map((c) => c.code);
/** The codes a hold that cannot be used is refused with. */
export const HOLD_USE_ERRORS = ["HOLD_NOT_FOUND", "HOLD_EXPIRED", "HOLD_USED", "HOLD_RELEASED"] as const;
export const REFUND_RULE_ERRORS = ["ALREADY_REFUNDED", "EVENT_PASSED", "REFUND_WINDOW_CLOSED", "NOT_REFUNDABLE"] as const;
