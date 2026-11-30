import type { CareAppointment, CareDependant, CarePrescription, CareReferral, CareRefillRequest } from "@benchme/scenarios";

/**
 * The account tables' rows, and each as the scenario's own type: the rules take the scenario's shapes, so a row read
 * from Postgres and a row a generator made are the same thing to them. Money is whole cents in a table and dollars
 * everywhere else.
 */
const dollars = (cents: number): number => cents / 100;
const cents = (amount: number): number => Math.round(amount * 100);

export type DependantRow = { id: string; email: string; name: string; birth_date: string; relation: "child" };
export const toDependant = (r: DependantRow): CareDependant => ({ id: r.id, accountEmail: r.email, name: r.name, birthDate: r.birth_date, relation: r.relation });

export type ReferralRow = { id: string; email: string; patient_id: string | null; specialty: CareReferral["specialty"]; issued_on: string; expires_on: string; referred_by: string };
export const toReferral = (r: ReferralRow): CareReferral => ({ id: r.id, accountEmail: r.email, patientId: r.patient_id, specialty: r.specialty, issuedOn: r.issued_on, expiresOn: r.expires_on, referredBy: r.referred_by });

export type AppointmentRow = {
  id: string;
  email: string;
  patient_id: string | null;
  patient_name: string;
  clinician_id: string;
  clinic_id: string | null;
  specialty: CareAppointment["specialty"];
  appointment_type: CareAppointment["appointmentType"];
  visit_type: CareAppointment["visitType"];
  date: string;
  time: string;
  minutes: number;
  status: CareAppointment["status"];
  coverage: CareAppointment["cost"]["coverage"];
  plan_id: string | null;
  total_cents: number;
  paid_cents: number;
  due_at_visit_cents: number;
  charge_id: string | null;
  fee_kind: NonNullable<CareAppointment["fee"]>["kind"] | null;
  fee_cents: number | null;
  fee_charge_id: string | null;
  refunded_cents: number;
  joining_from: string | null;
  booked_at: Date;
};

export const toAppointment = (r: AppointmentRow): CareAppointment => ({
  id: r.id,
  accountEmail: r.email,
  patientId: r.patient_id,
  patientName: r.patient_name,
  clinicianId: r.clinician_id,
  clinicId: r.clinic_id,
  specialty: r.specialty,
  appointmentType: r.appointment_type,
  visitType: r.visit_type,
  date: r.date,
  time: r.time,
  minutes: r.minutes,
  status: r.status,
  cost: { coverage: r.coverage, planId: r.plan_id, total: dollars(r.total_cents), paidAtBooking: dollars(r.paid_cents), dueAtVisit: dollars(r.due_at_visit_cents) },
  chargeId: r.charge_id,
  fee: r.fee_kind && r.fee_cents !== null ? { kind: r.fee_kind, amount: dollars(r.fee_cents), chargeId: r.fee_charge_id } : null,
  refunded: dollars(r.refunded_cents),
  joiningFrom: r.joining_from,
  // To the second, as the scenario's rows write a moment.
  bookedAt: r.booked_at.toISOString().replace(/\.\d{3}Z$/, "Z"),
});

/** The appointment columns an insert writes, in the order `appointmentParams` gives their values. */
export const APPOINTMENT_COLUMNS = [
  "id", "email", "patient_id", "patient_name", "clinician_id", "clinic_id", "specialty", "appointment_type", "visit_type", "date", "time", "minutes", "status",
  "coverage", "plan_id", "total_cents", "paid_cents", "due_at_visit_cents", "charge_id", "fee_kind", "fee_cents", "fee_charge_id", "refunded_cents", "joining_from", "booked_at",
] as const;

export const appointmentParams = (a: CareAppointment): unknown[] => [
  a.id, a.accountEmail, a.patientId, a.patientName, a.clinicianId, a.clinicId, a.specialty, a.appointmentType, a.visitType, a.date, a.time, a.minutes, a.status,
  a.cost.coverage, a.cost.planId, cents(a.cost.total), cents(a.cost.paidAtBooking), cents(a.cost.dueAtVisit), a.chargeId, a.fee?.kind ?? null, a.fee ? cents(a.fee.amount) : null, a.fee?.chargeId ?? null, cents(a.refunded), a.joiningFrom, a.bookedAt,
];

export type PrescriptionRow = {
  id: string;
  email: string;
  patient_id: string | null;
  patient_name: string;
  medication_id: string;
  medication_name: string;
  form: string;
  controlled: boolean;
  prescriber_id: string;
  issued_on: string;
  expires_on: string;
  supply_days: number;
  refills_left: number;
  last_filled_on: string;
};
export const toPrescription = (r: PrescriptionRow): CarePrescription => ({
  id: r.id,
  accountEmail: r.email,
  patientId: r.patient_id,
  patientName: r.patient_name,
  medicationId: r.medication_id,
  medicationName: r.medication_name,
  form: r.form,
  controlled: r.controlled,
  prescriberId: r.prescriber_id,
  issuedOn: r.issued_on,
  expiresOn: r.expires_on,
  supplyDays: r.supply_days,
  refillsLeft: r.refills_left,
  lastFilledOn: r.last_filled_on,
});
export const PRESCRIPTION_COLUMNS = ["id", "email", "patient_id", "patient_name", "medication_id", "medication_name", "form", "controlled", "prescriber_id", "issued_on", "expires_on", "supply_days", "refills_left", "last_filled_on"] as const;
export const prescriptionParams = (p: CarePrescription): unknown[] => [p.id, p.accountEmail, p.patientId, p.patientName, p.medicationId, p.medicationName, p.form, p.controlled, p.prescriberId, p.issuedOn, p.expiresOn, p.supplyDays, p.refillsLeft, p.lastFilledOn];

export type RefillRow = { id: string; prescription_id: string; email: string; pharmacy_id: string; status: CareRefillRequest["status"]; requested_on: string; ready_on: string; estimated_cost_cents: number };
export const toRefill = (r: RefillRow): CareRefillRequest => ({ id: r.id, prescriptionId: r.prescription_id, accountEmail: r.email, pharmacyId: r.pharmacy_id, status: r.status, requestedOn: r.requested_on, readyOn: r.ready_on, estimatedCost: dollars(r.estimated_cost_cents) });
