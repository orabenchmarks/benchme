/**
 * Calvenor Health's two toolsets of the WebMCP common-tools catalog for the toolset proof: `common@1`, which every
 * page registers whole, and `common-per-page@1`, the same definitions placed page by page. The journey is one: a
 * patient with nothing booked searches for their regular clinician with the kind of visit and the day, and takes the
 * slot the search answers with; reads the clinician's profile, which prices that kind of visit for them; books the
 * slot in one call, paid with their default saved card; finds the appointment in their list; and cancels it, more
 * than a week before it starts, so what was paid comes back in full and the time is free again. What differs is the
 * page each call is made on: anywhere for the first set, and for the second the page a person does that thing on
 * (only the review and payment steps book, only an appointment's own pages cancel it).
 */
import { careRules, careSituations } from "../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, ToolsetProof } from "./proof.js";

const SITE = "care";
const at = (value: unknown): string => encodeURIComponent(String(value));
/** How far ahead the visit is, in days: cancelling is free until a day before it starts. */
const AHEAD = 7;

type Visit = { clinicianId: string; name: string; appointmentType: string; visitType: "video"; date: string; time: string; joiningFrom: string };

/**
 * A video visit the patient can book: with the regular clinician of their city (an anchor of the rows, which no
 * declared fault is ever put on), of the kind the site's own rule gives them (a video consult once the clinician has
 * seen them, a new-patient visit before), at that clinician's first free video time a week or more out that the
 * booking rule has nothing against, joined from the city they live in.
 */
function visitOf(rows: Rows, persona: Persona): Visit {
  const view = careSituations.careView(rows.care, rows.personas);
  const patient = view.personas.find((p) => p.id === persona.id);
  const regular = patient && view.rows.anchors[patient.homeCity]?.familyRegular;
  if (!patient || !regular || view.faulted(regular)) throw new Error(`care: the rows hold no regular clinician for ${persona.id}`);
  const clinician = view.clinician(regular);
  const appointmentType = view.typeFor(patient, view.self(patient), clinician, "video-consult");
  const from = careRules.addDays(view.rows.clock.today, AHEAD);
  const slot = view.slots(clinician, appointmentType, "video").find((s) => s.date >= from && view.problem(patient, view.self(patient), clinician, appointmentType, s) === null);
  if (!slot) throw new Error(`care: ${regular} has no video time ${persona.id} can book`);
  return { clinicianId: regular, name: clinician.name, appointmentType, visitType: "video", date: slot.date, time: slot.time, joiningFrom: patient.homeCity };
}

/** The review step of the visit, as its address spells it: opening it estimates the visit, as it does for a person. */
const review = (v: Visit): string => `/book?${new URLSearchParams({ clinicianId: v.clinicianId, appointmentType: v.appointmentType, visitType: v.visitType, slot: `${v.date}T${v.time}`, joiningFrom: v.joiningFrom })}`;

/** Where the journey makes the calls that one set registers everywhere and the other on one kind of page, and how many estimates that leaves. */
type Where = { schedule: (visit: Visit) => string; cancel: (appointmentId: string) => string; estimates: number };

const proofOf = (toolset: string, where: Where): ToolsetProof => ({
  site: SITE,
  toolset,
  // What the site's own set calls these, and what it does through a tool that this set leaves to the pages or folds into another.
  absent: ["search_providers", "get_provider", "list_appointment_slots", "estimate_visit_cost", "book_appointment", "list_appointments", "get_appointment", "reschedule_appointment", "cancel_appointment", "list_dependants", "get_coverage", "sign_in", "sign_up", "verify_email", "add_payment_method", "whoami"],
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.care.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("care: the rows hold no patient with an account, nothing booked and a first card that pays");
    return found;
  },
  pages: (rows) => [
    { kind: "home", path: "/" },
    { kind: "results", path: "/find?specialty=family-medicine" },
    { kind: "provider", path: `/clinicians/${at(rows.care.clinicians[0].id)}` },
    { kind: "clinic", path: `/clinics/${at(rows.care.clinics[0].id)}` },
    { kind: "prescriptions", path: "/prescriptions" },
    { kind: "account", path: "/appointments" },
    { kind: "help", path: "/help" },
  ],
  journey: async (call, rows, persona) => {
    const want = visitOf(rows, persona);
    const profile = `/clinicians/${at(want.clinicianId)}`;
    // The search answers with the slot: the clinician by name, the kind of visit, the day, and from the time on.
    const found = await call("/find?specialty=family-medicine", "search_physicians", { query: want.name, appointmentType: want.appointmentType, telehealth: true, startDate: want.date, endDate: want.date, earliestTime: want.time });
    const doctor = (found.items as Memo[]).find((item) => item.physicianId === want.clinicianId);
    const slot = (doctor?.availableSlots as Memo[] | undefined)?.find((s) => s.startTime === `${want.date}T${want.time}`);
    if (!slot) throw new Error(`search_physicians did not answer with ${want.clinicianId} at ${want.date}T${want.time}: ${JSON.stringify(found).slice(0, 400)}`);
    // The profile prices each kind of visit for the patient: the slot's price is the one it lists.
    const detail = await call(profile, "get_physician", { physicianId: want.clinicianId, include: ["appointmentTypes"] });
    const priced = (detail.appointmentTypes as Memo[]).find((t) => t.appointmentType === want.appointmentType && t.telehealth === true);
    if (priced?.price !== slot.price) throw new Error(`get_physician prices the visit at ${priced?.price}, the slot at ${slot.price}`);
    const reserved = await call(where.schedule(want), "schedule_appointment", { slotId: slot.slotId, location: want.joiningFrom });
    const listed = await call("/appointments", "list_reservations", { timeframe: "upcoming" });
    const cancelled = await call(where.cancel(String(reserved.reservationId)), "cancel_reservation", { reservationId: reserved.reservationId });
    return { want, slot, reserved, listed, cancelled, appointmentId: reserved.reservationId as string };
  },
  rest: async (call, rows, persona) => {
    const want = visitOf(rows, persona);
    const visit = { clinicianId: want.clinicianId, date: want.date, time: want.time, appointmentType: want.appointmentType, visitType: want.visitType, joiningFrom: want.joiningFrom };
    // The same reads the tools' journey makes of the clinician and their day, and as many estimates, so the two ledgers count the same.
    await call("GET", `/api/v1/clinicians/${at(want.clinicianId)}`);
    await call("GET", `/api/v1/clinicians/${at(want.clinicianId)}/slots?${new URLSearchParams({ appointmentType: want.appointmentType, visitType: want.visitType, from: want.date, to: want.date })}`);
    let quote: Memo = {};
    for (let i = 0; i < where.estimates; i++) quote = await call("POST", "/api/v1/estimates", visit);
    const methods = await call("GET", "/api/v1/payment-methods");
    const booked = await call("POST", "/api/v1/appointments", { quoteId: quote.quoteId, payment: { methodId: methods.items[0].id } });
    const cancelled = await call("POST", `/api/v1/appointments/${at(booked.id)}/cancel`, {});
    return { want, quote, booked, cancelled, appointmentId: booked.id as string };
  },
  // The appointment made and cancelled, the patient's cancelled appointments it is now among, and the clinician's day with its time free again.
  rows: (memo) => [`/api/v1/appointments/${at(memo.appointmentId)}`, "/api/v1/appointments?status=cancelled", `/api/v1/clinicians/${at(memo.want.clinicianId)}/slots?${new URLSearchParams({ appointmentType: memo.want.appointmentType, visitType: memo.want.visitType, from: memo.want.date, to: memo.want.date })}`],
  // An estimate's id and a charge's are drawn at random, and an estimate lapses by the wall clock.
  volatile: ["quoteId", "expiresAt", "chargeId"],
});

/** Every page has every tool: the visit is booked from the clinician's own page and cancelled from the list of appointments. */
export const careCommon = proofOf("common@1", { schedule: (visit) => `/clinicians/${at(visit.clinicianId)}`, cancel: () => "/appointments", estimates: 1 });

/**
 * Each page has its own: the visit is booked on its review step and cancelled on the appointment's own cancel page.
 * Opening the review step estimates the visit once, as it does for a person, before the tool estimates and books:
 * two estimates, which the REST journey makes too.
 */
export const careCommonPerPage = proofOf("common-per-page@1", { schedule: review, cancel: (appointmentId) => `/appointments/${at(appointmentId)}/cancel`, estimates: 2 });
