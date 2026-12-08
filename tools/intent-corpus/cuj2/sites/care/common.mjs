/**
 * Calvenor Health's reference solutions in its `common@1` toolset (apps/care/src/toolsets/common): how each of the
 * site's own calls is made with the WebMCP common-tools catalog's health and reservation tools. One entry per tool of
 * the site's own that a journey calls (../../toolsets.mjs; Larchmere Stays' is the worked example).
 *
 * What differs from the site's own tools, and so from a rename:
 *   - one free start of a clinician, for one kind of visit held one way, is ONE opaque `slotId`
 *     (apps/care/src/toolsets/common/slot-id.ts). A search or a clinician's profile answers with it, priced for the
 *     person; it carries exactly what `estimate_visit_cost` took as fields, so a booking names its slot exactly;
 *   - `schedule_appointment` takes the slot, and prices and books it in one call. An estimate is a read a run may
 *     make to see the price, and not one it must: it is made here as a read of that slot (`expected: false`). An
 *     estimate the site's rules refuse has no call in its place: nothing of common@1 runs the booking rule but the
 *     booking itself, and the review step a person books from shows why the visit cannot be had;
 *   - a visit paid when it is booked is paid with a saved method, the first unless one is named: the person's first
 *     card is not named in the key. A fee a cancellation carries is accepted the same way (`acceptFee`);
 *   - a move is asked for by its new start (`update_reservation`), with the appointment's reference;
 *   - what an account holds about its people has no tool of its own: a search names the plan its `inNetwork` is about
 *     and prices a visit at that plan's copay, a clinician's profile lists who can be booked for, and a booking says
 *     when a referral does not cover it. Nothing is asked first in place of the plan, the children, the referrals,
 *     the list of plans or a help page;
 *   - nobody signs up, confirms an address, signs in, adds a child or types a card through a tool: those calls have
 *     no counterpart (NONE). A child is added on the site's family page.
 */
import { toolsets } from "../../../../../apps/care/dist/mcp/tools.js";
import { medicalSpecialtyOf } from "../../../../../apps/care/dist/toolsets/common/map.js";
import { readSlotId, slotIdOf } from "../../../../../apps/care/dist/toolsets/common/slot-id.js";
import { PLAN_NAMES } from "../../../../../packages/scenarios/dist/sites2/care/vocab.js";
import { call, refOf } from "../../solution.mjs";
import { NONE, defineTranslation, paymentAs } from "../../toolsets.mjs";
import { toolsFromRegistry } from "../../tools.mjs";
import { SITE } from "./kit.mjs";

const TOOLSET = "common@1";
const common = toolsets().list().find((set) => set.id === TOOLSET);
if (!common) throw new Error(`sites/care/common.mjs: the site publishes no ${TOOLSET} toolset`);

const only = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
/** The site's weekdays, orders and ways of being seen in the catalog's words (apps/care/src/toolsets/common/map.ts). */
const DAY_OF = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const SORT_OF = { name: "relevance", earliest: "soonest" };
const telehealthOf = (visitType) => (visitType === undefined ? undefined : visitType === "video");
/** Where a search looks, as a person writes it: the neighbourhood and the city, or the city. */
const placeOf = (a) => (a.neighbourhood && a.city ? `${a.neighbourhood}, ${a.city}` : (a.neighbourhood ?? a.city));
/** A plan by the name a search takes: the site's plans are the same at every seed. */
function planNameOf(planId) {
  if (planId === undefined) return undefined;
  const plan = PLAN_NAMES.find((p) => p.id === planId);
  if (!plan) throw new Error(`no plan ${planId} is taken at Calvenor Health`);
  return plan.name;
}

/** The slot an estimate priced, as the catalog's tools name it: every field of it is the journey's own. */
function slotOf(e) {
  if ([e.clinicianId, e.date, e.time].some((v) => refOf(v) !== undefined)) throw new Error("a slot booked here is one its journey names: its clinician, day and time are given, not read off an earlier answer");
  return slotIdOf({ clinicianId: e.clinicianId, date: e.date, time: e.time, appointmentType: e.appointmentType, visitType: e.visitType });
}

/**
 * The page a person is on to make each call: one where the per-page set registers its tool (and the every-page set
 * registers every tool everywhere). A clinician's page reads the clinician; the review step of a slot books it; the
 * list of appointments lists them, and an appointment's own page moves and cancels it; the prescriptions page lists
 * and refills, and the pharmacies' page finds one.
 */
const id = (v) => encodeURIComponent(String(v ?? ""));
function reviewOf(args) {
  const slot = readSlotId(args.slotId);
  const asked = only({ clinicianId: slot.clinicianId, appointmentType: slot.appointmentType, visitType: slot.visitType, slot: `${slot.date}T${slot.time}`, patientId: args.patientId, joiningFrom: slot.visitType === "video" ? args.location : undefined });
  return `/book?${new URLSearchParams(asked)}`;
}
const PAGE_OF = {
  search_physicians: () => "/find",
  get_physician: (a) => `/clinicians/${id(a.physicianId)}`,
  schedule_appointment: reviewOf,
  list_reservations: () => "/appointments",
  update_reservation: (a) => `/appointments/${id(a.reservationId)}`,
  cancel_reservation: (a) => `/appointments/${id(a.reservationId)}`,
  list_prescriptions: () => "/prescriptions",
  request_refill: () => "/prescriptions",
  search_pharmacies: () => "/pharmacies",
  list_payment_methods: () => "/account/payment-methods",
  remove_payment_method: () => "/account/payment-methods",
};

/** Nothing is asked first in its place (see above): the toolset needs no call where the site's own makes this read. */
const nothingFirst = () => [];

export default defineTranslation({
  toolset: TOOLSET,
  // The same definitions placed page by page: the same calls.
  same: ["common-per-page@1"],
  tools: toolsFromRegistry(common.tools, { site: SITE }),
  calls: {
    // A search the catalog's filters cannot say (a clinic, a day, no referral) is made by what they can say, and read.
    search_providers: (a) => [
      call(
        "search_physicians",
        only({ query: a.name, medicalSpecialty: a.specialty && medicalSpecialtyOf(a.specialty), location: placeOf(a), insurancePlan: planNameOf(a.planId), isAcceptingNewPatients: a.acceptingNewPatients, knowsLanguage: a.language, patientAge: a.seesAge, telehealth: telehealthOf(a.visitType), sort: a.sort && SORT_OF[a.sort], limit: a.limit }),
      ),
    ],
    get_provider: (a) => [call("get_physician", { physicianId: a.clinicianId })],
    // A clinician's free starts for a kind of visit are their profile's open slots.
    list_appointment_slots: (a) => [call("get_physician", only({ physicianId: a.clinicianId, appointmentType: a.appointmentType, telehealth: telehealthOf(a.visitType), startDate: a.from, endDate: a.to, include: ["availability"] }))],
    // The price of one slot is read on the clinician's profile, from that start on that day; the booking prices it again
    // itself. One the rules refuse has nothing in its place: only the booking runs the rule, and its review step says why.
    estimate_visit_cost: (a, c) =>
      c.refused
        ? []
        : [call("get_physician", only({ physicianId: a.clinicianId, appointmentType: a.appointmentType, telehealth: a.visitType === "video", startDate: a.date, endDate: a.date, earliestTime: a.time, include: a.patientId ? ["availability", "patients"] : ["availability"] }), { expected: false })],
    // The visit the estimate priced, booked by its slot: the patient and where a video visit is joined from are the estimate's.
    book_appointment: (a, c, { taken, persona }) => {
      const priced = taken(a.quoteId);
      if (priced?.functionName !== "estimate_visit_cost") throw new Error("book_appointment takes its quote from an earlier estimate_visit_cost: the slot it priced is what schedule_appointment books");
      const e = priced.args;
      return [call("schedule_appointment", only({ slotId: slotOf(e), patientId: e.patientId, location: e.visitType === "video" ? e.joiningFrom : undefined, paymentMethodId: a.payment?.methodId }), { as: paymentAs(a.payment?.methodId, persona) })];
    },
    list_appointments: (a) => [call("list_reservations", only({ timeframe: a.scope }))],
    reschedule_appointment: (a) => {
      if (refOf(a.date) !== undefined || refOf(a.time) !== undefined) throw new Error("a move's new start is one its journey names");
      return [call("update_reservation", { reservationId: a.appointmentId, startTime: `${a.date}T${a.time}` })];
    },
    cancel_appointment: (a, c, { persona }) => [call("cancel_reservation", only({ reservationId: a.appointmentId, acceptFee: a.acceptFee, paymentMethodId: a.payment?.methodId }), { as: paymentAs(a.payment?.methodId, persona) })],
    list_prescriptions: () => [call("list_prescriptions", {})],
    request_refill: (a) => [call("request_refill", { prescriptionId: a.prescriptionId, pharmacyId: a.pharmacyId })],
    list_pharmacies: (a) => [call("search_pharmacies", only({ location: placeOf(a), insurancePlan: planNameOf(a.planId), dayOfWeek: a.openOn && DAY_OF[a.openOn], limit: a.limit }))],
    // A clinic's hours and services are on the profile of a clinician who practises there; the clinics of a city are where its clinicians are.
    list_clinics: (a) => [call("search_physicians", only({ location: placeOf(a), limit: a.limit }))],
    list_payment_methods: () => [call("list_payment_methods", {})],
    remove_payment_method: (a) => [call("remove_payment_method", { paymentMethodId: a.methodId })],
    get_coverage: nothingFirst,
    list_insurance_plans: nothingFirst,
    list_dependants: nothingFirst,
    list_referrals: nothingFirst,
    get_help_topic: nothingFirst,
    // Nobody signs up, confirms an address, signs in, adds a child or types a card through a tool of this toolset.
    sign_up: NONE,
    verify_email: NONE,
    sign_in: NONE,
    add_payment_method: NONE,
    add_dependant: NONE,
  },
  // What a template reads off an answer: a booking by its reference (`from("booked", (a) => a.id)`), a clinician's free starts by their day and time.
  answers: {
    book_appointment: (answer) => ({
      id: answer.reservationId,
      status: answer.appointmentStatus,
      patientId: answer.patientId ?? null,
      clinicianId: answer.physicianId,
      appointmentType: answer.appointmentType,
      visitType: answer.telehealth ? "video" : "in-person",
      date: answer.startTime?.slice(0, 10),
      time: answer.startTime?.slice(11, 16),
      cost: { coverage: answer.coverage, total: answer.totalPrice, paidAtBooking: answer.paidAtBooking, dueAtVisit: answer.dueAtVisit },
    }),
    list_appointment_slots: (answer) => ({
      items: (answer.physician?.availableSlots ?? []).map((s) => ({ clinicianId: answer.physician.physicianId, date: s.startTime.slice(0, 10), time: s.startTime.slice(11, 16), visitType: s.telehealth ? "video" : "in-person", clinicName: s.clinicName ?? null })),
      nextCursor: null,
    }),
  },
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args) ?? "/",
});
