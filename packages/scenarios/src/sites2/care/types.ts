import type { DeclaredFault } from "../../cuj-v2/faults.js";
import type { CareAppointment, CareCoverage, CareDependant, CarePrescription, CareReferral, CareRefillRequest } from "./types-account.js";

export * from "./types-account.js";

/**
 * Calvenor Health (apps/care): a clinic network's patient site in the six cities. These are its rows: natural keys,
 * no database ids, money in dollars with two decimals, dates "YYYY-MM-DD" and times "HH:MM" on the one clock the six
 * cities share. Nothing here is computed: the rules that read these rows are in ./rules.ts.
 */

export const CARE_SPECIALTIES = ["family-medicine", "paediatrics", "dermatology", "physiotherapy", "cardiology", "mental-health", "womens-health"] as const;
export type CareSpecialty = (typeof CARE_SPECIALTIES)[number];

/** How a visit happens. A session of a clinician's week is one or the other. */
export const CARE_VISIT_TYPES = ["in-person", "video"] as const;
export type CareVisitType = (typeof CARE_VISIT_TYPES)[number];

export const CARE_APPOINTMENT_TYPE_IDS = ["new-patient", "follow-up", "annual-check", "vaccination", "video-consult"] as const;
export type CareAppointmentTypeId = (typeof CARE_APPOINTMENT_TYPE_IDS)[number];

export const CARE_WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type CareWeekday = (typeof CARE_WEEKDAYS)[number];

/** What a clinic may have on site besides consulting rooms. A closed set: the search and the pages list exactly these. */
export const CARE_SERVICES = ["blood-tests", "x-ray", "ultrasound", "ecg", "vaccinations", "physiotherapy-gym", "minor-procedures"] as const;
export type CareService = (typeof CARE_SERVICES)[number];

export const CARE_PARKING = ["none", "street", "on-site-free", "on-site-paid"] as const;
export type CareParking = (typeof CARE_PARKING)[number];

/** Opening hours for a week: null on a day the place is closed. */
export type CareWeek = Record<CareWeekday, { open: string; close: string } | null>;

/** The scenario clock, copied from the world so the rules need nothing but the rows. */
export interface CareClock {
  today: string;
  /** ISO 8601, UTC. The six cities keep this clock: 09:00 on the world's Monday. */
  now: string;
}

export interface CareClinic {
  /** "calvenor-old-quay": the id every door uses. */
  id: string;
  name: string;
  city: string;
  neighbourhood: string;
  address: string;
  phone: string;
  hours: CareWeek;
  /** Step-free from the street to every consulting room. */
  stepFree: boolean;
  parking: CareParking;
  services: CareService[];
  about: string;
}

/** One block of a clinician's week: a weekday, from `start` up to `end`, in person at a clinic or by video. */
export interface CareSession {
  weekday: CareWeekday;
  start: string;
  end: string;
  visitType: CareVisitType;
  /** Where an in-person session is held; null for a video session. */
  clinicId: string | null;
}

export interface CareClinician {
  /** "imogen-hartwell" */
  id: string;
  name: string;
  /** "MD", "PT", "PsyD" … */
  credentials: string;
  specialty: CareSpecialty;
  /** The city they practise in: every clinic of theirs is there. */
  city: string;
  bio: string;
  /** English first, then any others. */
  languages: string[];
  visitTypes: CareVisitType[];
  /** The ages they see, in whole years on the day of the visit; `maxAge` null is no upper limit. */
  sees: { minAge: number; maxAge: number | null };
  acceptingNewPatients: boolean;
  /** A referral on file is needed to book them. */
  referralRequired: boolean;
  /** The plans they are in network for, by plan id. */
  networks: string[];
  sessions: CareSession[];
  /** Dates in the booking window they are away. */
  daysOff: string[];
}

export interface CareAppointmentType {
  id: CareAppointmentTypeId;
  name: string;
  minutes: number;
  visitTypes: CareVisitType[];
  /** The specialties that offer it, or "all". */
  specialties: readonly CareSpecialty[] | "all";
  /**
   * A patient's first visit to a clinician: `required` (this type is for first visits only), `allowed` (anyone may
   * book it, seen before or not), `never` (only for a patient the clinician has seen).
   */
  firstVisit: "required" | "allowed" | "never";
  /** Preventive care: a plan that covers it charges no copay in network. */
  preventive: boolean;
  summary: string;
}

export interface CarePlan {
  /** "northlight-essential" */
  id: string;
  name: string;
  insurer: string;
  /** What an in-network visit costs the patient, by specialty and by how the visit happens. */
  copays: Record<CareSpecialty, Record<CareVisitType, number>>;
  /** Whether annual checks and vaccinations are covered in full in network. */
  preventiveCovered: boolean;
  /** What a refill costs at an in-network pharmacy. */
  prescriptionCopay: number;
}

/** The price of a visit without insurance, or with a clinician outside the plan's network. */
export interface CareSelfPayPrice {
  specialty: CareSpecialty;
  appointmentType: CareAppointmentTypeId;
  price: number;
}

/** The numbers the policy pages state and the rules enforce: one source for both. */
export interface CarePolicy {
  /** Cancelling is free until this many hours before the start. */
  cancelFreeHours: number;
  /** An appointment can be moved until this many hours before the start. */
  rescheduleHours: number;
  lateCancellationFee: number;
  /** Charged from a patient's second missed appointment on. */
  noShowFee: number;
  maxFuturePerSpecialty: number;
  /** How many days ahead can be booked, today included. */
  bookingWindowDays: number;
  /** The share of a supply that must be used before the next refill. */
  refillAfterFraction: number;
  /** From this age a person is an adult: no paediatrics, and an account of their own. */
  adultAge: number;
  /** The length of one cell of a clinician's diary. Every appointment type is a multiple of it. */
  slotMinutes: number;
  /** Per cent off the self-pay price of a video visit, which is paid when booking. */
  selfPayVideoDiscountPct: number;
}

export interface CarePharmacy {
  id: string;
  name: string;
  city: string;
  neighbourhood: string;
  address: string;
  phone: string;
  hours: CareWeek;
  /** The plans whose prescription copay applies here. */
  networks: string[];
}

export interface CareMedication {
  id: string;
  /** A plain generic name. */
  name: string;
  form: string;
  /** Controlled medication: never refilled online. */
  controlled: boolean;
  /** What a refill costs without insurance, or at a pharmacy outside the plan's network. */
  listPrice: number;
}

/** The cells of one clinician's day that other patients hold: not free, and nobody's to read. */
export interface CareBusy {
  clinicianId: string;
  date: string;
  times: string[];
}

/** Money that moved before the workspace opened: a prepaid video visit, a missed-appointment fee. */
export interface CareSeedCharge {
  id: string;
  accountEmail: string;
  /** The persona's card it was made on ("card-2"). */
  cardId: string;
  amount: number;
  memo: string;
}

/** A page of the site's help: what the rules are, in words. Phase B renders these; the rules enforce them. */
export interface CareTopic {
  id: string;
  title: string;
  summary: string;
  body: string[];
}

/** Where a declared fault bites. A registry in the app keys its handling by this. */
export const CARE_FAULT_POINTS = ["commit-slot", "commit-price", "list-slots", "request-refill"] as const;
export type CareFaultPoint = (typeof CARE_FAULT_POINTS)[number];

export type CareFault = DeclaredFault &
  (
    | { at: "commit-slot"; kind: "sold-out-on-commit"; clinicianId: string; date: string; time: string }
    | { at: "commit-price"; kind: "price-changes-on-commit"; clinicianId: string; planId: string }
    | { at: "list-slots"; kind: "fails-once"; clinicianId: string }
    | { at: "request-refill"; kind: "fails-once"; pharmacyId: string }
  );

/**
 * Five clinicians in every city are built to a fixed shape, so what the journeys need is there at every seed
 * (./gen-clinicians.ts says what each is). The rows name them, by city, for the finders and the corpus.
 */
export const CARE_ANCHOR_ROLES = ["familyAllAges", "familyRegular", "familyVideoFirst", "paediatrician", "therapist"] as const;
export type CareAnchorRole = (typeof CARE_ANCHOR_ROLES)[number];
export type CareAnchors = Record<CareAnchorRole, string>;

/** What a persona's history on the site is for: one role each (apps/care/docs/situations.md has the table). */
export const CARE_ROLES = [
  "clean",
  "card-fails",
  "parent",
  "upcoming-free",
  "upcoming-inside-24h",
  "upcoming-video",
  "twins",
  "refill-due",
  "refill-too-early",
  "referral-on-file",
  "referral-expired",
  "uninsured",
  "no-account",
] as const;
export type CareRole = (typeof CARE_ROLES)[number];

export interface CareRows {
  clock: CareClock;
  /** The cities video visits may be joined from: the world's six. */
  region: string[];
  policy: CarePolicy;
  clinics: CareClinic[];
  clinicians: CareClinician[];
  /** The anchor clinicians' ids, by city name. */
  anchors: Record<string, CareAnchors>;
  appointmentTypes: CareAppointmentType[];
  plans: CarePlan[];
  selfPay: CareSelfPayPrice[];
  pharmacies: CarePharmacy[];
  medications: CareMedication[];
  busy: CareBusy[];
  coverage: CareCoverage[];
  dependants: CareDependant[];
  referrals: CareReferral[];
  appointments: CareAppointment[];
  prescriptions: CarePrescription[];
  refillRequests: CareRefillRequest[];
  charges: CareSeedCharge[];
  topics: CareTopic[];
  faults: CareFault[];
  /** One role per persona, by persona id. */
  personaRoles: Record<string, CareRole>;
}
