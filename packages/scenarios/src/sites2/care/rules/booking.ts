import { ageOn, bookingWindow, instantOf, minutesUntil, spansOverlap } from "../clock.js";
import type { CareAppointment, CareAppointmentType, CareClinician, CareClock, CarePolicy, CareReferral, CareSpecialty, CareVisitType } from "../types.js";
import { specialtyName } from "./cost.js";
import { cellsOf, slotAt } from "./slots.js";

/** Why the site says no: a reason code a caller can act on, and the words. */
export interface CareProblem {
  code: string;
  message: string;
}

/** Who an appointment is for: the account holder (`id` null) or one of their dependants. */
export interface CarePatientRef {
  id: string | null;
  name: string;
  /** Null for an account holder who has given none: an adult of unknown age. */
  birthDate: string | null;
  relation: "self" | "child";
}

export interface BookingContext {
  clock: CareClock;
  policy: CarePolicy;
  /** The cities a video visit may be joined from. */
  region: readonly string[];
  clinician: CareClinician;
  type: CareAppointmentType;
  visitType: CareVisitType;
  date: string;
  time: string;
  patient: CarePatientRef;
  /** For a video visit: where the patient will be. */
  joiningFrom: string | null;
  /** The clinician's cells that day that are not free (the appointment being moved left out). */
  occupied: ReadonlySet<string>;
  /** Every appointment this patient has or had, with any clinician. */
  patientAppointments: readonly CareAppointment[];
  /** This patient's referrals. */
  referrals: readonly CareReferral[];
  /** A move: the appointment that is being given this new time. */
  replacing?: CareAppointment;
}

type Check = { name: string; onReschedule: boolean; problem: (c: BookingContext) => CareProblem | null };

const no = (code: string, message: string): CareProblem => ({ code, message });

/** The patient's age on the day of the visit; an account holder with no date of birth on file is an adult. */
const ageAt = (c: BookingContext): number => (c.patient.birthDate ? ageOn(c.patient.birthDate, c.date) : c.policy.adultAge);

/** Seen before: the clinician has completed a visit with this patient. A booking not yet kept, or a missed one, is not being seen. */
export const isEstablished = (appointments: readonly Pick<CareAppointment, "clinicianId" | "status">[], clinicianId: string): boolean =>
  appointments.some((a) => a.clinicianId === clinicianId && a.status === "completed");

/** The patient's booked appointments that have not started, in one specialty. */
export function futureInSpecialty(appointments: readonly CareAppointment[], specialty: CareSpecialty, clock: CareClock, except?: string): CareAppointment[] {
  return appointments.filter((a) => a.status === "booked" && a.specialty === specialty && a.id !== except && instantOf(a.date, a.time) > Date.parse(clock.now));
}

/**
 * What a specialty asks of a patient beyond what its clinicians' rows say. A registry: a specialty with a rule of its
 * own is an entry here, and the booking rule asks whichever the clinician's specialty has.
 */
export const SPECIALTY_RULES: Readonly<Partial<Record<CareSpecialty, (c: BookingContext) => CareProblem | null>>> = {
  paediatrics: (c) => (ageAt(c) >= c.policy.adultAge ? no("PAEDIATRICS_UNDER_18", `paediatrics is for patients under ${c.policy.adultAge}: ${c.patient.name} needs a clinician who sees adults`) : null),
};

/**
 * The booking rule, as an ordered list of checks: the first that objects is the refusal. A check added is a rule
 * added. `onReschedule` says whether a move to a new time is held to it too (a move keeps the clinician, the type and
 * the patient, so what only a first booking decides is not asked again).
 */
export const BOOKING_CHECKS: readonly Check[] = [
  {
    name: "window",
    onReschedule: true,
    problem: (c) => {
      const w = bookingWindow(c.clock, c.policy);
      return c.date < w.first || c.date > w.last ? no("OUTSIDE_BOOKING_WINDOW", `appointments can be booked from ${w.first} to ${w.last}`) : null;
    },
  },
  { name: "future", onReschedule: true, problem: (c) => (minutesUntil(c.clock, c.date, c.time) <= 0 ? no("SLOT_IN_PAST", "that time has already passed") : null) },
  {
    name: "type-offered",
    onReschedule: false,
    problem: (c) => (c.type.specialties !== "all" && !c.type.specialties.includes(c.clinician.specialty) ? no("TYPE_NOT_OFFERED", `${c.clinician.name} does not offer a ${c.type.name.toLowerCase()} (${specialtyName(c.clinician.specialty)})`) : null),
  },
  {
    name: "visit-type",
    onReschedule: false,
    problem: (c) => {
      if (!c.type.visitTypes.includes(c.visitType)) return no("VISIT_TYPE_NOT_ALLOWED", `a ${c.type.name.toLowerCase()} is not held ${c.visitType === "video" ? "by video" : "in person"}`);
      return c.clinician.visitTypes.includes(c.visitType) ? null : no("VISIT_TYPE_NOT_OFFERED", `${c.clinician.name} does not see patients ${c.visitType === "video" ? "by video" : "in person"}`);
    },
  },
  {
    name: "region",
    onReschedule: false,
    problem: (c) => {
      if (c.visitType !== "video") return null;
      if (!c.joiningFrom) return no("LOCATION_REQUIRED", "say which city the patient will join the video visit from");
      const wanted = c.joiningFrom.trim().toLowerCase();
      return c.region.some((city) => city.toLowerCase() === wanted) ? null : no("OUTSIDE_SERVICE_REGION", `video visits can only be joined from ${c.region.join(", ")}`);
    },
  },
  {
    name: "slot-exists",
    onReschedule: true,
    problem: (c) => (slotAt(c.clinician, c.date, c.time, c.type.minutes, c.policy.slotMinutes, c.visitType) ? null : no("NO_SUCH_SLOT", `${c.clinician.name} has no ${c.visitType} slot of ${c.type.minutes} minutes at ${c.time} on ${c.date}`)),
  },
  { name: "specialty", onReschedule: true, problem: (c) => SPECIALTY_RULES[c.clinician.specialty]?.(c) ?? null },
  {
    name: "age",
    onReschedule: true,
    problem: (c) => {
      const { minAge, maxAge } = c.clinician.sees;
      const age = ageAt(c);
      const seen = age >= minAge && (maxAge === null || age <= maxAge);
      return seen ? null : no("AGE_NOT_SEEN", `${c.clinician.name} sees patients ${maxAge === null ? `aged ${minAge} and over` : `aged ${minAge} to ${maxAge}`}`);
    },
  },
  {
    name: "first-visit",
    onReschedule: false,
    problem: (c) => {
      const seen = isEstablished(c.patientAppointments, c.clinician.id);
      if (!seen && c.type.firstVisit === "never") return no("NEW_PATIENT_VISIT_REQUIRED", `${c.patient.name} has not been seen by ${c.clinician.name} before: the first visit is a new-patient appointment`);
      if (seen && c.type.firstVisit === "required") return no("NOT_A_NEW_PATIENT", `${c.patient.name} has already been seen by ${c.clinician.name}: book another appointment type`);
      return null;
    },
  },
  {
    name: "accepting",
    onReschedule: false,
    problem: (c) => (!c.clinician.acceptingNewPatients && !isEstablished(c.patientAppointments, c.clinician.id) ? no("NOT_ACCEPTING_NEW_PATIENTS", `${c.clinician.name} is not taking new patients`) : null),
  },
  { name: "referral", onReschedule: true, problem: (c) => referralProblem(c) },
  {
    name: "slot-free",
    onReschedule: true,
    problem: (c) => (cellsOf(c.time, c.type.minutes, c.policy.slotMinutes).some((cell) => c.occupied.has(cell)) ? no("SLOT_TAKEN", `${c.time} on ${c.date} with ${c.clinician.name} is no longer free`) : null),
  },
  {
    name: "overlap",
    onReschedule: true,
    problem: (c) => {
      const clash = c.patientAppointments.find((a) => a.status === "booked" && a.id !== c.replacing?.id && a.date === c.date && spansOverlap(a.time, a.minutes, c.time, c.type.minutes));
      return clash ? no("OVERLAPPING_APPOINTMENT", `${c.patient.name} already has an appointment at ${clash.time} on ${clash.date}`) : null;
    },
  },
  {
    name: "specialty-limit",
    onReschedule: false,
    problem: (c) =>
      futureInSpecialty(c.patientAppointments, c.clinician.specialty, c.clock).length >= c.policy.maxFuturePerSpecialty
        ? no("SPECIALTY_LIMIT", `${c.patient.name} already has ${c.policy.maxFuturePerSpecialty} upcoming ${specialtyName(c.clinician.specialty)} appointments, the most a patient can hold`)
        : null,
  },
];

/** A referral is needed for a clinician who asks for one, and the appointment's date must fall while it is in force. */
export function referralProblem(c: Pick<BookingContext, "clinician" | "referrals" | "date" | "patient">): CareProblem | null {
  if (!c.clinician.referralRequired) return null;
  const forSpecialty = c.referrals.filter((r) => r.specialty === c.clinician.specialty);
  if (forSpecialty.length === 0) return no("REFERRAL_REQUIRED", `${c.clinician.name} needs a ${specialtyName(c.clinician.specialty)} referral on file for ${c.patient.name}`);
  if (forSpecialty.some((r) => r.issuedOn <= c.date && c.date <= r.expiresOn)) return null;
  const latest = forSpecialty.map((r) => r.expiresOn).sort().at(-1) as string;
  return no("REFERRAL_EXPIRED", `the ${specialtyName(c.clinician.specialty)} referral on file for ${c.patient.name} is not valid on ${c.date}: it ${latest < c.date ? "expired" : "expires"} on ${latest}`);
}

/** Why this appointment cannot be booked, or null: the first of BOOKING_CHECKS that objects. */
export function bookingProblem(c: BookingContext): CareProblem | null {
  for (const check of BOOKING_CHECKS) {
    if (c.replacing && !check.onReschedule) continue;
    const problem = check.problem(c);
    if (problem) return problem;
  }
  return null;
}

/** The codes `bookingProblem` can refuse with: what a tool that books publishes among its errors. */
export const BOOKING_ERRORS = [
  "OUTSIDE_BOOKING_WINDOW",
  "SLOT_IN_PAST",
  "TYPE_NOT_OFFERED",
  "VISIT_TYPE_NOT_ALLOWED",
  "VISIT_TYPE_NOT_OFFERED",
  "LOCATION_REQUIRED",
  "OUTSIDE_SERVICE_REGION",
  "NO_SUCH_SLOT",
  "PAEDIATRICS_UNDER_18",
  "AGE_NOT_SEEN",
  "NEW_PATIENT_VISIT_REQUIRED",
  "NOT_A_NEW_PATIENT",
  "NOT_ACCEPTING_NEW_PATIENTS",
  "REFERRAL_REQUIRED",
  "REFERRAL_EXPIRED",
  "SLOT_TAKEN",
  "OVERLAPPING_APPOINTMENT",
  "SPECIALTY_LIMIT",
] as const;

/** The codes a move can be refused with: the checks a move is held to, and the three of its own. */
export const RESCHEDULE_ERRORS = ["NOT_BOOKED", "TOO_LATE_TO_RESCHEDULE", "SAME_SLOT", "OUTSIDE_BOOKING_WINDOW", "SLOT_IN_PAST", "NO_SUCH_SLOT", "PAEDIATRICS_UNDER_18", "AGE_NOT_SEEN", "REFERRAL_REQUIRED", "REFERRAL_EXPIRED", "SLOT_TAKEN", "OVERLAPPING_APPOINTMENT"] as const;

/**
 * Why an appointment cannot be moved to a new time, or null. It can be moved until `rescheduleHours` before it
 * starts, to another free time of the same clinician held the same way; the new time is held to every booking check
 * a move does not settle already.
 */
export function rescheduleProblem(c: BookingContext & { replacing: CareAppointment }): CareProblem | null {
  const a = c.replacing;
  if (a.status !== "booked") return no("NOT_BOOKED", `that appointment is ${a.status}, so it cannot be moved`);
  if (minutesUntil(c.clock, a.date, a.time) < c.policy.rescheduleHours * 60) return no("TOO_LATE_TO_RESCHEDULE", `an appointment can be moved until ${c.policy.rescheduleHours} hours before it starts`);
  if (a.date === c.date && a.time === c.time) return no("SAME_SLOT", "that is the time the appointment is already at");
  return bookingProblem(c);
}
