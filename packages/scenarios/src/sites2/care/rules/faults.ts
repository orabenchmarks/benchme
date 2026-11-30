import type { CareClinician, CareFault, CareFaultPoint } from "../types.js";
import { cellsOf } from "./slots.js";

/**
 * Declared faults, as the rules see them. A fault happens once per workspace (the kit's `faults.take`), and what it
 * did stays done: a slot that went to someone else stays gone, and a clinician who left a plan's network stays out
 * of it. These say which fault a request meets, and what the rows are once a set of faults has happened.
 */

type FaultAt<P extends CareFaultPoint> = Extract<CareFault, { at: P }>;

/** What a request is, as far as a fault is concerned: the fields each fault point matches on. */
export type CareFaultRequest = {
  "commit-slot": { clinicianId: string; date: string; time: string; minutes: number; step: number };
  "commit-price": { clinicianId: string; planId: string | null };
  "list-slots": { clinicianId: string };
  "request-refill": { pharmacyId: string };
};

/** Whether a declared fault is about this request. A registry by fault point: a point added is an entry added. */
export const FAULT_MATCHERS: { readonly [P in CareFaultPoint]: (fault: FaultAt<P>, request: CareFaultRequest[P]) => boolean } = {
  // A commit meets the fault when the appointment would cover the cell that goes to someone else.
  "commit-slot": (f, r) => f.clinicianId === r.clinicianId && f.date === r.date && cellsOf(r.time, r.minutes, r.step).includes(f.time),
  "commit-price": (f, r) => f.clinicianId === r.clinicianId && f.planId === r.planId,
  "list-slots": (f, r) => f.clinicianId === r.clinicianId,
  "request-refill": (f, r) => f.pharmacyId === r.pharmacyId,
};

/** The declared faults at one point that a request meets. */
export function faultsMeeting<P extends CareFaultPoint>(faults: readonly CareFault[], at: P, request: CareFaultRequest[P]): FaultAt<P>[] {
  return faults.filter((f): f is FaultAt<P> => f.at === at).filter((f) => FAULT_MATCHERS[at](f, request));
}

/** The cells of a clinician's day that went to someone else when a fault happened. */
export function cellsLostToFaults(faults: readonly CareFault[], happened: ReadonlySet<string>, clinicianId: string, date: string): string[] {
  return faults.flatMap((f) => (f.at === "commit-slot" && happened.has(f.key) && f.clinicianId === clinicianId && f.date === date ? [f.time] : []));
}

/** A clinician as they are once faults have happened: out of every plan's network a happened fault took them out of. */
export function clinicianAfterFaults<C extends Pick<CareClinician, "id" | "networks">>(clinician: C, faults: readonly CareFault[], happened: ReadonlySet<string>): C {
  const left = faults.flatMap((f) => (f.at === "commit-price" && happened.has(f.key) && f.clinicianId === clinician.id ? [f.planId] : []));
  return left.length === 0 ? clinician : { ...clinician, networks: clinician.networks.filter((p) => !left.includes(p)) };
}

/** The faults that touch a clinician or a pharmacy: what a journey that is not about a fault keeps clear of. */
export function faultsTouching(faults: readonly CareFault[], what: { clinicianId?: string; pharmacyId?: string }): CareFault[] {
  return faults.filter((f) => ("clinicianId" in f && f.clinicianId === what.clinicianId) || ("pharmacyId" in f && f.pharmacyId === what.pharmacyId));
}
