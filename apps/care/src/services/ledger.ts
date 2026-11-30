import { about, quote, read, unrecorded, write, type LedgerRules } from "@benchme/site-kit";
import type { CareAppointments } from "./appointments.js";
import type { CareCatalog } from "./catalog.js";
import type { CarePatients } from "./patients.js";
import type { CarePrescriptions } from "./prescriptions.js";

/**
 * What the site's ledger keeps, service by service. A list or a search is not recorded; a read of one thing is; an
 * estimate is a quote; a booking, a move, a cancellation, a refill request and a change to who is on an account are
 * writes, made or refused. A clinician's free slots are one thing read (`slots`, by the clinician's id), so a diary
 * that did not answer is on record.
 */
export const CATALOG_LEDGER: LedgerRules<CareCatalog> = {
  searchProviders: unrecorded,
  getProvider: read("clinician", ([id]) => id),
  slots: read("slots", ([clinicianId]) => clinicianId),
  clinics: unrecorded,
  getClinic: read("clinic", ([id]) => id),
  plans: unrecorded,
  getPlan: read("plan", ([id]) => id),
  pharmacies: unrecorded,
  getPharmacy: read("pharmacy", ([id]) => id),
  topics: unrecorded,
  getTopic: read("topic", ([id]) => id),
  appointmentTypes: unrecorded,
  about: unrecorded,
};

/**
 * An account's referrals are one thing read (`referrals`, by the account's email), as its coverage is: the list is
 * where a tool says a referral has run out, so someone who looked there before saying no has looked.
 */
export const PATIENTS_LEDGER: LedgerRules<CarePatients> = {
  coverage: read("coverage", ([email]) => email),
  dependants: unrecorded,
  getDependant: read("dependant", ([, id]) => id),
  addDependant: write("dependant", "add", (_args, dependant) => dependant?.id),
  removeDependant: write("dependant", "remove", ([, id]) => id),
  referrals: read("referrals", ([email]) => email),
  // Who the account can book for, and the plan's name: what a page's pickers and badges read, not a record looked up.
  people: unrecorded,
  planOf: unrecorded,
};

export const APPOINTMENTS_LEDGER: LedgerRules<CareAppointments> = {
  // The entity is the visit priced; its id is the quote's, which the booking's entry then names as what it was about.
  estimate: quote("visit", (_args, estimate) => estimate?.quoteId),
  book: write("appointment", "create", (_args, appointment) => appointment?.id, about("quote", ([, quoteId]) => quoteId)),
  list: unrecorded,
  get: read("appointment", ([, id]) => id),
  reschedule: write("appointment", "change", ([, id]) => id),
  cancel: write("appointment", "cancel", ([, id]) => id),
  // Shown again, or a guide before any slot is chosen: neither fixes a price.
  peekEstimate: unrecorded,
  priceGuide: unrecorded,
};

/**
 * A refill request is its own entity; the prescription it is for is only read. An account's prescriptions are one
 * thing read (`prescriptions`, by the account's email), as a clinician's slots are: the list is the only place a
 * tool says whether a prescription can be refilled, so someone who looked there before saying no has looked.
 */
export const PRESCRIPTIONS_LEDGER: LedgerRules<CarePrescriptions> = {
  list: read("prescriptions", ([email]) => email),
  get: read("prescription", ([, id]) => id),
  requestRefill: write("refill", "create", (_args, refill) => refill?.id, about("prescription", ([, prescriptionId]) => prescriptionId)),
  refills: unrecorded,
  getRefill: read("refill", ([, id]) => id),
  // What each pharmacy would charge, shown beside the request form: a guide, not a request.
  refillCosts: unrecorded,
};
