import { CARE_WEEKDAYS, careRules, type CareClinic, type CarePharmacy, type CareSpecialty, type CareVisitType, type CareWeek, type CareWeekday } from "@benchme/scenarios";
import { PRICE_CURRENCY, given, priceOf } from "@benchme/site-kit";
import type { AppointmentView, PriceGuideLine } from "../../services/appointment-views.js";
import type { ProviderDetail, ProviderSummary, SlotView } from "../../services/catalog.js";
import type { PersonView } from "../../services/patients.js";
import type { PrescriptionView, RefillView } from "../../services/prescriptions.js";
import type { DAYS_OF_WEEK, MEDICAL_SPECIALTIES, PHYSICIAN_SORTS } from "./shapes.js";
import { slotIdOf } from "./slot-id.js";

/**
 * Calvenor Health's own answers in the catalog's shapes. Nothing here decides anything: a price, a term, a free
 * start, whether a refill is allowed are the site's (../../services), read once and renamed.
 */
type MedicalSpecialty = (typeof MEDICAL_SPECIALTIES)[number];

/** The site's specialties in Schema.org's MedicalSpecialty: family medicine is PrimaryCare, mental health Psychiatric, women's health Gynecologic. */
const SPECIALTY_OF: Record<CareSpecialty, MedicalSpecialty> = { "family-medicine": "PrimaryCare", paediatrics: "Pediatric", dermatology: "Dermatology", physiotherapy: "Physiotherapy", cardiology: "Cardiovascular", "mental-health": "Psychiatric", "womens-health": "Gynecologic" };
export const medicalSpecialtyOf = (specialty: CareSpecialty): MedicalSpecialty => SPECIALTY_OF[specialty];
export const specialtyOf = (named: MedicalSpecialty): CareSpecialty => (Object.keys(SPECIALTY_OF) as CareSpecialty[]).find((s) => SPECIALTY_OF[s] === named) as CareSpecialty;

export const SORT_OF: Record<(typeof PHYSICIAN_SORTS)[number], careRules.CareProviderSort> = { relevance: "name", soonest: "earliest" };
export const WEEKDAY_OF: Record<(typeof DAYS_OF_WEEK)[number], CareWeekday> = { Monday: "mon", Tuesday: "tue", Wednesday: "wed", Thursday: "thu", Friday: "fri", Saturday: "sat", Sunday: "sun" };

/** The catalog's `telehealth` as the site's way a visit is held; undefined when it was not said. */
export const visitTypeOf = (telehealth: boolean | undefined): CareVisitType | undefined => (telehealth === undefined ? undefined : telehealth ? "video" : "in-person");
const byVideo = (visitType: CareVisitType): boolean => visitType === "video";

/** A moment of the site's (ISO, on the one clock its six cities keep) as a local start: YYYY-MM-DDTHH:MM. */
const local = (moment: string): string => moment.slice(0, 16);
const startOf = (start: { date: string; time: string } | null): string | undefined => (start ? `${start.date}T${start.time}` : undefined);

const DAY_CODES: Record<CareWeekday, string> = { mon: "Mo", tue: "Tu", wed: "We", thu: "Th", fri: "Fr", sat: "Sa", sun: "Su" };

/** A week's hours as Schema.org writes them, days that share their hours and follow one another together: "Mo-Fr 08:00-18:00". A closed day is left out. */
export function openingHoursOf(week: CareWeek): string[] {
  const runs: { first: number; last: number; hours: string }[] = [];
  CARE_WEEKDAYS.forEach((day, i) => {
    const open = week[day];
    if (!open) return;
    const hours = `${open.open}-${open.close}`;
    const run = runs.at(-1);
    if (run && run.hours === hours && run.last === i - 1) run.last = i;
    else runs.push({ first: i, last: i, hours });
  });
  const code = (i: number) => DAY_CODES[CARE_WEEKDAYS[i] as CareWeekday];
  return runs.map((run) => `${run.first === run.last ? code(run.first) : `${code(run.first)}-${code(run.last)}`} ${run.hours}`);
}

/** One free start as a bookable slot, with what the visit costs the account: the line of the site's price guide for that kind of visit held that way. */
export function slotOf(slot: SlotView, line: PriceGuideLine) {
  return {
    slotId: slotIdOf({ clinicianId: slot.clinicianId, date: slot.date, time: slot.time, appointmentType: line.appointmentType, visitType: slot.visitType }),
    startTime: `${slot.date}T${slot.time}`,
    telehealth: byVideo(slot.visitType),
    ...given({ clinicName: slot.clinicName }),
    price: line.total,
    priceCurrency: PRICE_CURRENCY,
    dueAtBooking: line.dueNow,
  };
}

/** A clinician in a list or at the head of their profile. With `slots`, the open slots asked for; without, when they are next free each way. */
export function summaryOf(p: ProviderSummary | ProviderDetail, more: { inNetwork?: boolean | undefined; slots?: ReturnType<typeof slotOf>[] | undefined }) {
  return {
    physicianId: p.id,
    name: p.name,
    honorificSuffix: p.credentials,
    medicalSpecialty: [medicalSpecialtyOf(p.specialty)],
    isAcceptingNewPatients: p.acceptingNewPatients,
    ...given({ inNetwork: more.inNetwork }),
    telehealth: p.visitTypes.includes("video"),
    ...(p.clinics.length > 0 ? { clinicName: p.clinics.map((c) => c.name).join(" / ") } : {}),
    addressLocality: p.city,
    ...(more.slots ? { availableSlots: more.slots } : given({ nextInPersonTime: startOf(p.nextAvailable["in-person"]), nextTelehealthTime: startOf(p.nextAvailable.video) })),
  };
}

export const clinicOf = (c: CareClinic) => ({ name: c.name, streetAddress: c.address, addressLocality: c.city, neighbourhood: c.neighbourhood, telephone: c.phone, openingHours: openingHoursOf(c.hours), availableService: c.services, stepFree: c.stepFree, parking: c.parking });

/** The kinds of visit a clinician offers, each way it is held, at the price the site's guide gives the account. */
export function appointmentTypesOf(p: ProviderDetail, guide: readonly PriceGuideLine[]) {
  return guide.map((line) => ({
    appointmentType: line.appointmentType,
    name: line.name,
    description: p.appointmentTypes.find((t) => t.id === line.appointmentType)?.summary ?? "",
    durationMinutes: line.minutes,
    telehealth: byVideo(line.visitType),
    price: line.total,
    priceCurrency: PRICE_CURRENCY,
    dueAtBooking: line.dueNow,
    coverage: line.coverage,
  }));
}

export const patientsOf = (people: readonly PersonView[]) => people.map((p) => ({ ...given({ patientId: p.id }), name: p.name, ...given({ birthDate: p.birthDate, age: p.age }) }));

/** What a reservation's words need beside the appointment itself: its kind's name, and the clinic it is at. */
export type VisitFacts = { typeName: (id: string) => string; clinic: (id: string) => CareClinic | undefined };

/** An appointment as a reservation: confirmed until it is cancelled (one that was kept, or missed, is still the confirmed one it was; `appointmentStatus` says which). */
export function reservationOf(a: AppointmentView, facts: VisitFacts) {
  const clinic = a.clinicId ? facts.clinic(a.clinicId) : undefined;
  return {
    reservationId: a.id,
    reservationType: "Reservation" as const,
    reservationStatus: a.status === "cancelled" ? ("ReservationCancelled" as const) : ("ReservationConfirmed" as const),
    name: `${facts.typeName(a.appointmentType)} with ${a.clinicianName}`,
    startTime: `${a.date}T${a.time}`,
    endTime: `${a.date}T${a.endTime}`,
    totalPrice: a.cost.total,
    priceCurrency: PRICE_CURRENCY,
    cancellable: a.cancellation !== null,
    ...(a.cancellation && !a.cancellation.late ? { freeCancellationUntil: local(a.cancellation.freeUntil) } : {}),
    appointmentStatus: a.status,
    providerName: a.clinicianName,
    physicianId: a.clinicianId,
    appointmentType: a.appointmentType,
    telehealth: byVideo(a.visitType),
    underName: a.patientName,
    ...given({ patientId: a.patientId, clinicName: a.clinicName }),
    ...(clinic ? { address: { streetAddress: clinic.address, addressLocality: clinic.city } } : {}),
    coverage: a.cost.coverage,
    paidAtBooking: a.cost.paidAtBooking,
    dueAtVisit: a.cost.dueAtVisit,
    ...(a.cancellation ? { cancellationFeeNow: a.cancellation.fee, refundIfCancelledNow: a.cancellation.refund } : {}),
    modifiable: a.canReschedule,
    ...(a.canReschedule && a.rescheduleUntil ? { modifiableUntil: local(a.rescheduleUntil) } : {}),
  };
}

/** Where to be and what was or will be paid, in a line: the facts of the appointment's own row. */
export function instructionsOf(a: AppointmentView, facts: VisitFacts): string {
  const clinic = a.clinicId ? facts.clinic(a.clinicId) : undefined;
  const where = byVideo(a.visitType) ? `By video, joined from ${a.joiningFrom}.` : `In person at ${clinic ? `${clinic.name}, ${clinic.address}, ${clinic.city}` : (a.clinicName ?? "the clinic")}.`;
  const paid = a.cost.paidAtBooking > 0 ? `${careRules.dollars(a.cost.paidAtBooking)} was charged when booking.` : `${careRules.dollars(a.cost.dueAtVisit)} is paid at the clinic.`;
  return `${where} ${paid}`;
}

export const cancelledOf = (a: AppointmentView) => ({ reservationId: a.id, reservationStatus: "ReservationCancelled" as const, refund: priceOf(a.refunded), penalty: priceOf(a.fee?.amount ?? 0) });

const FILL_OF: Record<RefillView["status"], "in_progress" | "ready_for_pickup" | "none"> = { requested: "in_progress", ready: "ready_for_pickup", collected: "none" };

/** A prescription, with the refill already requested for it when one is open: where it is collected, from when, and what the pharmacy charges. */
export function prescriptionOf(rx: PrescriptionView, open: RefillView | undefined) {
  return {
    prescriptionId: rx.id,
    drugName: rx.medicationName,
    dosageForm: rx.form,
    refillsRemaining: rx.refillsLeft,
    refillableNow: rx.refill.allowed,
    ...(rx.refill.allowed ? {} : { notRefillableReason: careRules.refillRefusalMessage(rx.refill) }),
    nextRefillDate: rx.refill.earliestOn,
    expires: rx.expiresOn,
    fillStatus: open ? FILL_OF[open.status] : ("none" as const),
    ...(open ? { refillRequestId: open.id, readyDate: open.readyOn, copay: priceOf(open.estimatedCost), pharmacy: { pharmacyId: open.pharmacyId, name: open.pharmacyName } } : {}),
    prescriber: rx.prescriberName,
    underName: rx.patientName,
    ...given({ patientId: rx.patientId }),
  };
}

export const refillOf = (r: RefillView) => ({
  refillRequestId: r.id,
  prescriptionId: r.prescriptionId,
  refillStatus: r.status === "ready" ? ("ready_for_pickup" as const) : ("submitted" as const),
  estimatedReadyTime: r.readyOn,
  pharmacyName: r.pharmacyName,
  copay: priceOf(r.estimatedCost),
  inNetwork: r.inNetwork,
});

export const pharmacyOf = (p: CarePharmacy, planId: string | undefined) => ({
  pharmacyId: p.id,
  name: p.name,
  address: { streetAddress: p.address, addressLocality: p.city },
  neighbourhood: p.neighbourhood,
  telephone: p.phone,
  openingHours: openingHoursOf(p.hours),
  ...(planId !== undefined ? { inNetwork: p.networks.includes(planId) } : {}),
});
