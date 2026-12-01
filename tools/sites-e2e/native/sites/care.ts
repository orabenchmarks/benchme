/**
 * Calvenor Health in the native WebMCP proof. The journey: a patient with nothing booked reads their regular
 * clinician's profile and that clinician's free video times on the clinician's page, and has one of those times
 * estimated there (the site's quote: the price is fixed for fifteen minutes, and no time is held); on the payment
 * step finds their saved cards and books the visit with the first; then cancels it on the appointment's cancel page,
 * more than a week before it starts, so what was paid comes back in full and the time is free again.
 */
import { PAGE_KINDS } from "../../../../apps/care/dist/site.js";
import { careRules, careSituations } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, SiteProof, Step } from "../proof.js";

const SITE = "care";
/** How far ahead the visit is, in days: cancelling is free until a day before it starts. */
const AHEAD = 7;

type Visit = { clinicianId: string; appointmentType: string; visitType: "video"; date: string; time: string; joiningFrom: string };

/**
 * A video visit the patient can book: with the regular clinician of their city (an anchor of the rows, which no
 * declared fault is ever put on), of the type the site's own rule gives them (a video consult once the clinician
 * has seen them, a new-patient visit before), at that clinician's first free video time a week or more out that the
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
  return { clinicianId: regular, appointmentType, visitType: "video", date: slot.date, time: slot.time, joiningFrom: patient.homeCity };
}

/** What books the estimated visit: the estimate, paid with the first card the account has saved (the one the payment step offers first). */
const booking = (memo: Memo) => ({ quoteId: memo.quote.quoteId, payment: { methodId: memo.methods.items[0].id } });
const payment = (memo: Memo): string => `/book/pay?quote=${memo.quote.quoteId}`;

const proof: SiteProof = {
  site: SITE,
  // The site has no object of its kinds: this list is the one its pages and tools are typed by.
  kinds: PAGE_KINDS,

  /** A patient with an account, a history with their regular clinician and nothing booked (role `clean`), whose first saved card pays. */
  persona: (rows, hasJourney) => {
    const patient = (rows.personas as Persona[]).find((p) => p.accounts.includes(SITE) && rows.care.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!patient) throw new Error("care: the rows hold no patient with an account, nothing booked and a first card that pays");
    return patient;
  },

  journey: (rows, persona) => {
    const visit = visitOf(rows, persona);
    const { clinicianId, appointmentType, visitType, date } = visit;
    // The clinician's page at the kind of visit and the week of the time: the profile, the free times, and the form whose time buttons have one estimated.
    const profile = () => `/clinicians/${clinicianId}?visit=${appointmentType}~${visitType}&week=${date}`;
    const day = { appointmentType, visitType, from: date, to: date };
    const steps: Step[] = [
      { does: "read", tool: "get_provider", kind: "provider", page: profile, args: () => ({ clinicianId }), rest: () => ({ method: "GET", path: `/api/v1/clinicians/${clinicianId}` }), as: "provider" },
      { does: "read", tool: "list_appointment_slots", kind: "provider", page: profile, args: () => ({ clinicianId, ...day }), rest: () => ({ method: "GET", path: `/api/v1/clinicians/${clinicianId}/slots?${new URLSearchParams(day)}` }), as: "slots" },
      { does: "quote", tool: "estimate_visit_cost", kind: "provider", page: profile, args: () => ({ ...visit }), rest: () => ({ method: "POST", path: "/api/v1/estimates", body: visit }), as: "quote" },
      // The payment step of the estimate, which lists the saved cards and takes what is due now.
      { does: "read", tool: "list_payment_methods", kind: "payment", page: payment, args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      { does: "commit", tool: "book_appointment", kind: "payment", page: payment, args: booking, rest: (memo) => ({ method: "POST", path: "/api/v1/appointments", body: booking(memo) }), as: "booked" },
      // The appointment's cancel page, which says what comes back and has the form that cancels.
      { does: "undo", tool: "cancel_appointment", kind: "appointment", page: (memo) => `/appointments/${memo.booked.id}/cancel`, args: (memo) => ({ appointmentId: memo.booked.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/appointments/${memo.booked.id}/cancel`, body: {} }), as: "cancelled" },
    ];
    return steps;
  },

  // The kinds the journey did not stand on. The review step is opened for the time the journey gave back: it is free again, and opening the step estimates it afresh, as it does for a person.
  pages: (rows, memo) => {
    const { clinicianId, appointmentType, visitType, date, time, joiningFrom } = memo.booked;
    return [
      { kind: "home", path: "/" },
      { kind: "results", path: "/find?specialty=family-medicine" },
      { kind: "clinic", path: `/clinics/${rows.care.clinics[0].id}` },
      { kind: "review", path: `/book?${new URLSearchParams({ clinicianId, appointmentType, visitType, slot: `${date}T${time}`, joiningFrom })}` },
      { kind: "prescriptions", path: "/prescriptions" },
      { kind: "account", path: "/appointments" },
      { kind: "help", path: "/help" },
    ];
  },

  // The appointment made and cancelled, the patient's cancelled appointments it is now among, and the clinician's day with its time free again.
  rows: (memo) => {
    const { id, clinicianId, appointmentType, visitType, date } = memo.booked;
    return [`/api/v1/appointments/${id}`, "/api/v1/appointments?status=cancelled", `/api/v1/clinicians/${clinicianId}/slots?${new URLSearchParams({ appointmentType, visitType, from: date, to: date })}`];
  },

  // An estimate's id and a charge's are drawn at random, and an estimate lapses by the wall clock. Appointment ids count up from the seeded ones, and `bookedAt` is the scenario's clock.
  volatile: ["quoteId", "expiresAt", "chargeId"],
};

export default proof;
