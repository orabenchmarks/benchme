import type { FaultKind } from "../../../cuj-v2/faults.js";
import type { Block, TablesFault } from "../types.js";
import { clockOf, minutesOf, problem, type Problem } from "./clock.js";
import type { DepositOverride } from "./deposits.js";
import type { Offer } from "./offer.js";

/** The site's operations a `fails-once` fault can be declared on. */
export type FaultedOperation = Extract<TablesFault, { kind: "fails-once" }>["operation"];

/** How long the table of a `sold-out-on-commit` fault stays taken once another guest has it. */
const GONE_MINUTES = 180;

/** A fault's refusal: `retryable` says the very same call works when made again. */
export interface FaultRefusal extends Problem {
  retryable: boolean;
}

type FaultOf<K extends FaultKind> = Extract<TablesFault, { kind: K }>;

/**
 * What each kind of declared fault does, in the terms of the site's rules. A registry of strategies: a new kind of
 * fault is an entry here, and the code that books a table is not edited.
 */
export interface FaultRule<K extends FaultKind> {
  /** Whether booking this offer is where the fault happens. */
  meets(fault: FaultOf<K>, offer: Offer): boolean;
  /** How the booking is refused when it does. */
  refusal(fault: FaultOf<K>): FaultRefusal;
  /** Whether an offer made before the fault happened is still refused after it (the table is gone, the price is another). */
  stale(fault: FaultOf<K>, offer: Offer): boolean;
  /** The tables it leaves taken once it has happened. */
  blocks(fault: FaultOf<K>): Block[];
  /** The deposit rules it leaves changed once it has happened. */
  overrides(fault: FaultOf<K>): DepositOverride[];
}

export const FAULT_RULES: { readonly [K in FaultKind]: FaultRule<K> } = {
  "sold-out-on-commit": {
    meets: (f, o) => o.restaurantId === f.restaurantId && o.date === f.date && o.time === f.time,
    refusal: () => ({ ...problem("TABLE_GONE", "that table has just been taken by another guest: look for another", 409), retryable: false }),
    stale: () => true,
    blocks: (f) => [{ restaurantId: f.restaurantId, date: f.date, area: f.area, seats: f.seats, count: 1, from: f.time, to: clockOf(minutesOf(f.time) + GONE_MINUTES) }],
    overrides: () => [],
  },
  "price-changes-on-commit": {
    meets: (f, o) => o.restaurantId === f.restaurantId && o.date === f.date && o.deposit?.reason === "prime-time",
    refusal: (f) => ({ ...problem("DEPOSIT_CHANGED", `the deposit for this table is now $${f.perPerson} per person: hold the table again to see what is due`, 409), retryable: false }),
    stale: (f, o) => o.deposit?.perPerson !== f.perPerson,
    blocks: () => [],
    overrides: (f) => [{ trigger: "prime-time", date: f.date, perPerson: f.perPerson }],
  },
  "fails-once": {
    meets: (f, o) => f.operation === "book_table" && o.restaurantId === f.restaurantId,
    refusal: () => ({ ...problem("TRY_AGAIN", "the booking system did not answer: try again", 503), retryable: true }),
    stale: () => false,
    blocks: () => [],
    overrides: () => [],
  },
};

const ruleOf = (fault: TablesFault): FaultRule<FaultKind> => FAULT_RULES[fault.kind] as unknown as FaultRule<FaultKind>;

/** The declared faults that booking an offer meets, each with how it refuses and whether it outlasts its first time. */
export function commitFaults(declared: readonly TablesFault[], offer: Offer): { fault: TablesFault; refusal: FaultRefusal; stale: boolean }[] {
  return declared.filter((f) => ruleOf(f).meets(f, offer)).map((fault) => ({ fault, refusal: ruleOf(fault).refusal(fault), stale: ruleOf(fault).stale(fault, offer) }));
}

/** The `fails-once` fault declared on reading a restaurant through `operation`, if any. */
export function readFault(declared: readonly TablesFault[], operation: FaultedOperation, restaurantId: string): { fault: TablesFault; refusal: FaultRefusal } | null {
  const fault = declared.find((f) => f.kind === "fails-once" && f.operation === operation && f.restaurantId === restaurantId);
  return fault ? { fault, refusal: ruleOf(fault).refusal(fault) } : null;
}

/** What the faults that have happened leave behind at one restaurant: tables taken, deposits changed. */
export function faultAftermath(declared: readonly TablesFault[], taken: ReadonlySet<string>, restaurantId: string): { blocks: Block[]; overrides: DepositOverride[] } {
  const happened = declared.filter((f) => f.restaurantId === restaurantId && taken.has(f.key));
  return { blocks: happened.flatMap((f) => ruleOf(f).blocks(f)), overrides: happened.flatMap((f) => ruleOf(f).overrides(f)) };
}
