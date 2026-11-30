import { addDays, dollars, weekdayOf } from "../clock.js";
import type { CareMedication, CarePharmacy, CarePlan, CarePolicy, CarePrescription } from "../types.js";

/**
 * Refills. A prescription can be refilled online when it is not for a controlled medication, has not expired, has
 * refills left, has no request already open, and enough of the last supply has been used. Each way it cannot is a
 * refusal that says what to do instead.
 */

/** The first day the next refill can be requested: once `refillAfterFraction` of the last supply has been used, rounded up to a whole day. */
export function earliestRefillOn(rx: Pick<CarePrescription, "lastFilledOn" | "supplyDays">, policy: Pick<CarePolicy, "refillAfterFraction">): string {
  return addDays(rx.lastFilledOn, Math.ceil(rx.supplyDays * policy.refillAfterFraction));
}

export type RefillContext = {
  rx: CarePrescription;
  today: string;
  policy: Pick<CarePolicy, "refillAfterFraction">;
  /** Whether a refill of this prescription is already requested and not yet collected. */
  openRequest: boolean;
};

export type RefillRefusal = {
  code: string;
  applies: (c: RefillContext) => boolean;
  /** Why not. */
  message: (c: RefillContext) => string;
  /** What to do instead. */
  instead: (c: RefillContext) => string;
};

/**
 * Why a refill is refused, in the order they are asked: the first that applies is the answer. A registry: a reason
 * added (a medication on hold, a prescriber who has left) is an entry added.
 */
export const REFILL_REFUSALS: readonly RefillRefusal[] = [
  {
    code: "CONTROLLED_MEDICATION",
    applies: (c) => c.rx.controlled,
    message: (c) => `${c.rx.medicationName} is a controlled medication and cannot be refilled online`,
    instead: () => "book a visit with the prescriber, who can renew it in person",
  },
  {
    code: "PRESCRIPTION_EXPIRED",
    applies: (c) => c.rx.expiresOn < c.today,
    message: (c) => `this prescription expired on ${c.rx.expiresOn}`,
    instead: () => "book a visit with the prescriber for a new prescription",
  },
  {
    code: "NO_REFILLS_LEFT",
    applies: (c) => c.rx.refillsLeft <= 0,
    message: () => "this prescription has no refills left",
    instead: () => "book a follow-up with the prescriber to have it renewed",
  },
  {
    code: "REFILL_ALREADY_REQUESTED",
    applies: (c) => c.openRequest,
    message: () => "a refill of this prescription is already requested",
    instead: () => "collect the refill already requested",
  },
  {
    code: "TOO_EARLY",
    applies: (c) => c.today < earliestRefillOn(c.rx, c.policy),
    message: (c) => `it is too early to refill this prescription: the last supply was filled on ${c.rx.lastFilledOn}`,
    instead: (c) => `ask again from ${earliestRefillOn(c.rx, c.policy)}`,
  },
];
export const REFILL_ERRORS = REFILL_REFUSALS.map((r) => r.code);

/** Whether a prescription can be refilled today, and when it is not: why, and what to do instead. */
export interface CareRefillStatus {
  allowed: boolean;
  code: string | null;
  reason: string | null;
  instead: string | null;
  earliestOn: string;
}

export function refillStatus(c: RefillContext): CareRefillStatus {
  const earliestOn = earliestRefillOn(c.rx, c.policy);
  const refusal = REFILL_REFUSALS.find((r) => r.applies(c));
  if (!refusal) return { allowed: true, code: null, reason: null, instead: null, earliestOn };
  return { allowed: false, code: refusal.code, reason: refusal.message(c), instead: refusal.instead(c), earliestOn };
}

/** The refusal as one message: the reason, then what to do instead. */
export const refillRefusalMessage = (status: CareRefillStatus): string => `${status.reason}: ${status.instead}`;

/**
 * What a refill costs at a pharmacy, paid at collection: the plan's prescription copay where the pharmacy is in the
 * plan's network, the medication's list price otherwise (no plan, or a pharmacy outside it).
 */
export function refillCost(medication: Pick<CareMedication, "listPrice">, plan: Pick<CarePlan, "id" | "prescriptionCopay"> | null, pharmacy: Pick<CarePharmacy, "networks">): { amount: number; inNetwork: boolean } {
  const inNetwork = plan !== null && pharmacy.networks.includes(plan.id);
  return { amount: inNetwork && plan ? plan.prescriptionCopay : medication.listPrice, inNetwork };
}

/** The first day a refill requested today can be collected: the pharmacy's next open day after today. */
export function refillReadyOn(pharmacy: Pick<CarePharmacy, "hours">, today: string): string {
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i);
    if (pharmacy.hours[weekdayOf(day)]) return day;
  }
  return addDays(today, 1);
}

/** "$8.00 at collection (in network)": how a refill's cost is said. */
export const refillCostText = (cost: { amount: number; inNetwork: boolean }): string => `${dollars(cost.amount)} at collection (${cost.inNetwork ? "in network" : "list price"})`;
