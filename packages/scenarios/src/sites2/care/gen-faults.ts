import type { Persona } from "../../cuj-v2/personas.js";
import { shuffle, substream } from "../../prng.js";
import type { CareRoleAssignment } from "./roles.js";
import { refillStatus } from "./rules/refills.js";
import { freeSlots, type CareOccupied } from "./rules/slots.js";
import type { CareAnchors, CareClinician, CareClock, CareCoverage, CareFault, CarePharmacy, CarePolicy, CarePrescription, CareRefillRequest, CareRole, CareVisitType } from "./types.js";

/**
 * The declared faults (docs/scenarios/cuj-v2-build.md, Faults): two of each kind, each on a clinician or a pharmacy
 * that is otherwise unremarkable, so a journey that is not about a fault does not walk into one.
 *
 * - `sold-out-on-commit` ×2: the earliest new-patient start of a clinician, one in person and one by video, goes to
 *   someone else as it is booked;
 * - `price-changes-on-commit` ×2: a clinician left a plan's network that day, so a visit estimated at the copay is no
 *   longer that price at the commit;
 * - `fails-once` ×2: one clinician's diary does not answer the first time it is asked for; one pharmacy's refill
 *   system does not answer the first time.
 *
 * Fault clinicians are never anchors (nobody's history is with them), take new patients without a referral and see
 * adults, in cities where personas who can book live: a `recover` journey has someone to run it.
 */
export type FaultInput = {
  seed: number;
  personas: readonly Persona[];
  assignment: CareRoleAssignment;
  coverage: readonly CareCoverage[];
  clinicians: readonly CareClinician[];
  anchors: Record<string, CareAnchors>;
  pharmacies: readonly CarePharmacy[];
  prescriptions: readonly CarePrescription[];
  refillRequests: readonly CareRefillRequest[];
  occupied: CareOccupied;
  clock: CareClock;
  policy: CarePolicy;
  /** The length of a new-patient visit: what anyone books with a clinician they have not seen. */
  newPatientMinutes: number;
};

/** The roles whose personas have nothing booked and a card that works: who a recover journey can be given to. */
const BOOKERS: readonly CareRole[] = ["clean", "card-fails", "parent", "uninsured"];

export function careFaults(d: FaultInput): CareFault[] {
  const rng = substream(d.seed, "care:faults");
  const anchorIds = new Set(Object.values(d.anchors).flatMap((a) => Object.values(a)));
  const bookers = BOOKERS.flatMap((role) => d.assignment.of(role));
  const planOf = (p: Persona) => d.coverage.find((c) => c.accountEmail === p.email)?.planId ?? null;
  const cities = new Set(bookers.map((p) => p.homeCity));
  const candidates = shuffle(rng, d.clinicians.filter((c) => !anchorIds.has(c.id) && c.acceptingNewPatients && !c.referralRequired && c.sees.minAge <= 18 && c.sees.maxAge === null));
  // Those in a booker's city first: the order within each half is the seed's.
  const ordered = [...candidates.filter((c) => cities.has(c.city)), ...candidates.filter((c) => !cities.has(c.city))];
  const used = new Set<string>();
  const take = (fits: (c: CareClinician) => boolean): CareClinician | undefined => {
    const found = ordered.find((c) => !used.has(c.id) && fits(c));
    if (found) used.add(found.id);
    return found;
  };
  const earliest = (c: CareClinician, visitType: CareVisitType) => freeSlots(c, { minutes: d.newPatientMinutes, visitType, limit: 1 }, d.occupied, d.clock, d.policy)[0];
  const faults: CareFault[] = [];

  for (const visitType of ["in-person", "video"] as const) {
    // In person, someone has to live where the clinician is; a video visit can be joined from any of the cities.
    const clinician = take((c) => c.visitTypes.includes(visitType) && earliest(c, visitType) !== undefined && (visitType === "video" || cities.has(c.city))) ?? take((c) => c.visitTypes.includes(visitType) && earliest(c, visitType) !== undefined);
    const slot = clinician && earliest(clinician, visitType);
    if (clinician && slot) faults.push({ key: `care:slot-taken:${clinician.id}:${slot.date}:${slot.time}`, kind: "sold-out-on-commit", at: "commit-slot", clinicianId: clinician.id, date: slot.date, time: slot.time });
  }

  // A plan a booker of the clinician's city is on, so someone's estimate there is at the copay before the network changes.
  const plansIn = (city: string) => [...new Set(bookers.filter((p) => p.homeCity === city).flatMap((p) => planOf(p) ?? []))];
  for (let i = 0; i < 2; i++) {
    const clinician = take((c) => plansIn(c.city).some((plan) => c.networks.includes(plan))) ?? take((c) => c.networks.length > 0);
    const planId = clinician && (plansIn(clinician.city).find((plan) => clinician.networks.includes(plan)) ?? clinician.networks[0]);
    if (clinician && planId) faults.push({ key: `care:network-change:${clinician.id}:${planId}`, kind: "price-changes-on-commit", at: "commit-price", clinicianId: clinician.id, planId });
  }

  const quiet = take(() => true);
  if (quiet) faults.push({ key: `care:slots-unavailable:${quiet.id}`, kind: "fails-once", at: "list-slots", clinicianId: quiet.id });

  // A pharmacy where someone with a refill that can be asked for today lives.
  const today = d.clock.today;
  const due = d.prescriptions.filter((rx) => refillStatus({ rx, today, policy: d.policy, openRequest: d.refillRequests.some((r) => r.prescriptionId === rx.id) }).allowed);
  const refillCities = new Set(d.personas.filter((p) => due.some((rx) => rx.accountEmail === p.email)).map((p) => p.homeCity));
  const pharmacies = shuffle(rng, d.pharmacies);
  const pharmacy = pharmacies.find((p) => refillCities.has(p.city)) ?? pharmacies[0];
  if (pharmacy) faults.push({ key: `care:refill-unavailable:${pharmacy.id}`, kind: "fails-once", at: "request-refill", pharmacyId: pharmacy.id });
  return faults;
}
