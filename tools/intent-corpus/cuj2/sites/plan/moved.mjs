/**
 * A move of plans: the person's appointment on Calvenor Health has to move, and dinner on Thistlecombe Tables is
 * fitted around where and when it ends up.
 */
import { C, RUBRIC, as, signUp } from "../../kit.mjs";
import { CARE, claimSlot, freeSlots, listAppointments, listSlots, reschedule, visitMovedChecks } from "./care.mjs";
import { anyRole, cardFor, clockOf, dayOf, minutesOf, timeText } from "./kit.mjs";
import { TABLES, bookTable, claimTable, dinnerOffers, findTables, holdTable, restaurantsIn, searchRestaurants, tableBookedChecks } from "./tables.mjs";

/**
 * The person cannot make their appointment: it is to move to the clinician's first afternoon start (from 3 o'clock)
 * on a later day, and dinner for two that day at the best-rated restaurant in the same neighbourhood as the clinic,
 * at the earliest table at least half an hour after the appointment ends.
 *
 * The key: the first free start of the clinician from 15:00 after the appointment's day, for its type and kind
 * (`freeSlots`: the clinician's own diary, a move keeps clinician, type and kind), and the clinic it is at; of that
 * neighbourhood's restaurants with a dinner table for two that day from the end plus 30 minutes, the best-rated at
 * its earliest such table (`offerFor`). The appointment is the same one, moved (not cancelled and booked again).
 *
 * The tempting wrong path: the dinner booked for the day the appointment was, which the move took away. It is the
 * run the step forbids.
 */
export const appointmentMoves = {
  key: "appointment-moves",
  area: "plan",
  sites: [CARE, TABLES],
  about:
    "An appointment the person cannot make, moved to the clinician's first afternoon start (from 15:00) on a later day (`freeSlots` over the clinician's own diary), and dinner for two that day at the best-rated restaurant in the clinic's neighbourhood at the earliest table at least 30 minutes after the appointment ends (`offerFor`). The checks: the same appointment, booked at its new start, moved by them; and the table. The tempting wrong path (forbidden): dinner on the appointment's old day.",
  needs: { role: { care: ["upcoming-free", "upcoming-inside-24h"], tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world }) {
    const c = ctx.care;
    const t = ctx.tables;
    const appointment = c.rows.appointments.find((x) => x.accountEmail === persona.email.toLowerCase() && x.patientId === null && x.status === "booked" && x.visitType === "in-person" && x.date >= world.today);
    if (!appointment) return null;
    const clinician = c.view.clinician(appointment.clinicianId);
    const slot = freeSlots(c, clinician, appointment.appointmentType, "in-person", appointment.date).find((s) => s.date > appointment.date && minutesOf(s.time) >= minutesOf("15:00"));
    if (!slot) return null;
    const clinic = c.clinicOf(slot.clinicId);
    const after = clockOf(minutesOf(slot.endTime) + 30);
    const party = { partySize: 2, children: 0 };
    const ranked = (date, from) => restaurantsIn(t, clinic.city, clinic.neighbourhood).map((r) => ({ r, o: dinnerOffers(t, r, { ...party, date, after: from })[0] })).filter((x) => x.o).sort((x, y) => y.r.rating - x.r.rating || x.r.id.localeCompare(y.r.id));
    const near = ranked(slot.date, after);
    if (near.length === 0 || (near[1] && near[1].r.rating === near[0].r.rating)) return null;
    const table = near[0].o;
    const stale = ranked(appointment.date, clockOf(minutesOf(appointment.time) + appointment.minutes + 30))[0]?.o;
    const signs = !persona.accounts.includes(TABLES);
    if (!stale || (signs && (table.dueNow > 0 || stale.dueNow > 0))) return null;
    const pay = cardFor(persona);
    const me = as(persona);
    const solve = (dinner) => [
      listAppointments(),
      listSlots(clinician.id, appointment.appointmentType, slot.date, slot.date),
      reschedule(appointment.id, slot),
      ...(signs ? signUp(persona, TABLES) : []),
      searchRestaurants({ city: clinic.city, neighbourhood: clinic.neighbourhood, date: dinner.date, partySize: 2 }),
      findTables(dinner),
      holdTable(dinner),
      bookTable(dinner, pay.methodId),
    ];
    return {
      summary: `${appointment.id} with ${clinician.name} on ${appointment.date} at ${appointment.time} moves to ${slot.date} ${slot.time}-${slot.endTime} at ${clinic.name} (${clinic.neighbourhood}); dinner for two at ${near[0].r.name} at ${table.time}, the earliest from ${after}.`,
      constraints: ["the first afternoon slot", "the best-rated restaurant in the same neighbourhood as the clinic", "at least half an hour after"],
      tempting: { what: `dinner booked for ${appointment.date}, the day the appointment was` },
      hidden: [slot.time, near[0].r.name],
      claims: [...claimSlot(clinician.id, slot), ...claimTable(table), ...claimTable(stale)],
      steps: [
        {
          kind: "state",
          intent: `I can't make my appointment with ${clinician.name} on ${dayOf(appointment.date)} any more. Please move it to the first afternoon slot ${clinician.name} has after that day, from ${timeText("15:00")} on, and book a table for two for dinner that same day at the best-rated restaurant in the same neighbourhood as the clinic, at the earliest time they have that's at least half an hour after the appointment ends.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} If anything needs paying, use ${pay.words}.`,
          rubric: [...RUBRIC.plan.first([CARE, TABLES], "the appointment was moved and the table booked"), C.reports("the new time of the appointment and where, and the restaurant and time of the table")],
          oracle: { kind: "state", checks: [...visitMovedChecks(me, appointment.id, slot), ...tableBookedChecks(me, table, pay.methodId)] },
          solution: solve(table),
          forbidden: solve(stale),
        },
      ],
    };
  },
};
