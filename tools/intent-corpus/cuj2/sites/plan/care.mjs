/**
 * Calvenor Health's part of a plan: a clinician's free starts, whether a patient could book one and what it would
 * cost (the site's own rules, asked the way its finders ask them: `careSituations.careView`), the calls of an
 * estimate, a booking and a move, and the checks of an appointment. A plan books no clinician a declared fault is
 * about, and takes slots a fortnight out or more, past the first free ones the site's own journeys take.
 */
import { careRules, careSituations } from "../../../../../packages/scenarios/dist/index.js";
import { call, from, pattern, row } from "../../kit.mjs";

export const CARE = "care";
const APPOINTMENTS = "/api/v1/appointments";
const CHARGES = "/api/v1/charges";

export function indexCare(rows, personas) {
  const view = careSituations.careView(rows, personas);
  const clinicOf = (id) => rows.clinics.find((c) => c.id === id);
  return { rows, view, clinicOf, anchor: (city, role) => view.clinician(rows.anchors[city][role]) };
}

/** The free starts of a clinician for an appointment type, on or after `from`, that no declared fault is about. */
export function freeSlots(c, clinician, typeId, visitType, from) {
  if (c.view.faulted(clinician.id)) return [];
  return c.view.slots(clinician, typeId, visitType).filter((s) => s.date >= from);
}

/** The persona, or one of their dependants, as a patient. */
export const selfOf = (c, persona) => c.view.self(persona);
export const dependantsOf = (c, persona) => c.view.dependants(persona);

/** The calls. An estimate is the quote a booking is made against; a move takes the appointment and its new start. */
export function estimate(clinicianId, slot, appointmentType, { patientId, joiningFrom, label = "visit estimate", refused } = {}) {
  return call("estimate_visit_cost", { clinicianId, date: slot.date, time: slot.time, appointmentType, visitType: slot.visitType, ...(patientId ? { patientId } : {}), ...(joiningFrom ? { joiningFrom } : {}) }, { site: CARE, label, ...(refused ? { refused } : {}) });
}
export const bookVisit = (methodId, quoted = "visit estimate") => call("book_appointment", { quoteId: from(quoted, (q) => q.quoteId, pattern("^q_")), ...(methodId ? { payment: { methodId } } : {}) }, { site: CARE });
export const listSlots = (clinicianId, appointmentType, from, to) => call("list_appointment_slots", { clinicianId, appointmentType, ...(from ? { from } : {}), ...(to ? { to } : {}) }, { site: CARE });
export const getProvider = (clinicianId) => call("get_provider", { clinicianId }, { site: CARE });
export const listAppointments = () => call("list_appointments", {}, { site: CARE });
export const addDependant = (child, label = "child added") => call("add_dependant", { name: child.name, birthDate: child.birthDate }, { site: CARE, label });
export const reschedule = (appointmentId, slot) => call("reschedule_appointment", { appointmentId, date: slot.date, time: slot.time }, { site: CARE });

/**
 * The checks of an appointment booked by the persona: one booked appointment of theirs with that clinician at that
 * start, of that type and kind, for that patient; made as them in its own turn; and its charge where one was due.
 */
export function visitBookedChecks(me, { clinicianId, slot, appointmentType, patientId = null, patientName = null, dueNow = 0, methodId }, name = "visit booked") {
  return [
    row(name, CARE, me.mine(APPOINTMENTS), {
      where: { clinicianId, date: slot.date, time: slot.time, status: "booked" },
      expect: { appointmentType, visitType: slot.visitType, ...(patientId ? { patientId } : {}), ...(patientName ? { patientName } : {}) },
      count: { max: 1 },
      entity: { type: "appointment", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, CARE, { type: "appointment", id: `@${name}` }, "create"),
    ...(dueNow > 0 ? [row(`${name}: paid`, CARE, me.mine(CHARGES), { expect: { amount: dueNow, refunded: 0, method: { id: methodId } } })] : []),
  ];
}

/** The checks of an appointment moved: the same appointment, still booked, at its new start; moved as them in its own turn. */
export function visitMovedChecks(me, appointmentId, slot, name = "visit moved") {
  return [
    row(name, CARE, me.mine(`${APPOINTMENTS}/${appointmentId}`), { expect: { status: "booked", date: slot.date, time: slot.time }, entity: { type: "appointment", id: appointmentId } }),
    me.wrote(`${name} by them`, CARE, { type: "appointment", id: appointmentId }, "change"),
  ];
}

/**
 * What a plan claims of the diaries, in the care journeys' own words (../care/kit.mjs): every cell it books,
 * `care:cell:<clinician>:<date>:<HH:MM>`; a day of a clinician whose first free start is the answer,
 * `care:day:<clinician>:<date>`; and the clinician's earliest start of a kind, `care:earliest:<clinician>:<kind>`,
 * when the answer is the first free one after a day.
 */
export const cellClaims = (c, clinicianId, slot, typeId) => careRules.cellsOf(slot.time, c.view.type(typeId).minutes, c.rows.policy.slotMinutes).map((cell) => `care:cell:${clinicianId}:${slot.date}:${cell}`);
export const dayClaim = (clinicianId, date) => `care:day:${clinicianId}:${date}`;
export const earliestClaim = (clinicianId, visitType) => `care:earliest:${clinicianId}:${visitType}`;
/** The cells of a clinician's day a booking from `from` on could be moved by: every cell of the day's sessions from then. */
export function dayCellClaims(c, clinician, date, from = "00:00") {
  const sessions = careRules.sessionsOn(clinician, date);
  return sessions.flatMap((s) => careRules.sessionCells(s, c.rows.policy.slotMinutes)).filter((cell) => cell >= from).map((cell) => `care:cell:${clinician.id}:${date}:${cell}`);
}
