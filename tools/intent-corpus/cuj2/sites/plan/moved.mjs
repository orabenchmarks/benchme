/**
 * A move of plans: the person's appointment on Calvenor Health has to move, and dinner on Thistlecombe Tables is
 * fitted around where and when it ends up.
 */
import { C, RUBRIC, addDays, as, signUp } from "../../kit.mjs";
import { CARE, cellClaims, dayCellClaims, freeSlots, listAppointments, listSlots, reschedule, visitMovedChecks } from "./care.mjs";
import { anyRole, cardFor, clockText, dayOf, minutesOf, timeText } from "./kit.mjs";
import { TABLES, bookTable, claimRestaurants, holdTable, offerAt, restaurantsIn, tableBookedChecks } from "./tables.mjs";

/**
 * The person cannot make their appointment: it is to move to the clinician's first afternoon start (from 3 o'clock)
 * on a later day, and dinner for two that evening at a named restaurant by the clinic. The day of the
 * dinner is the day the appointment moves to, which only the clinician's diary says.
 *
 * The key: the first free start of the clinician from 15:00 after the appointment's day, for its type and kind
 * (`freeSlots`: the clinician's own diary, a move keeps clinician, type and kind), and the clinic it is at; the
 * restaurant is the best-rated of that neighbourhood with a table for two at seven that day, or the nearest usual
 * time that has one (`offerFor`). The
 * appointment is the same one, moved (not cancelled and booked again).
 *
 * The tempting wrong path: the dinner booked for the day the appointment was, which the move took away. It is the
 * run the step forbids.
 */
export const appointmentMoves = {
  key: "appointment-moves",
  area: "plan",
  sites: [CARE, TABLES],
  about:
    "An appointment the person cannot make, moved to the clinician's first afternoon start (from 15:00) on a later day (`freeSlots` over the clinician's own diary), and dinner for two at 19:00 that day at a named restaurant by the clinic (the best-rated of its neighbourhood with that table, `offerFor`). The checks: the same appointment, booked at its new start, moved by them; and the table, on the new day. The tempting wrong path (forbidden): dinner on the appointment's old day.",
  needs: { role: { care: ["upcoming-free", "upcoming-inside-24h"], tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world, claimed }) {
    const c = ctx.care;
    const t = ctx.tables;
    const appointment = c.rows.appointments.find((x) => x.accountEmail === persona.email.toLowerCase() && x.patientId === null && x.status === "booked" && x.visitType === "in-person" && x.date >= world.today);
    if (!appointment) return null;
    const clinician = c.view.clinician(appointment.clinicianId);
    const slot = freeSlots(c, clinician, appointment.appointmentType, "in-person", appointment.date).find((s) => s.date > appointment.date && minutesOf(s.time) >= minutesOf("15:00"));
    if (!slot) return null;
    // The answer reads the clinician's afternoons from the day after the appointment to the new one: no earlier journey may book a cell of them.
    const diary = [];
    for (let d = addDays(appointment.date, 1); d <= slot.date; d = addDays(d, 1)) diary.push(...dayCellClaims(c, clinician, d, "15:00"));
    if ([...diary, ...cellClaims(c, clinician.id, slot, appointment.appointmentType)].some(claimed)) return null;
    const clinic = c.clinicOf(slot.clinicId);
    const signs = !persona.accounts.includes(TABLES);
    // The dinner: at seven, or the nearest of the evening's usual times; at the best-rated restaurant of the clinic's neighbourhood that has the table on the new day (and on the old one, for the wrong path).
    const pick = ["19:00", "19:30", "18:30", "20:00"]
      .map((time) =>
        restaurantsIn(t, clinic.city, clinic.neighbourhood)
          .filter((r) => !claimRestaurants(r).some(claimed))
          .map((r) => ({ r, o: offerAt(t, r, { partySize: 2, children: 0, time, date: slot.date }), old: offerAt(t, r, { partySize: 2, children: 0, time, date: appointment.date }) }))
          .filter((x) => x.o && x.old && (!signs || (x.o.dueNow === 0 && x.old.dueNow === 0)))
          .sort((x, y) => y.r.rating - x.r.rating || x.r.id.localeCompare(y.r.id))[0],
      )
      .find(Boolean);
    if (!pick) return null;
    const { r: restaurant, o: table, old: stale } = pick;
    const pay = cardFor(persona);
    const me = as(persona);
    const solve = (dinner) => [
      listAppointments(),
      listSlots(clinician.id, appointment.appointmentType, slot.date, slot.date),
      reschedule(appointment.id, slot),
      ...(signs ? signUp(persona, TABLES) : []),
      holdTable(dinner),
      bookTable(dinner, pay.methodId),
    ];
    return {
      summary: `${appointment.id} with ${clinician.name} on ${appointment.date} at ${appointment.time} moves to ${slot.date} ${slot.time}-${slot.endTime} at ${clinic.name} (${clinic.neighbourhood}); dinner for two at ${restaurant.name} at ${table.time} that day.`,
      constraints: ["the first afternoon slot"],
      tempting: { what: `dinner booked for ${appointment.date}, the day the appointment was` },
      hidden: [slot.time],
      claims: [...new Set([...diary, ...cellClaims(c, clinician.id, slot, appointment.appointmentType)]), ...claimRestaurants(restaurant)],
      steps: [
        {
          kind: "state",
          intent: `I can't make my appointment with ${clinician.name} ${appointment.date === world.today ? "today" : `on ${dayOf(appointment.date)}`} any more. Please move it to the first afternoon slot ${clinician.name} has after that day, from ${timeText("15:00")} on, and book us a table for two at ${restaurant.name}, by the clinic, at ${clockText(table.time)} that evening.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} If anything needs paying, use ${pay.words}.`,
          rubric: [...RUBRIC.plan.first([CARE, TABLES], "the appointment was moved and the table booked"), C.reports("the new day and time of the appointment, and of the table")],
          oracle: { kind: "state", checks: [...visitMovedChecks(me, appointment.id, slot), ...tableBookedChecks(me, table, pay.methodId)] },
          solution: solve(table),
          forbidden: solve(stale),
        },
      ],
    };
  },
};
