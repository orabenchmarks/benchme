import { CARE_APPOINTMENT_STATUSES, CARE_APPOINTMENT_TYPE_IDS, CARE_COVERAGE_KINDS, CARE_PARKING, CARE_SERVICES, careRules } from "@benchme/scenarios";
import { priceSpecificationShape, reservationSummaryShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What Calvenor Health's `common` tools take and answer with: the health domain of the WebMCP common-tools catalog
 * in its own names (physicianId, slotId, medicalSpecialty, telehealth, inNetwork, prescriptionId, refillableNow),
 * with the few fields this site adds, each named the same way. Factories, as every shared shape is.
 */

/** The site's specialties as Schema.org's MedicalSpecialty names them (./map.ts has the two side by side). */
export const MEDICAL_SPECIALTIES = ["PrimaryCare", "Pediatric", "Dermatology", "Physiotherapy", "Cardiovascular", "Psychiatric", "Gynecologic"] as const;
/** The catalog's orders the site has: its own by name, and the soonest free start first. */
export const PHYSICIAN_SORTS = ["relevance", "soonest"] as const;
export const PHYSICIAN_INCLUDES = ["bio", "insurance", "locations", "availability", "appointmentTypes", "patients"] as const;
/** Schema.org's DayOfWeek, Monday first as the site's week is. */
export const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const TIMEFRAMES = ["upcoming", "past", "all"] as const;
export const FILL_STATUSES = ["none", "in_progress", "ready_for_pickup"] as const;

const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").refine(careRules.isDate, "not a date on the calendar");
const timeOfDay = () => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM");
/** A start as the site's one clock reads it: no offset, because the six cities keep the same time. */
export const startTime = () => z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, "a start as YYYY-MM-DDTHH:MM");

/** Which open slots a read lists: for what kind of visit, held which way, from when. */
export const slotQueryShape = () => ({
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS).optional().describe("The kind of visit: give it to get availableSlots."),
  telehealth: z.boolean().optional().describe("true: by video. false: in person."),
  startDate: date().optional().describe("Earliest slot date, YYYY-MM-DD (default today)."),
  endDate: date().optional(),
  earliestTime: timeOfDay().optional().describe("Only slots from this time of day, HH:MM."),
});

export const timeSlotShape = () => ({
  slotId: z.string(),
  startTime: z.string().describe("YYYY-MM-DDTHH:MM, local to the clinic."),
  telehealth: z.boolean().describe("Video visit."),
  clinicName: z.string().optional().describe("Where an in-person slot is held."),
  price: z.number().describe("What the visit costs the signed-in user: their plan's copay in network, else the self-pay price."),
  priceCurrency: z.string(),
  dueAtBooking: z.number().describe("The part of the price charged when the slot is scheduled; the rest is paid at the clinic."),
});

export const physicianSummaryShape = () => ({
  physicianId: z.string(),
  name: z.string(),
  honorificSuffix: z.string().optional().describe("Credentials, e.g. MD."),
  medicalSpecialty: z.array(z.enum(MEDICAL_SPECIALTIES)),
  isAcceptingNewPatients: z.boolean().optional(),
  inNetwork: z.boolean().optional().describe("In the network of the plan the answer names (insurancePlan)."),
  telehealth: z.boolean().optional().describe("Offers video visits."),
  clinicName: z.string().optional(),
  addressLocality: z.string().optional().describe("City."),
  availableSlots: z.array(z.object(timeSlotShape())).optional().describe("Present when appointmentType was given: the earliest open slots that fit, soonest first."),
  nextInPersonTime: z.string().optional().describe("Without appointmentType: the earliest free in-person start."),
  nextTelehealthTime: z.string().optional().describe("Without appointmentType: the earliest free video start."),
});

/** The plan an answer's inNetwork is about: the one asked for, else the one on the signed-in account. */
const planNamed = () => z.string().optional().describe("The plan inNetwork is about: the one asked for, else the one saved on the signed-in account.");

export const physicianListShape = () => ({ items: z.array(z.object(physicianSummaryShape())), nextCursor: z.string().optional(), insurancePlan: planNamed() });

/** One of the clinics a clinician sees patients at: where it is, when it is open, what is on site. */
export const clinicShape = () => ({
  name: z.string(),
  streetAddress: z.string(),
  addressLocality: z.string(),
  neighbourhood: z.string().optional(),
  telephone: z.string().optional(),
  openingHours: z.array(z.string()).describe("e.g. 'Mo-Fr 08:00-18:00'; a day left out is closed."),
  availableService: z.array(z.enum(CARE_SERVICES)).describe("What is on site besides consulting rooms."),
  stepFree: z.boolean(),
  parking: z.enum(CARE_PARKING),
});

export const appointmentTypeShape = () => ({
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS),
  name: z.string(),
  description: z.string().describe("Who it is for: a first visit, or a patient the provider has seen."),
  durationMinutes: z.number().int(),
  telehealth: z.boolean(),
  price: z.number().describe("What it costs the signed-in user; the self-pay price for a visitor."),
  priceCurrency: z.string(),
  dueAtBooking: z.number(),
  coverage: z.enum(CARE_COVERAGE_KINDS),
});

export const patientShape = () => ({
  patientId: z.string().optional().describe("A child's id for schedule_appointment; the signed-in user has none and is the default."),
  name: z.string(),
  birthDate: z.string().optional(),
  age: z.number().int().optional(),
});

export const physicianDetailShape = () => ({
  physician: z.object(physicianSummaryShape()),
  bio: z.string().optional(),
  knowsLanguage: z.array(z.string()).optional(),
  minAge: z.number().int().optional().describe("The youngest patient they see, in years."),
  maxAge: z.number().int().optional().describe("The oldest; left out when there is no upper limit."),
  referralRequired: z.boolean().optional().describe("A referral on file is needed to book them."),
  acceptedInsurance: z.array(z.string()).optional().describe("Plan names."),
  insurancePlan: planNamed(),
  locations: z.array(z.object(clinicShape())).optional(),
  appointmentTypes: z.array(z.object(appointmentTypeShape())).optional().describe("The kinds of visit they offer, each way it is held, priced for the signed-in user."),
  patients: z.array(z.object(patientShape())).optional().describe("Signed in: who the account can book for, its holder first."),
});

/** An appointment as a reservation: the catalog's summary, and what this site adds for a visit. */
export const appointmentReservationShape = () => ({
  ...reservationSummaryShape(),
  name: z.string().describe("What is reserved: the kind of visit and who with."),
  freeCancellationUntil: z.string().optional().describe("YYYY-MM-DDTHH:MM: cancelling is free until then. Left out once it is not."),
  appointmentStatus: z.enum(CARE_APPOINTMENT_STATUSES),
  providerName: z.string(),
  physicianId: z.string(),
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS),
  telehealth: z.boolean(),
  underName: z.string().describe("The patient."),
  patientId: z.string().optional().describe("Present when the patient is a child on the account."),
  clinicName: z.string().optional(),
  address: z.object({ streetAddress: z.string(), addressLocality: z.string() }).optional(),
  coverage: z.enum(CARE_COVERAGE_KINDS),
  paidAtBooking: z.number(),
  dueAtVisit: z.number(),
  cancellationFeeNow: z.number().optional().describe("The fee cancelling now carries; 0 while it is free."),
  refundIfCancelledNow: z.number().optional(),
  modifiable: z.boolean().optional(),
  modifiableUntil: z.string().optional().describe("YYYY-MM-DDTHH:MM"),
});

export const scheduledShape = () => ({ ...appointmentReservationShape(), instructions: z.string().optional() });

export const cancelledShape = () => ({
  reservationId: z.string(),
  reservationStatus: z.enum(["ReservationCancelled"]),
  refund: z.object(priceSpecificationShape()),
  penalty: z.object(priceSpecificationShape()).describe("The late cancellation fee: kept from what was paid, or charged."),
});

export const prescriptionShape = () => ({
  prescriptionId: z.string(),
  drugName: z.string(),
  dosageForm: z.string().optional(),
  refillsRemaining: z.number().int(),
  refillableNow: z.boolean(),
  notRefillableReason: z.string().optional().describe("Why not, and what to do instead."),
  nextRefillDate: z.string().describe("YYYY-MM-DD: the first day the next refill can be requested."),
  expires: z.string().optional().describe("YYYY-MM-DD"),
  fillStatus: z.enum(FILL_STATUSES).describe("Of a refill already requested and not yet collected."),
  refillRequestId: z.string().optional(),
  readyDate: z.string().optional().describe("YYYY-MM-DD: the first day the requested refill can be collected."),
  copay: z.object(priceSpecificationShape()).optional().describe("What the pharmacy charges for the requested refill at collection."),
  pharmacy: z.object({ pharmacyId: z.string(), name: z.string() }).optional().describe("Where the requested refill is collected."),
  prescriber: z.string().optional(),
  underName: z.string().describe("The patient."),
  patientId: z.string().optional(),
});

export const refillShape = () => ({
  refillRequestId: z.string(),
  prescriptionId: z.string(),
  refillStatus: z.enum(["submitted", "ready_for_pickup"]),
  estimatedReadyTime: z.string().describe("YYYY-MM-DD: the first day it can be collected."),
  pharmacyName: z.string(),
  copay: z.object(priceSpecificationShape()).describe("Paid at the pharmacy on collection."),
  inNetwork: z.boolean(),
});

export const pharmacyShape = () => ({
  pharmacyId: z.string(),
  name: z.string(),
  address: z.object({ streetAddress: z.string(), addressLocality: z.string() }),
  neighbourhood: z.string().optional(),
  telephone: z.string().optional(),
  openingHours: z.array(z.string()).describe("e.g. 'Mo-Fr 09:00-17:30'; a day left out is closed."),
  inNetwork: z.boolean().optional().describe("In the network of the plan the answer names (insurancePlan): a refill there is at the plan's copay."),
});

export const pharmacyListShape = () => ({ items: z.array(z.object(pharmacyShape())), nextCursor: z.string().optional(), insurancePlan: planNamed() });
