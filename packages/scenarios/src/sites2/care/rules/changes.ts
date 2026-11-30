import { usd } from "../../../cuj-v2/world.js";
import { hoursBefore, minutesUntil } from "../clock.js";
import type { CareAppointment, CareClock, CareFeeKind, CarePolicy } from "../types.js";
import type { CareProblem } from "./booking.js";

/**
 * What an appointment comes to cost when it is cancelled late or missed. A registry of fee rules: what triggers each
 * fee, and how much it is. A fee added (a late arrival, a missed video visit) is an entry added.
 */
export type FeeContext = {
  appointment: Pick<CareAppointment, "date" | "time" | "status">;
  clock: CareClock;
  policy: CarePolicy;
  /** How many appointments this patient has missed before this one. */
  earlierNoShows: number;
};
export type FeeRule = { label: string; applies: (c: FeeContext) => boolean; amount: (c: FeeContext) => number };

export const FEE_RULES: Readonly<Record<CareFeeKind, FeeRule>> = {
  /** Cancelled inside the free-cancellation window, while it has not started. */
  "late-cancellation": {
    label: "Late cancellation fee",
    applies: (c) => c.appointment.status === "booked" && minutesUntil(c.clock, c.appointment.date, c.appointment.time) < c.policy.cancelFreeHours * 60,
    amount: (c) => c.policy.lateCancellationFee,
  },
  /** Missed: the first is let go, every one after it is charged. */
  "no-show": {
    label: "Missed appointment fee",
    applies: (c) => c.appointment.status === "no-show" && c.earlierNoShows >= 1,
    amount: (c) => c.policy.noShowFee,
  },
};

/** The fee of that kind this appointment carries: 0 when its rule does not apply. */
export function feeOf(kind: CareFeeKind, c: FeeContext): number {
  const rule = FEE_RULES[kind];
  return rule.applies(c) ? rule.amount(c) : 0;
}

/** What cancelling an appointment now would do with money. */
export interface CareCancellation {
  /** Whether it is inside the window in which cancelling carries a fee. */
  late: boolean;
  /** The fee cancelling now carries: 0 while it is free. For a prepaid visit, never more than was paid. */
  fee: number;
  /** What is given back of a visit paid when it was booked. */
  refund: number;
  /** What is charged to a card: the fee of a late in-person cancellation, which nothing was prepaid against. */
  charge: number;
  /** The moment until which cancelling is free. */
  freeUntil: string;
}

/**
 * Cancelling is free until `cancelFreeHours` before the start, the boundary included. After that it carries the late
 * fee: kept from what a video visit prepaid (the rest is refunded, and nothing more is asked when less than the fee
 * was paid), charged to a card for an in-person visit.
 */
export function cancellationOf(appointment: Pick<CareAppointment, "date" | "time" | "status" | "cost">, clock: CareClock, policy: CarePolicy): CareCancellation {
  const freeUntil = hoursBefore(appointment.date, appointment.time, policy.cancelFreeHours);
  const fee = feeOf("late-cancellation", { appointment, clock, policy, earlierNoShows: 0 });
  const paid = appointment.cost.paidAtBooking;
  if (fee === 0) return { late: false, fee: 0, refund: paid, charge: 0, freeUntil };
  if (paid > 0) {
    const kept = Math.min(fee, paid);
    return { late: true, fee: kept, refund: usd(paid - kept), charge: 0, freeUntil };
  }
  return { late: true, fee, refund: 0, charge: fee, freeUntil };
}

export const CANCEL_ERRORS = ["NOT_BOOKED", "APPOINTMENT_STARTED", "FEE_NOT_ACCEPTED"] as const;

/** Why an appointment cannot be cancelled as asked, or null. A cancellation that costs something has to be accepted first. */
export function cancelProblem(appointment: Pick<CareAppointment, "date" | "time" | "status" | "cost">, acceptFee: boolean, clock: CareClock, policy: CarePolicy): CareProblem | null {
  if (appointment.status !== "booked") return { code: "NOT_BOOKED", message: `that appointment is ${appointment.status}, so there is nothing to cancel` };
  if (minutesUntil(clock, appointment.date, appointment.time) <= 0) return { code: "APPOINTMENT_STARTED", message: "that appointment has already started" };
  const outcome = cancellationOf(appointment, clock, policy);
  if (outcome.late && !acceptFee) {
    const how = outcome.charge > 0 ? "charged to the card on file" : "kept from what was paid when booking";
    return { code: "FEE_NOT_ACCEPTED", message: `cancelling now carries a late cancellation fee of $${outcome.fee.toFixed(2)}, ${how}: confirm the fee to go ahead` };
  }
  return null;
}
