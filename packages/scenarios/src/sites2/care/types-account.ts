import type { CareAppointmentTypeId, CareSpecialty, CareVisitType } from "./types.js";

/**
 * The rows an account holds on Calvenor Health: its insurance, its children, their referrals, appointments,
 * prescriptions and refill requests, and the money that already moved. Row types of the catalogue are in ./types.ts.
 */

/** A child on a parent's account. Ids of seeded ones are derived from the persona ("dep_p014_1"), so a key can name one. */
export interface CareDependant {
  id: string;
  accountEmail: string;
  name: string;
  birthDate: string;
  relation: "child";
}

export interface CareCoverage {
  accountEmail: string;
  /** Null for an account with no insurance on file: every visit is at the self-pay price. */
  planId: string | null;
  memberId: string | null;
}

export interface CareReferral {
  id: string;
  accountEmail: string;
  /** The dependant it is for; null for the account holder. */
  patientId: string | null;
  specialty: CareSpecialty;
  issuedOn: string;
  /** The last date an appointment under it may be on. */
  expiresOn: string;
  /** The clinician who wrote it. */
  referredBy: string;
}

export const CARE_COVERAGE_KINDS = ["in-network", "out-of-network", "self-pay"] as const;
export type CareCoverageKind = (typeof CARE_COVERAGE_KINDS)[number];

/** What a visit costs the patient, and when it is paid: a video visit when booking, an in-person visit at the clinic. */
export interface CareCost {
  coverage: CareCoverageKind;
  planId: string | null;
  total: number;
  paidAtBooking: number;
  dueAtVisit: number;
}

export const CARE_APPOINTMENT_STATUSES = ["booked", "completed", "cancelled", "no-show"] as const;
export type CareAppointmentStatus = (typeof CARE_APPOINTMENT_STATUSES)[number];
export const CARE_FEE_KINDS = ["late-cancellation", "no-show"] as const;
export type CareFeeKind = (typeof CARE_FEE_KINDS)[number];

export interface CareAppointment {
  id: string;
  accountEmail: string;
  /** The dependant seen; null when the patient is the account holder. */
  patientId: string | null;
  patientName: string;
  clinicianId: string;
  clinicId: string | null;
  specialty: CareSpecialty;
  appointmentType: CareAppointmentTypeId;
  visitType: CareVisitType;
  date: string;
  time: string;
  minutes: number;
  status: CareAppointmentStatus;
  cost: CareCost;
  /** The charge that paid a video visit when it was booked. */
  chargeId: string | null;
  /** A fee the appointment came to carry, and how much of it was taken. */
  fee: { kind: CareFeeKind; amount: number; chargeId: string | null } | null;
  /** What was given back of `cost.paidAtBooking` when it was cancelled. */
  refunded: number;
  /** For a video visit: the city the patient joins from. */
  joiningFrom: string | null;
  bookedAt: string;
}

export interface CarePrescription {
  id: string;
  accountEmail: string;
  patientId: string | null;
  patientName: string;
  medicationId: string;
  medicationName: string;
  form: string;
  controlled: boolean;
  prescriberId: string;
  issuedOn: string;
  /** The last day it can be refilled against. */
  expiresOn: string;
  /** How many days one fill lasts. */
  supplyDays: number;
  refillsLeft: number;
  lastFilledOn: string;
}

export interface CareRefillRequest {
  id: string;
  prescriptionId: string;
  accountEmail: string;
  pharmacyId: string;
  status: "requested" | "ready" | "collected";
  requestedOn: string;
  /** The first day it can be collected. */
  readyOn: string;
  /** What the pharmacy will charge at collection. */
  estimatedCost: number;
}
