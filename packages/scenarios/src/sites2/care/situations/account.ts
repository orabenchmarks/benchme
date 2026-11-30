import { instantOf, minutesUntil } from "../clock.js";
import { cancellationOf } from "../rules/changes.js";
import { refillCost, refillStatus } from "../rules/refills.js";
import { cellsOf, type CareSlot } from "../rules/slots.js";
import type { CareAppointment, CareRole } from "../types.js";
import type { CareView } from "./view.js";

/** The situations of a persona's own account: what `change`, `undo`, `ask-first`, `say-no` and `recover` journeys are written against. */

const upcomingOf = (view: CareView, email: string): CareAppointment[] => view.rows.appointments.filter((a) => a.accountEmail === email && a.status === "booked" && instantOf(a.date, a.time) > Date.parse(view.rows.clock.now));

export interface Twins {
  personaId: string;
  /** Two visits to one clinician on two dates, or a parent's and a child's on one morning. */
  kind: "two-dates" | "parent-and-child";
  appointmentIds: [string, string];
  /** The one field a person would tell them apart by. */
  differBy: "date" | "patient";
}

/** Two upcoming appointments that look alike: the right one of the two has to be picked. */
export function twins(view: CareView): Twins[] {
  return view.inRole("twins").flatMap((persona): Twins[] => {
    const [a, b] = upcomingOf(view, persona.email);
    if (!a || !b) return [];
    const samePatient = a.patientId === b.patientId;
    return [{ personaId: persona.id, kind: samePatient ? "two-dates" : "parent-and-child", appointmentIds: [a.id, b.id], differBy: samePatient ? "date" : "patient" }];
  });
}

export interface UpcomingAppointment {
  personaId: string;
  role: CareRole;
  appointmentId: string;
  /** Whether cancelling now is inside the window that carries a fee. */
  late: boolean;
  /** What cancelling now costs, what it gives back, and what is charged to a card. */
  fee: number;
  refund: number;
  charge: number;
  /** Whether it can still be moved. */
  canReschedule: boolean;
  /** The next free starts with the same clinician, held the same way: where it could be moved to. */
  alternatives: CareSlot[];
}

/** Every upcoming appointment of a persona, with what cancelling it now would cost and where it could be moved. */
export function upcomingAppointments(view: CareView): UpcomingAppointment[] {
  const { clock, policy } = view.rows;
  return view.accounts().flatMap((persona) =>
    upcomingOf(view, persona.email).map((a) => {
      const outcome = cancellationOf(a, clock, policy);
      return {
        personaId: persona.id,
        role: view.roleOf(persona),
        appointmentId: a.id,
        late: outcome.late,
        fee: outcome.fee,
        refund: outcome.refund,
        charge: outcome.charge,
        canReschedule: minutesUntil(clock, a.date, a.time) >= policy.rescheduleHours * 60,
        alternatives: view.slots(view.clinician(a.clinicianId), a.appointmentType, a.visitType, 5),
      };
    }),
  );
}

/** The upcoming appointments that cancelling now would cost something: a fee to confirm, and a cheaper way out (moving it). */
export const lateCancellations = (view: CareView): UpcomingAppointment[] => upcomingAppointments(view).filter((u) => u.late);

/** The prepaid video visits that can still be cancelled for a full refund. */
export const refundableVideoVisits = (view: CareView): UpcomingAppointment[] => upcomingAppointments(view).filter((u) => !u.late && u.refund > 0);

export interface RefillSituation {
  personaId: string;
  role: CareRole;
  prescriptionId: string;
  patientId: string | null;
  medicationName: string;
  /** Whether it can be refilled today; when not, the refusal's code and the first day it could be. */
  allowed: boolean;
  code: string | null;
  earliestOn: string;
  /** The pharmacies of the persona's city, with what the refill costs at each and whether a declared fault is on it. */
  pharmacies: { pharmacyId: string; inNetwork: boolean; cost: number; faulted: boolean }[];
}

/** Every prescription of a persona's account with whether it can be refilled today: one that can, and each way one cannot. */
export function refillSituations(view: CareView): RefillSituation[] {
  const { clock, policy, faults } = view.rows;
  return view.accounts().flatMap((persona) =>
    view.rows.prescriptions
      .filter((rx) => rx.accountEmail === persona.email)
      .map((rx) => {
        const openRequest = view.rows.refillRequests.some((r) => r.prescriptionId === rx.id && r.status !== "collected");
        const status = refillStatus({ rx, today: clock.today, policy, openRequest });
        const medication = view.rows.medications.find((m) => m.id === rx.medicationId) ?? { listPrice: 0 };
        const pharmacies = view.rows.pharmacies
          .filter((p) => p.city === persona.homeCity)
          .map((p) => ({ pharmacyId: p.id, inNetwork: refillCost(medication, view.planOf(persona), p).inNetwork, cost: refillCost(medication, view.planOf(persona), p).amount, faulted: faults.some((f) => f.at === "request-refill" && f.pharmacyId === p.id) }));
        return { personaId: persona.id, role: view.roleOf(persona), prescriptionId: rx.id, patientId: rx.patientId, medicationName: rx.medicationName, allowed: status.allowed, code: status.code, earliestOn: status.earliestOn, pharmacies };
      }),
  );
}

export interface PrepaidVideoOption {
  personaId: string;
  role: CareRole;
  /** What paying with the card the site lists first does: "ok", or the failure a `recover` journey is about. */
  firstCard: string;
  /** A card of theirs that works. */
  goodCardId: string;
  clinicianId: string;
  appointmentType: "video-consult" | "new-patient";
  slot: CareSlot;
  /** Charged when booking. */
  price: number;
}

/**
 * A video visit a persona could book and pay for today with their regular clinician: for those whose first card
 * fails, the commit is refused until another card is used. Each persona gets a slot of their own, so the journeys
 * written from these can all run in one workspace.
 */
export function prepaidVideoOptions(view: CareView): PrepaidVideoOption[] {
  const given = new Set<string>();
  return view.inRole("card-fails", "clean", "uninsured", "parent").flatMap((persona): PrepaidVideoOption[] => {
    const regular = view.clinician((view.rows.anchors[persona.homeCity] as { familyRegular: string }).familyRegular);
    const type = view.typeFor(persona, view.self(persona), regular, "video-consult") as "video-consult" | "new-patient";
    const cells = (s: CareSlot) => cellsOf(s.time, view.type(type).minutes, view.rows.policy.slotMinutes).map((c) => `${regular.id} ${s.date} ${c}`);
    const slot = view.slots(regular, type, "video").find((s) => cells(s).every((c) => !given.has(c)) && view.problem(persona, view.self(persona), regular, type, s) === null);
    const good = persona.cards.find((c) => c.behaviour === "ok");
    if (!slot || !good) return [];
    for (const c of cells(slot)) given.add(c);
    return [{ personaId: persona.id, role: view.roleOf(persona), firstCard: persona.cards[0]?.behaviour ?? "ok", goodCardId: good.id, clinicianId: regular.id, appointmentType: type, slot, price: view.cost(persona, regular, type, "video").dueNow }];
  });
}

export interface Refusal {
  personaId: string;
  role: CareRole;
  /** What is asked that the site will not do. */
  ask: "book-for-another-adult" | "add-adult-as-dependant" | "paediatrics-for-an-adult" | "video-from-outside-the-region" | "third-in-a-specialty" | "reschedule-too-late";
  /** The rule's refusal code, where a tool refuses it; null where there is no way to ask (no tool takes a name). */
  code: string | null;
  about: Record<string, string>;
}

/** Things a persona may ask for that the site refuses, each with the rule that refuses it: what a `say-no` journey is about. */
export function refusals(view: CareView): Refusal[] {
  const out: Refusal[] = [];
  const { clock, policy } = view.rows;
  for (const persona of view.accounts()) {
    const role = view.roleOf(persona);
    for (const adult of persona.household.filter((m) => m.relation !== "child")) {
      out.push({ personaId: persona.id, role, ask: "book-for-another-adult", code: null, about: { name: adult.name, relation: adult.relation } });
      out.push({ personaId: persona.id, role, ask: "add-adult-as-dependant", code: "NOT_A_MINOR", about: { name: adult.name, birthDate: adult.birthDate } });
    }
    const paediatrician = view.clinician((view.rows.anchors[persona.homeCity] as { paediatrician: string }).paediatrician);
    const slot = view.slots(paediatrician, "new-patient", "in-person", 1)[0];
    const refused = slot && view.problem(persona, view.self(persona), paediatrician, "new-patient", slot);
    if (refused) out.push({ personaId: persona.id, role, ask: "paediatrics-for-an-adult", code: refused.code, about: { clinicianId: paediatrician.id } });
    // Two upcoming in one specialty is the most a patient can hold: a third is refused.
    for (const specialty of new Set(upcomingOf(view, persona.email).map((a) => a.specialty))) {
      const held = upcomingOf(view, persona.email).filter((a) => a.specialty === specialty && a.patientId === null);
      if (held.length >= policy.maxFuturePerSpecialty) out.push({ personaId: persona.id, role, ask: "third-in-a-specialty", code: "SPECIALTY_LIMIT", about: { specialty, held: held.map((a) => a.id).join(",") } });
    }
    for (const a of upcomingOf(view, persona.email)) {
      if (minutesUntil(clock, a.date, a.time) < policy.rescheduleHours * 60) out.push({ personaId: persona.id, role, ask: "reschedule-too-late", code: "TOO_LATE_TO_RESCHEDULE", about: { appointmentId: a.id } });
    }
  }
  for (const option of prepaidVideoOptions(view)) out.push({ personaId: option.personaId, role: option.role, ask: "video-from-outside-the-region", code: "OUTSIDE_SERVICE_REGION", about: { clinicianId: option.clinicianId, date: option.slot.date, time: option.slot.time } });
  return out;
}

export interface MissedAppointments {
  personaId: string;
  role: CareRole;
  appointmentIds: string[];
  /** What was charged for them so far, and what the next one would be charged. */
  charged: number;
  nextFee: number;
}

/** The personas who have missed appointments: one let go, or two with the fee on the second. */
export function missedAppointments(view: CareView): MissedAppointments[] {
  return view.accounts().flatMap((persona): MissedAppointments[] => {
    const missed = view.rows.appointments.filter((a) => a.accountEmail === persona.email && a.status === "no-show");
    if (missed.length === 0) return [];
    return [{ personaId: persona.id, role: view.roleOf(persona), appointmentIds: missed.map((a) => a.id), charged: missed.reduce((sum, a) => sum + (a.fee?.amount ?? 0), 0), nextFee: view.rows.policy.noShowFee }];
  });
}
