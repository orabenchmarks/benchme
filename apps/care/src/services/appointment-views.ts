import { careRules, type CareAppointment, type CareAppointmentTypeId, type CareClinic, type CareClinician, type CareCost, type CareVisitType } from "@benchme/scenarios";
import type { SiteDoc } from "../db/catalog-store.js";

/** What an estimate fixed, kept in the quote: everything booking needs, so it works nothing out again. */
export type VisitQuote = {
  clinicianId: string;
  date: string;
  time: string;
  appointmentType: CareAppointmentTypeId;
  visitType: CareVisitType;
  /** The dependant the visit is for; null for the account holder. */
  patientId: string | null;
  joiningFrom: string | null;
  cost: CareCost;
};

/** The terms a visit is booked on, as moments and amounts: when cancelling stops being free, what it costs after, until when it can be moved. */
export type VisitTerms = { freeCancellationUntil: string; lateCancellationFee: number; rescheduleUntil: string };

export type EstimateView = {
  quoteId: string;
  expiresAt: string;
  clinician: { id: string; name: string; specialty: CareClinician["specialty"] };
  patient: { id: string | null; name: string };
  appointmentType: CareAppointmentTypeId;
  visitType: CareVisitType;
  date: string;
  time: string;
  endTime: string;
  clinic: { id: string; name: string } | null;
  joiningFrom: string | null;
  coverage: CareCost["coverage"];
  plan: { id: string; name: string } | null;
  items: careRules.CareCostLine[];
  total: number;
  /** Charged when the appointment is booked: needs a payment. */
  dueNow: number;
  /** Paid at the clinic on the day. */
  dueAtVisit: number;
  terms: VisitTerms;
};

/** What one appointment type would cost an account with one clinician, held one way: a guide, not a quote. */
export type PriceGuideLine = {
  appointmentType: CareAppointmentTypeId;
  name: string;
  minutes: number;
  visitType: CareVisitType;
  coverage: CareCost["coverage"];
  plan: { id: string; name: string } | null;
  items: careRules.CareCostLine[];
  total: number;
  dueNow: number;
  dueAtVisit: number;
};

/**
 * An appointment as every door answers it: the row (the field names a validator reads), and beside it what a person
 * reads with it: the names, when it ends, and, while it is still to come, what cancelling it now would do and until
 * when it can be moved.
 */
export type AppointmentView = CareAppointment & {
  endTime: string;
  clinicianName: string;
  clinicName: string | null;
  /** Null once it is no longer booked or has started. */
  cancellation: careRules.CareCancellation | null;
  rescheduleUntil: string | null;
  canReschedule: boolean;
};

export const termsOf = (site: SiteDoc, date: string, time: string): VisitTerms => ({
  freeCancellationUntil: careRules.hoursBefore(date, time, site.policy.cancelFreeHours),
  lateCancellationFee: site.policy.lateCancellationFee,
  rescheduleUntil: careRules.hoursBefore(date, time, site.policy.rescheduleHours),
});

/** The view of an appointment, from its row and the catalogue's names. */
export function appointmentView(site: SiteDoc, a: CareAppointment, clinicians: ReadonlyMap<string, CareClinician>, clinics: ReadonlyMap<string, CareClinic>): AppointmentView {
  const ahead = a.status === "booked" && careRules.minutesUntil(site.clock, a.date, a.time) > 0;
  return {
    ...a,
    endTime: careRules.addMinutes(a.time, a.minutes),
    clinicianName: clinicians.get(a.clinicianId)?.name ?? a.clinicianId,
    clinicName: a.clinicId ? (clinics.get(a.clinicId)?.name ?? null) : null,
    cancellation: ahead ? careRules.cancellationOf(a, site.clock, site.policy) : null,
    rescheduleUntil: ahead ? careRules.hoursBefore(a.date, a.time, site.policy.rescheduleHours) : null,
    canReschedule: ahead && careRules.minutesUntil(site.clock, a.date, a.time) >= site.policy.rescheduleHours * 60,
  };
}

export const APPOINTMENT_SCOPES = ["upcoming", "past", "all"] as const;
export type AppointmentScope = (typeof APPOINTMENT_SCOPES)[number];
export type AppointmentFilter = { scope?: AppointmentScope | undefined; patientId?: string | undefined; status?: CareAppointment["status"] | undefined };

/** Which appointments a scope names. A registry: a scope added is an entry added. */
const SCOPES: Readonly<Record<AppointmentScope, (a: CareAppointment, site: SiteDoc) => boolean>> = {
  upcoming: (a, site) => a.status === "booked" && careRules.minutesUntil(site.clock, a.date, a.time) > 0,
  past: (a, site) => !(a.status === "booked" && careRules.minutesUntil(site.clock, a.date, a.time) > 0),
  all: () => true,
};

/** An account's appointments that a filter keeps: upcoming ones soonest first, anything else latest first. */
export function filterAppointments(site: SiteDoc, all: readonly CareAppointment[], filter: AppointmentFilter): CareAppointment[] {
  const scope = filter.scope ?? "upcoming";
  const kept = all.filter((a) => SCOPES[scope](a, site) && (filter.patientId === undefined || (filter.patientId === "self" ? a.patientId === null : a.patientId === filter.patientId)) && (!filter.status || a.status === filter.status));
  const when = (a: CareAppointment) => `${a.date} ${a.time} ${a.id}`;
  return kept.sort((x, y) => (scope === "upcoming" ? when(x).localeCompare(when(y)) : when(y).localeCompare(when(x))));
}
