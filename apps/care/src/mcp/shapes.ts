import { CARE_APPOINTMENT_STATUSES, CARE_APPOINTMENT_TYPE_IDS, CARE_COVERAGE_KINDS, CARE_FEE_KINDS, CARE_PARKING, CARE_SERVICES, CARE_SPECIALTIES, CARE_VISIT_TYPES } from "@benchme/scenarios";
import { z } from "zod";

/**
 * What the site's tools answer with, as zod shapes, for the tool catalog (a result is not held to them at call
 * time). Every one is a factory, and builds each schema it uses afresh: a schema instance used twice in one tool's
 * output would be published as a "$ref", which some clients cannot follow.
 */
const dateStr = () => z.string().describe("YYYY-MM-DD");
const timeStr = () => z.string().describe("HH:MM");
const moment = () => z.string().describe("ISO 8601");
const money = () => z.number().describe("dollars");
const hours = () => z.object({ open: timeStr(), close: timeStr() }).nullable().describe("null on a day it is closed");
const week = () => z.object({ mon: hours(), tue: hours(), wed: hours(), thu: hours(), fri: hours(), sat: hours(), sun: hours() });
const start = () => z.object({ date: dateStr(), time: timeStr() }).nullable();
const sees = () => z.object({ minAge: z.number().int(), maxAge: z.number().int().nullable().describe("null: no upper limit") });
const nextAvailable = () => z.object({ "in-person": start(), video: start() }).describe("the earliest free 20-minute start each way; null where there is none");

const providerCore = () => ({
  id: z.string(),
  name: z.string(),
  credentials: z.string(),
  specialty: z.enum(CARE_SPECIALTIES),
  city: z.string(),
  languages: z.array(z.string()),
  visitTypes: z.array(z.enum(CARE_VISIT_TYPES)),
  sees: sees(),
  acceptingNewPatients: z.boolean(),
  referralRequired: z.boolean(),
});

export const providerSummaryShape = () => ({
  ...providerCore(),
  clinics: z.array(z.object({ id: z.string(), name: z.string(), neighbourhood: z.string() })),
  inNetwork: z.boolean().nullable().describe("for the plan the search named; null when it named none"),
  nextAvailable: nextAvailable(),
});

export const providerDetailShape = () => ({
  ...providerCore(),
  bio: z.string(),
  networks: z.array(z.string()).describe("the ids of the plans they are in network for"),
  sessions: z.array(z.object({ weekday: z.string(), start: timeStr(), end: timeStr(), visitType: z.enum(CARE_VISIT_TYPES), clinicId: z.string().nullable() })),
  daysOff: z.array(dateStr()),
  clinics: z.array(z.object({ id: z.string(), name: z.string(), city: z.string(), neighbourhood: z.string(), address: z.string(), stepFree: z.boolean(), parking: z.enum(CARE_PARKING) })),
  plans: z.array(z.object({ id: z.string(), name: z.string() })),
  appointmentTypes: z.array(
    z.object({ id: z.enum(CARE_APPOINTMENT_TYPE_IDS), name: z.string(), minutes: z.number().int(), visitTypes: z.array(z.enum(CARE_VISIT_TYPES)), firstVisit: z.enum(["required", "allowed", "never"]), summary: z.string(), selfPayPrice: money().nullable() }),
  ),
  nextAvailable: nextAvailable(),
});

export const slotShape = () => ({ clinicianId: z.string(), date: dateStr(), time: timeStr(), endTime: timeStr(), visitType: z.enum(CARE_VISIT_TYPES), clinicId: z.string().nullable(), clinicName: z.string().nullable() });

const costShape = () => ({ coverage: z.enum(CARE_COVERAGE_KINDS), planId: z.string().nullable(), total: money(), paidAtBooking: money(), dueAtVisit: money() });
const cancellationShape = () => ({ late: z.boolean(), fee: money(), refund: money(), charge: money().describe("what cancelling now would charge to a card"), freeUntil: moment() });

export const estimateOutputShape = () => ({
  quoteId: z.string().describe("what book_appointment takes"),
  expiresAt: moment(),
  clinician: z.object({ id: z.string(), name: z.string(), specialty: z.enum(CARE_SPECIALTIES) }),
  patient: z.object({ id: z.string().nullable().describe("null: the account holder"), name: z.string() }),
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS),
  visitType: z.enum(CARE_VISIT_TYPES),
  date: dateStr(),
  time: timeStr(),
  endTime: timeStr(),
  clinic: z.object({ id: z.string(), name: z.string() }).nullable(),
  joiningFrom: z.string().nullable(),
  coverage: z.enum(CARE_COVERAGE_KINDS),
  plan: z.object({ id: z.string(), name: z.string() }).nullable(),
  items: z.array(z.object({ label: z.string(), amount: money() })),
  total: money(),
  dueNow: money().describe("charged when the appointment is booked"),
  dueAtVisit: money().describe("paid at the clinic"),
  terms: z.object({ freeCancellationUntil: moment(), lateCancellationFee: money(), rescheduleUntil: moment() }),
});

export const appointmentShape = () => ({
  id: z.string(),
  accountEmail: z.string(),
  patientId: z.string().nullable().describe("null: the account holder"),
  patientName: z.string(),
  clinicianId: z.string(),
  clinicianName: z.string(),
  clinicId: z.string().nullable(),
  clinicName: z.string().nullable(),
  specialty: z.enum(CARE_SPECIALTIES),
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS),
  visitType: z.enum(CARE_VISIT_TYPES),
  date: dateStr(),
  time: timeStr(),
  endTime: timeStr(),
  minutes: z.number().int(),
  status: z.enum(CARE_APPOINTMENT_STATUSES),
  cost: z.object(costShape()),
  chargeId: z.string().nullable(),
  fee: z.object({ kind: z.enum(CARE_FEE_KINDS), amount: money(), chargeId: z.string().nullable() }).nullable(),
  refunded: money(),
  joiningFrom: z.string().nullable(),
  bookedAt: moment(),
  cancellation: z.object(cancellationShape()).nullable().describe("what cancelling now would do; null once it is not booked or has started"),
  rescheduleUntil: moment().nullable(),
  canReschedule: z.boolean(),
});

export const prescriptionShape = () => ({
  id: z.string(),
  accountEmail: z.string(),
  patientId: z.string().nullable(),
  patientName: z.string(),
  medicationId: z.string(),
  medicationName: z.string(),
  form: z.string(),
  controlled: z.boolean(),
  prescriberId: z.string(),
  prescriberName: z.string(),
  issuedOn: dateStr(),
  expiresOn: dateStr(),
  supplyDays: z.number().int(),
  refillsLeft: z.number().int(),
  lastFilledOn: dateStr(),
  refill: z.object({ allowed: z.boolean(), code: z.string().nullable(), reason: z.string().nullable(), instead: z.string().nullable().describe("what to do when it cannot be refilled"), earliestOn: dateStr() }),
  openRequestId: z.string().nullable(),
});

export const refillRequestShape = () => ({
  id: z.string(),
  prescriptionId: z.string(),
  accountEmail: z.string(),
  pharmacyId: z.string(),
  pharmacyName: z.string(),
  medicationName: z.string(),
  patientId: z.string().nullable(),
  patientName: z.string(),
  status: z.enum(["requested", "ready", "collected"]),
  requestedOn: dateStr(),
  readyOn: dateStr(),
  estimatedCost: money().describe("paid at the pharmacy on collection"),
  inNetwork: z.boolean(),
});

export const dependantOutputShape = () => ({ id: z.string(), accountEmail: z.string(), name: z.string(), birthDate: dateStr(), relation: z.enum(["child"]), age: z.number().int() });
export const referralShape = () => ({ id: z.string(), accountEmail: z.string(), patientId: z.string().nullable(), patientName: z.string(), specialty: z.enum(CARE_SPECIALTIES), issuedOn: dateStr(), expiresOn: dateStr(), referredBy: z.string(), inForce: z.boolean() });

const copays = () => z.object({ "in-person": money(), video: money() });
export const planShape = () => ({
  id: z.string(),
  name: z.string(),
  insurer: z.string(),
  copays: z.object({ "family-medicine": copays(), paediatrics: copays(), dermatology: copays(), physiotherapy: copays(), cardiology: copays(), "mental-health": copays(), "womens-health": copays() }),
  preventiveCovered: z.boolean(),
  prescriptionCopay: money(),
});
export const coverageShape = () => ({ accountEmail: z.string(), plan: z.object(planShape()).nullable().describe("null: no insurance on file"), memberId: z.string().nullable() });

export const clinicShape = () => ({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  neighbourhood: z.string(),
  address: z.string(),
  phone: z.string(),
  hours: week(),
  stepFree: z.boolean(),
  parking: z.enum(CARE_PARKING),
  services: z.array(z.enum(CARE_SERVICES)),
  about: z.string(),
});
export const pharmacyShape = () => ({ id: z.string(), name: z.string(), city: z.string(), neighbourhood: z.string(), address: z.string(), phone: z.string(), hours: week(), networks: z.array(z.string()).describe("the ids of the plans it is in network for") });
export const topicSummaryShape = () => ({ id: z.string(), title: z.string(), summary: z.string() });
export const topicShape = () => ({ ...topicSummaryShape(), body: z.array(z.string()) });
