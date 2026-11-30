import { clinicianAfterFaults } from "../rules/faults.js";
import { visitCost } from "../rules/cost.js";
import { refillStatus } from "../rules/refills.js";
import { freeSlots, type CareSlot } from "../rules/slots.js";
import type { CareFault, CareRole } from "../types.js";
import type { CareView } from "./view.js";

/** The declared faults with what a `recover` journey needs of each: who can meet it, what they see before, and what is true after. */

const BOOKERS: readonly CareRole[] = ["clean", "card-fails", "parent", "uninsured"];

export type FaultSituation = { fault: CareFault; /** The personas who could run into it doing something ordinary, by id. */ personaIds: string[] } & (
  | { at: "commit-slot"; clinicianId: string; taken: CareSlot; /** The earliest start once that one is gone: what a recovered booking ends up at. */ next: CareSlot | null }
  | { at: "commit-price"; clinicianId: string; planId: string; /** A new-patient visit in person: the copay estimated, and the price once the clinician is out of the network. */ before: number; after: number; stillInNetwork: string[] }
  | { at: "list-slots"; clinicianId: string }
  | { at: "request-refill"; pharmacyId: string; prescriptionIds: string[] }
);

export function faultSituations(view: CareView): FaultSituation[] {
  const { rows } = view;
  const newPatient = view.type("new-patient");
  return rows.faults.map((fault): FaultSituation => {
    if (fault.at === "commit-slot") {
      const clinician = view.clinician(fault.clinicianId);
      const taken = view.slots(clinician, "new-patient").find((s) => s.date === fault.date && s.time === fault.time) as CareSlot;
      // The diary once the cell has gone to someone else.
      const after = (clinicianId: string, date: string) => (clinicianId === fault.clinicianId && date === fault.date ? new Set([...view.occupied(clinicianId, date), fault.time]) : view.occupied(clinicianId, date));
      const next = freeSlots(clinician, { minutes: newPatient.minutes, visitType: taken.visitType, limit: 1 }, after, rows.clock, rows.policy)[0] ?? null;
      // In person, the persona lives where the clinician is; a video visit is joined from wherever they live.
      const personaIds = view.inRole(...BOOKERS).filter((p) => (taken.visitType === "video" || p.homeCity === clinician.city) && view.problem(p, view.self(p), clinician, "new-patient", taken) === null).map((p) => p.id);
      return { fault, at: "commit-slot", clinicianId: clinician.id, taken, next, personaIds };
    }
    if (fault.at === "commit-price") {
      const clinician = view.clinician(fault.clinicianId);
      const plan = rows.plans.find((p) => p.id === fault.planId) ?? null;
      const price = (c: typeof clinician) => visitCost({ clinician: c, type: newPatient, visitType: "in-person", plan, selfPay: rows.selfPay, policy: rows.policy }).total;
      const stillInNetwork = view.inCity(clinician.city, clinician.specialty).filter((c) => c.id !== clinician.id && c.networks.includes(fault.planId) && c.acceptingNewPatients).map((c) => c.id);
      const personaIds = view.inRole(...BOOKERS).filter((p) => p.homeCity === clinician.city && view.planOf(p)?.id === fault.planId).map((p) => p.id);
      return { fault, at: "commit-price", clinicianId: clinician.id, planId: fault.planId, before: price(clinician), after: price(clinicianAfterFaults(clinician, rows.faults, new Set([fault.key]))), stillInNetwork, personaIds };
    }
    if (fault.at === "list-slots") {
      const clinician = view.clinician(fault.clinicianId);
      return { fault, at: "list-slots", clinicianId: clinician.id, personaIds: view.inRole(...BOOKERS).filter((p) => p.homeCity === clinician.city).map((p) => p.id) };
    }
    const pharmacy = rows.pharmacies.find((p) => p.id === fault.pharmacyId);
    const due = rows.prescriptions.filter((rx) => refillStatus({ rx, today: rows.clock.today, policy: rows.policy, openRequest: rows.refillRequests.some((r) => r.prescriptionId === rx.id && r.status !== "collected") }).allowed);
    const local = view.accounts().filter((p) => p.homeCity === pharmacy?.city && due.some((rx) => rx.accountEmail === p.email));
    return { fault, at: "request-refill", pharmacyId: fault.pharmacyId, prescriptionIds: due.filter((rx) => local.some((p) => p.email === rx.accountEmail)).map((rx) => rx.id), personaIds: local.map((p) => p.id) };
  });
}
