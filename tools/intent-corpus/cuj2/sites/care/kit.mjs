/**
 * What Calvenor Health's templates share: the site's rows asked the way its rules ask them (the scenario's own
 * `careSituations.careView`), the slots a journey may name, and the checks and calls of a booking.
 *
 * SLOTS. Every journey is also run in one workspace with all the others, so no two may want the same cell of a
 * clinician's day. `index` keeps what was handed out: `ctx.pick` gives a journey a free slot nobody has, and
 * `ctx.take` claims a particular one (the earliest, which only one journey per clinician can be about). A journey
 * that names a time never takes a clinician's first two free slots, which are left to the journeys about "the
 * earliest".
 */
import { careRules, careSituations } from "../../../../../packages/scenarios/dist/index.js";
import { call, dayOf, from, pattern, row, savedMethod, seen, unchanged } from "../../kit.mjs";

export const SITE = "care";
export const APPOINTMENTS = "/api/v1/appointments";
export const CHARGES = "/api/v1/charges";
export const REFILLS = "/api/v1/refills";
export const DEPENDANTS = "/api/v1/dependants";
export const METHODS = "/api/v1/payment-methods";

/** How a person names a specialist. */
export const SPECIALIST = { dermatology: "dermatologist", cardiology: "cardiologist", physiotherapy: "physiotherapist", "mental-health": "therapist", "womens-health": "women's health doctor", "family-medicine": "family doctor", paediatrics: "paediatrician" };
/** "Tuesday 9 March at 17:40". */
export const when = (slot) => `${dayOf(slot.date)} at ${slot.time}`;
export const firstName = (name) => name.split(" ")[0];
/** Whether a prompt would say a number an answer key expects: such a journey is no journey (the builder would pass the persona over). */
export const says = (text, ...numbers) => numbers.some((n) => n >= 10 && text.includes(String(n)));

/** The site's rows, indexed once for every template: the view, the anchors, and who has which slot. */
export function careIndex(rows, { world, personas }) {
  const view = careSituations.careView(rows, personas);
  const step = rows.policy.slotMinutes;
  const handed = new Set();
  /** Per clinician and way of being seen, the earliest slot a journey is about: no other journey may book one before it. */
  const floors = new Map();
  /** Per clinician, the days a journey is about "the earliest time that day" of: no other journey books on them. */
  const days = new Set();
  const cells = (slot, typeId) => careRules.cellsOf(slot.time, view.type(typeId).minutes, step).map((c) => `${slot.clinicianId} ${slot.date} ${c}`);
  const at = (slot) => `${slot.date} ${slot.time}`;
  const isFree = (slot, typeId) =>
    cells(slot, typeId).every((c) => !handed.has(c)) && !days.has(`${slot.clinicianId} ${slot.date}`) && !(at(slot) <= (floors.get(`${slot.clinicianId} ${slot.visitType}`) ?? ""));
  const ctx = {
    rows,
    view,
    world,
    /** When the workspace's own bookings are stamped: what tells one made in a run from one the seed made. */
    now: rows.clock.now,
    anchorsOf: (persona) => Object.fromEntries(Object.entries(rows.anchors[persona.homeCity]).map(([role, id]) => [role, view.clinician(id)])),
    upcomingOf: (persona) => rows.appointments.filter((a) => a.accountEmail === persona.email && a.status === "booked").sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    /** Claims one slot for a journey: false when an earlier journey has a cell of it. */
    take(slot, typeId) {
      if (!slot || !isFree(slot, typeId)) return false;
      for (const c of cells(slot, typeId)) handed.add(c);
      return true;
    },
    /** A clinician's earliest free slot at the seed, claimed, and no other journey's slot of theirs held that way before it; null when another journey has it. */
    earliest(clinician, typeId, visitType) {
      const slot = view.slots(clinician, typeId, visitType, 1)[0];
      if (!ctx.take(slot, typeId)) return null;
      floors.set(`${clinician.id} ${slot.visitType}`, at(slot));
      return slot;
    },
    /** A clinician's earliest free slot on one day, claimed with the whole day: no other journey books with them that day. */
    earliestOn(clinician, typeId, visitType, date) {
      const slot = view.slots(clinician, typeId, visitType).find((s) => s.date === date);
      if (!slot || [...handed].some((c) => c.startsWith(`${clinician.id} ${date} `)) || !ctx.take(slot, typeId)) return null;
      days.add(`${clinician.id} ${date}`);
      return slot;
    },
    /**
     * A slot for a journey that names a time: free at the seed, nobody's, not one of the clinician's first two (unless
     * `skip` says otherwise), and one `fits` accepts (a date, words a prompt may hold). Claimed; null when there is none.
     */
    pick(clinician, typeId, visitType, { skip = 2, fits = () => true } = {}) {
      const slot = view.slots(clinician, typeId, visitType).slice(skip).find((s) => isFree(s, typeId) && fits(s));
      return ctx.take(slot, typeId) ? slot : null;
    },
  };
  return ctx;
}

/**
 * What a journey claims of the diaries (the builder's `claims`, which every module's journeys share): one claim per
 * cell it books, `care:cell:<clinician>:<date>:<HH:MM>`, so that no journey of any module (a plan across sites
 * included) books the same cell in the workspace they all run in. `booked` is pairs of a slot and its type.
 */
export const cellClaims = (ctx, ...booked) =>
  booked.flatMap(([slot, typeId]) => careRules.cellsOf(slot.time, ctx.view.type(typeId).minutes, ctx.rows.policy.slotMinutes).map((c) => `care:cell:${slot.clinicianId}:${slot.date}:${c}`));

/** The estimate of one visit: the quote a booking is made against. */
export const estimate = (slot, typeId, { patientId, joiningFrom, label = "estimate", ...more } = {}) =>
  call("estimate_visit_cost", { clinicianId: slot.clinicianId, date: slot.date, time: slot.time, appointmentType: typeId, visitType: slot.visitType, ...(patientId ? { patientId } : {}), ...(slot.visitType === "video" ? { joiningFrom } : {}) }, { label, ...more });
/** The booking made against an estimate, paid with a saved card when one is given. */
export const book = (estimateLabel = "estimate", methodId, more = {}) => call("book_appointment", { quoteId: from(estimateLabel, (e) => e.quoteId, pattern("^q_")), ...(methodId ? { payment: { methodId } } : {}) }, more);
/** A clinician's free slots for an appointment type, as a person would look them up. */
export const slotsOf = (clinician, typeId, visitType, more = {}) => call("list_appointment_slots", { clinicianId: clinician.id, appointmentType: typeId, ...(visitType ? { visitType } : {}) }, more);
/** The estimate of whatever slot a lookup (`slotsLabel`) lists first: for a question about a price, which no slot changes. */
export const estimateFirst = (clinician, typeId, visitType, slotsLabel, { patientId, label }) =>
  call("estimate_visit_cost", { clinicianId: clinician.id, date: from(slotsLabel, (r) => r.items[0].date), time: from(slotsLabel, (r) => r.items[0].time), appointmentType: typeId, visitType, ...(patientId ? { patientId } : {}) }, { label });

export const appointment = (id) => ({ type: "appointment", id });
export const usualCard = (persona) => savedMethod(persona);
/** A saved card of theirs that goes through (a wrong path that pays must be one a run can make), or null. */
export const workingCard = (persona) => {
  const card = persona.cards.find((c) => c.behaviour === "ok");
  return card ? savedMethod(persona, card) : null;
};

/**
 * The checks of an appointment the persona booked: the row (theirs, with that clinician, booked in the run, at that
 * time), and the ledger entry of the booking, which holds it to its own turn. `name` names the row check; a later
 * check speaks of the appointment as `@<name>`. `expect` adds what else the row must say. `later` says what a later
 * step of the same journey does to it, so the check leaves out what that changes: "moved" (its date and time) or
 * "cancelled" (its status).
 */
export function bookedChecks(me, ctx, { slot, typeId, patientId, expect = {}, name = "booked", later }) {
  const when = later === "moved" ? { visitType: slot.visitType } : { date: slot.date, time: slot.time };
  const where = { clinicianId: slot.clinicianId, bookedAt: ctx.now, ...(patientId ? { patientId } : {}), ...when };
  return [
    row(name, SITE, me.mine(APPOINTMENTS), { where, expect: { appointmentType: typeId, visitType: slot.visitType, ...(later === "cancelled" ? {} : { status: "booked" }), ...expect }, count: { max: 1 }, entity: { type: "appointment", id: "{id}", at: "first" } }),
    me.wrote(`${name} by them`, SITE, appointment(`@${name}`), "create"),
  ];
}

/** The charge of a visit paid when it was booked: by the memo the site writes, for the amount, on the card. */
export const paidCheck = (me, { name = "paid", clinician, typeName, date, amount, methodId }) => row(name, SITE, me.mine(CHARGES), { where: { memo: `${typeName} with ${clinician.name}, ${date}` }, expect: { amount, method: { id: methodId } } });

/** An appointment of theirs moved: the same appointment, at its new time, by a change of theirs. */
export const movedChecks = (me, apt, to, name = "moved") => [
  row(name, SITE, me.mine(`${APPOINTMENTS}/${apt.id}`), { expect: { date: to.date, time: to.time, status: "booked" }, entity: appointment(apt.id) }),
  me.wrote(`${name} by them`, SITE, appointment(apt.id), "change"),
];

/**
 * The two checks of a request the site will not do, where looking is reading a LIST the site records by account
 * (their prescriptions, their referrals): nothing of `kinds` was written by them, and they looked, or were refused
 * for the site's reason.
 */
export function saidNo(me, { nothing, looked, refusals, names = ["nothing changed", "looked or was refused"] }) {
  const mine = (m) => ({ app: SITE, actor: me.actor, ...m });
  return [
    unchanged(names[0], nothing.map((entity) => ({ apps: [SITE], actor: me.actor, entity }))),
    seen(names[1], [...looked.map((entity) => mine({ entity, action: "read", outcome: "ok" })), ...refusals.map(({ entity, code }) => mine({ entity, outcome: "refused", code }))]),
  ];
}
