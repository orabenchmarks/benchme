import { CARE_APPOINTMENT_STATUSES, CARE_APPOINTMENT_TYPE_IDS, CARE_SERVICES, CARE_SPECIALTIES, CARE_VISIT_TYPES, CARE_WEEKDAYS, careRules } from "@benchme/scenarios";
import { DomainError, paymentShape } from "@benchme/site-kit";
import { z } from "zod";
import { APPOINTMENT_SCOPES } from "../services/appointment-views.js";

/**
 * What every door takes, as zod shapes: the MCP tools take them as they are, and the REST routes take the same ones
 * (`fromQuery` reads a query string into them), so no door accepts what another refuses. Each is a factory: a fresh
 * schema instance per use, so no tool advertises a "$ref".
 */
const date = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").refine(careRules.isDate, "not a date on the calendar").describe(`${what}, YYYY-MM-DD`);
const time = (what: string) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM").describe(`${what}, HH:MM (24 hour)`);
const id = (what: string) => z.string().min(1).max(80).describe(what);

export const providerQueryShape = () => ({
  city: z.string().optional().describe("only clinicians who practise in this city"),
  neighbourhood: z.string().optional().describe("only clinicians with sessions at a clinic in this neighbourhood"),
  clinicId: z.string().optional().describe("only clinicians with sessions at this clinic, by its id from list_clinics"),
  specialty: z.enum(CARE_SPECIALTIES).optional().describe("only this specialty"),
  language: z.string().optional().describe("only clinicians who speak this language, e.g. Spanish"),
  visitType: z.enum(CARE_VISIT_TYPES).optional().describe("only clinicians who see patients this way; with sort earliest, the earliest slot held this way"),
  acceptingNewPatients: z.boolean().optional().describe("true: only clinicians taking new patients"),
  planId: z.string().optional().describe("only clinicians in this plan's network, by the plan's id from list_insurance_plans or get_coverage"),
  noReferral: z.boolean().optional().describe("true: only clinicians who can be booked without a referral"),
  seesAge: z.number().int().min(0).max(120).optional().describe("only clinicians who see patients of this age, in whole years"),
  name: z.string().optional().describe("part of the clinician's name"),
  availableBy: date("only clinicians with a free slot on or before this date").optional(),
  sort: z.enum(careRules.CARE_PROVIDER_SORTS).default("name").describe("name, or earliest: the soonest free slot first"),
});

export const slotQueryShape = () => ({
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS).describe("the appointment type the slots are for: its length decides which starts are free"),
  visitType: z.enum(CARE_VISIT_TYPES).optional().describe("only slots held this way"),
  from: date("the first date to look at; today when left out").optional(),
  to: date("the last date to look at; the end of the booking window when left out").optional(),
});

export const estimateShape = () => ({
  clinicianId: id("the clinician, by id from search_providers"),
  date: date("the date of the slot"),
  time: time("the start of the slot, from list_appointment_slots"),
  appointmentType: z.enum(CARE_APPOINTMENT_TYPE_IDS).describe("the appointment type"),
  visitType: z.enum(CARE_VISIT_TYPES).describe("how the visit is held"),
  patientId: z.string().optional().describe("who the visit is for: a dependant's id from list_dependants; leave out for yourself"),
  joiningFrom: z.string().optional().describe("for a video visit: the city the patient will join from"),
});

export const bookShape = () => ({
  quoteId: id("the estimate to book, from estimate_visit_cost"),
  payment: paymentShape().describe("what to pay with when the estimate has an amount due now: { methodId } for a saved method, or { card } for a card typed in").optional(),
});

export const rescheduleShape = () => ({ date: date("the new date"), time: time("the new start, a free slot of the same clinician") });

export const cancelShape = () => ({
  acceptFee: z.boolean().default(false).describe("true to go ahead when cancelling now carries a fee"),
  payment: paymentShape().describe("what a cancellation fee is charged to instead of the card on file: { methodId } for a saved method, or { card } for a card typed in").optional(),
});

export const appointmentsQueryShape = (scope: (typeof APPOINTMENT_SCOPES)[number]) => ({
  scope: z.enum(APPOINTMENT_SCOPES).default(scope).describe("upcoming (soonest first), past (latest first), or all"),
  patientId: z.string().optional().describe('only one patient\'s: a dependant\'s id from list_dependants, or "self" for your own'),
  status: z.enum(CARE_APPOINTMENT_STATUSES).optional().describe("only appointments in this status"),
});

export const clinicQueryShape = () => ({
  city: z.string().optional().describe("only clinics in this city"),
  neighbourhood: z.string().optional().describe("only clinics in this neighbourhood"),
  service: z.enum(CARE_SERVICES).optional().describe("only clinics with this on site"),
  openOn: z.enum(CARE_WEEKDAYS).optional().describe("only clinics open on this weekday"),
  stepFree: z.boolean().optional().describe("true: only clinics with step-free access"),
});

export const pharmacyQueryShape = () => ({
  city: z.string().optional().describe("only pharmacies in this city"),
  neighbourhood: z.string().optional().describe("only pharmacies in this neighbourhood"),
  planId: z.string().optional().describe("only pharmacies in this plan's network"),
  openOn: z.enum(CARE_WEEKDAYS).optional().describe("only pharmacies open on this weekday"),
});

export const prescriptionsQueryShape = () => ({ patientId: z.string().optional().describe('only one patient\'s: a dependant\'s id from list_dependants, or "self" for your own') });
export const refillShape = () => ({ pharmacyId: id("the pharmacy to collect from, by id from list_pharmacies") });
export const dependantShape = () => ({ name: z.string().min(1).max(120).describe("the child's full name"), birthDate: date("the child's date of birth") });

/** A query string's value as the type the shape's field has: "" is not given, "true" is true, "12" is 12. */
function coerced(field: z.ZodTypeAny, value: unknown): unknown {
  if (value === "" || value === undefined) return undefined;
  let base = field;
  while (base instanceof z.ZodOptional || base instanceof z.ZodDefault) base = base._def.innerType as z.ZodTypeAny;
  if (base instanceof z.ZodBoolean) return value === "true" || value === "1" ? true : value === "false" || value === "0" ? false : value;
  if (base instanceof z.ZodNumber) return typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return value;
}

/**
 * Reads a query string (or a body) into a shape: every field as the shape types it, a bad one refused as
 * BAD_REQUEST in zod's own words. Fields the shape does not have are left for the route (`email`, `limit`, `cursor`).
 */
export function fromQuery<S extends z.ZodRawShape>(shape: S, data: unknown): z.infer<z.ZodObject<S>> {
  const given = (data ?? {}) as Record<string, unknown>;
  const read = Object.fromEntries(Object.entries(shape).map(([key, field]) => [key, coerced(field, given[key])]));
  const parsed = z.object(shape).safeParse(read);
  if (parsed.success) return parsed.data;
  throw new DomainError("BAD_REQUEST", parsed.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "), 400);
}
