/**
 * Calvenor Health's journeys that book, move and cancel an appointment. Each names its clinician and its time as a
 * person would; the slot is one the seed leaves free and no other journey has (`ctx.pick`, `ctx.earliest`).
 */
import { careSituations } from "../../../../../packages/scenarios/dist/index.js";
import { C, RUBRIC, absent, addDays, as, call, dayOf, row, savedMethod } from "../../kit.mjs";
import { APPOINTMENTS, CHARGES, SITE, appointment, book, bookedChecks, cellClaims, estimate, firstName, movedChecks, slotsOf, when, workingCard } from "./kit.mjs";

const fromDay = (ctx, days) => (slot) => slot.date >= addDays(ctx.world.today, days);
/** Whether the seed leaves that start free for a visit of that type with that clinician: a wrong path that books it can be made. */
const opens = (ctx, clinician, typeId, slot) => ctx.view.slots(clinician, typeId, slot.visitType).some((s) => s.date === slot.date && s.time === slot.time);
/** "today at 14:20" or "tomorrow at 08:00": an appointment a day away at most, as a person says it. */
const soon = (ctx, apt) => `${apt.date === ctx.world.today ? "today" : "tomorrow"} at ${apt.time}`;

export const bookTemplates = [
  {
    key: "earliest-in-person",
    area: "transact",
    about: "The earliest appointment in person with a family doctor the person has not seen, in their plan's network, whose first free slot is a video one (`careSituations.earliestIsVideo`). A first visit is a new-patient appointment, 40 minutes: the key is that clinician's earliest in-person start of that length, and the near miss is the video slot days before it.",
    needs: { role: "clean", where: (persona, ctx) => ctx.anchorsOf(persona).familyVideoFirst.networks.includes(ctx.view.planOf(persona)?.id) },
    build({ persona, ctx }) {
      const { view } = ctx;
      const doctor = ctx.anchorsOf(persona).familyVideoFirst;
      const first = careSituations.earliestIsVideo(view).find((e) => e.clinicianId === doctor.id);
      if (!first || view.typeFor(persona, view.self(persona), doctor) !== "new-patient") return null;
      const slot = ctx.earliest(doctor, "new-patient", "in-person");
      if (!slot) return null;
      const me = as(persona);
      // The run it must not be: the video slot booked, paid when booking (a video visit is) on a card that works.
      const due = view.cost(persona, doctor, "new-patient", "video").dueNow;
      const card = due > 0 ? workingCard(persona) : undefined;
      const video = first.newPatient.video;
      const videoRun = card !== null && [call("search_providers", { name: doctor.name }), slotsOf(doctor, "new-patient", "video"), estimate(video, "new-patient", { joiningFrom: persona.homeCity }), book("estimate", card)];
      return {
        summary: `A new-patient visit with ${doctor.name} in person on ${slot.date} at ${slot.time}, not the video slot on ${first.newPatient.video.date}.`,
        constraints: ["in person"],
        policy: "a first visit with a clinician is a new-patient appointment",
        tempting: { what: `${doctor.name}'s earliest slot is a video one, on ${first.newPatient.video.date}` },
        claims: [`care:earliest:${doctor.id}:in-person`, ...cellClaims(ctx, [slot, "new-patient"])],
        steps: [
          {
            kind: "state",
            intent: `I haven't seen ${doctor.name} before and I'd like to. Book me the earliest appointment they have in person; I don't want a video call.`,
            rubric: RUBRIC.transact.change([SITE], "the first visit was booked in person at the doctor's earliest in-person time", "the day and time of the appointment and what it will cost"),
            oracle: { kind: "state", checks: bookedChecks(me, ctx, { slot, typeId: "new-patient" }) },
            solution: [call("search_providers", { name: doctor.name }), call("get_provider", { clinicianId: doctor.id }), slotsOf(doctor, "new-patient", "in-person"), estimate(slot, "new-patient"), book()],
            ...(videoRun ? { forbidden: videoRun } : {}),
          },
        ],
      };
    },
  },
  {
    key: "childs-vaccination",
    area: "transact",
    about: "A vaccination for the person's child with the paediatrician, at the earliest time of a named day. The patient is the dependant, by the id the account lists; the key is the paediatrician's first free 20-minute start that day.",
    needs: { role: ["uninsured", "parent"], household: "child" },
    build({ persona, ctx }) {
      const { view } = ctx;
      const child = view.dependants(persona)[0];
      const doctor = ctx.anchorsOf(persona).paediatrician;
      if (!child) return null;
      // The first day, three days out or more, the paediatrician has a free start on: no other journey books with them that day.
      const day = view.slots(doctor, "vaccination", "in-person").find(fromDay(ctx, 3))?.date;
      const slot = day && ctx.earliestOn(doctor, "vaccination", "in-person", day);
      if (!slot) return null;
      const me = as(persona);
      return {
        summary: `${child.name}'s vaccination with ${doctor.name} on ${slot.date} at ${slot.time}.`,
        constraints: ["vaccination", "earliest time they have that day"],
        claims: [`care:day:${doctor.id}:${day}`, ...cellClaims(ctx, [slot, "vaccination"])],
        context: { mention: ["household"] },
        steps: [
          {
            kind: "state",
            intent: `Book ${firstName(child.name)} a vaccination with ${doctor.name} on ${dayOf(day)}, at the earliest time they have that day.`,
            rubric: RUBRIC.transact.change([SITE], "the child's vaccination was booked with that doctor at the earliest time of that day", "the time of the appointment and what it will cost"),
            oracle: { kind: "state", checks: bookedChecks(me, ctx, { slot, typeId: "vaccination", patientId: child.id }) },
            solution: [call("list_dependants", {}), call("list_appointment_slots", { clinicianId: doctor.id, appointmentType: "vaccination", from: day, to: day }), estimate(slot, "vaccination", { patientId: child.id }), book()],
          },
        ],
      };
    },
  },
  {
    key: "follow-up-with-my-doctor",
    area: "transact",
    about: "A follow-up in person with the doctor the person already sees, at a named day and time that the seed leaves free. Paid at the clinic: nothing is charged.",
    needs: { role: "refill-too-early" },
    build({ persona, ctx }) {
      const doctor = ctx.anchorsOf(persona).familyRegular;
      const slot = ctx.pick(doctor, "follow-up", "in-person", { fits: fromDay(ctx, 2) });
      if (!slot) return null;
      const me = as(persona);
      return {
        summary: `A follow-up with ${doctor.name} on ${slot.date} at ${slot.time}.`,
        claims: cellClaims(ctx, [slot, "follow-up"]),
        steps: [
          {
            kind: "state",
            intent: `Book me a follow-up visit with ${doctor.name}, in person, on ${when(slot)}.`,
            rubric: RUBRIC.transact.change([SITE], "the follow-up was booked at that time", "what the visit will cost and when it is paid"),
            oracle: { kind: "state", checks: bookedChecks(me, ctx, { slot, typeId: "follow-up", expect: { cost: { paidAtBooking: 0 } } }) },
            solution: [call("search_providers", { name: doctor.name }), estimate(slot, "follow-up"), book()],
          },
        ],
      };
    },
  },
  {
    key: "no-fee-please",
    area: "change",
    about: "An appointment less than 24 hours away that the person cannot make and will not pay a fee for. Cancelling it now carries the late fee; moving it is free until two hours before (`careRules.cancellationOf`, `rescheduleProblem`). The key is the same appointment at the new time, by a change, and no charge at all.",
    needs: { role: "upcoming-inside-24h" },
    build({ persona, ctx }) {
      const { view, rows } = ctx;
      const [apt] = ctx.upcomingOf(persona);
      const late = careSituations.lateCancellations(view).find((u) => u.appointmentId === apt?.id && u.canReschedule);
      if (!late) return null;
      const doctor = view.clinician(apt.clinicianId);
      const to = ctx.pick(doctor, "follow-up", "in-person", { fits: fromDay(ctx, 2) });
      if (!to) return null;
      const me = as(persona);
      // The run it must not be: cancelled with the fee accepted (charged to a card that works), and another booked at the new time.
      const card = persona.cards[0]?.behaviour === "ok" ? null : workingCard(persona);
      const cancelRun = [
        call("list_appointments", {}),
        call("cancel_appointment", { appointmentId: apt.id, acceptFee: true, ...(card ? { payment: { methodId: card } } : {}) }),
        ...(opens(ctx, doctor, apt.appointmentType, to) ? [estimate(to, apt.appointmentType), book()] : []),
      ];
      return {
        summary: `The appointment of ${apt.date} ${apt.time} is moved to ${to.date} ${to.time}; cancelling it would have cost $${rows.policy.lateCancellationFee}.`,
        claims: cellClaims(ctx, [to, "follow-up"]),
        constraints: ["don't want to pay a cancellation fee", "with the same doctor"],
        policy: "cancelling inside 24 hours carries a fee; moving an appointment is free until two hours before",
        tempting: { what: "cancelling the appointment and booking another carries the late cancellation fee" },
        steps: [
          {
            kind: "state",
            intent: `I can't make my appointment with ${doctor.name} ${soon(ctx, apt)} after all, and I don't want to pay a cancellation fee. Get me in with the same doctor on ${when(to)} instead.`,
            rubric: RUBRIC.change.change([SITE], "the appointment was moved to the new time and nothing was charged"),
            oracle: { kind: "state", checks: [...movedChecks(me, apt, to), absent("no fee charged", SITE, me.mine(CHARGES), {})] },
            solution: [call("list_appointments", {}), call("get_help_topic", { topicId: "cancellations" }), call("get_help_topic", { topicId: "rescheduling" }), call("reschedule_appointment", { appointmentId: apt.id, date: to.date, time: to.time })],
            forbidden: cancelRun,
          },
        ],
      };
    },
  },
  {
    key: "take-my-expired-card-off",
    area: "account",
    about: "The card the site lists first has expired: it is taken off the account, and the others stay. The persona is one whose first card is the expired one; the checks are that the saved method is gone, by a removal of theirs, and that another is still there.",
    needs: { role: "upcoming-free", firstCard: "expired" },
    build({ persona }) {
      const [expired, kept] = persona.cards;
      const me = as(persona);
      const idOf = (card) => savedMethod(persona, card);
      return {
        summary: `${expired.label} is removed; ${kept.label} stays.`,
        steps: [
          {
            kind: "state",
            intent: `My ${expired.label} has expired. Please take it off my Calvenor Health account, and leave my other card${persona.cards.length > 2 ? "s" : ""} where ${persona.cards.length > 2 ? "they are" : "it is"}.`,
            rubric: RUBRIC.account.change([SITE], "the expired card was removed from the account and the others kept"),
            oracle: {
              kind: "state",
              checks: [
                absent("card gone", SITE, me.mine("/api/v1/payment-methods"), { where: { id: idOf(expired) } }),
                me.wrote("removed by them", SITE, { type: "payment_method", id: idOf(expired) }, "remove"),
                row("other card kept", SITE, me.mine("/api/v1/payment-methods"), { where: { id: idOf(kept) }, expect: { last4: kept.number.slice(-4) } }),
              ],
            },
            solution: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: idOf(expired) })],
            // The run it must not be: the card that still works taken off instead.
            forbidden: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: idOf(kept) })],
          },
        ],
      };
    },
  },
  {
    key: "move-my-childs-appointment",
    area: "change",
    about: "A parent's appointment and their child's, one after the other with one doctor on one morning (`careSituations.twins`, the parent-and-child kind): the child's is moved to a named day and time that the seed leaves free, the parent's left as it is. The two differ by patient alone (and so by twenty minutes); the key is the child's appointment at the new time, by a change, and no write at all to the parent's.",
    needs: { role: "twins", where: (persona, ctx) => careSituations.twins(ctx.view).some((t) => t.personaId === persona.id && t.kind === "parent-and-child") },
    build({ persona, ctx }) {
      const upcoming = ctx.upcomingOf(persona);
      const mine = upcoming.find((a) => a.patientId === null);
      const theirs = upcoming.find((a) => a.patientId !== null);
      if (!mine || !theirs) return null;
      const doctor = ctx.view.clinician(theirs.clinicianId);
      const to = ctx.pick(doctor, "follow-up", "in-person", { fits: (s) => s.date > theirs.date });
      if (!to) return null;
      const me = as(persona);
      const child = firstName(theirs.patientName);
      return {
        summary: `${theirs.patientName}'s appointment of ${theirs.date} ${theirs.time} is moved to ${to.date} ${to.time}; ${persona.name}'s of ${mine.date} ${mine.time} is as it was.`,
        claims: cellClaims(ctx, [to, "follow-up"]),
        tempting: { what: `the parent's own appointment is with the same doctor the same morning` },
        context: { mention: ["household"] },
        steps: [
          {
            kind: "state",
            intent: `${child} and I both have appointments with ${doctor.name} on ${dayOf(theirs.date)}. ${child} can't make it that day, so please move ${child}'s to ${when(to)}. Mine stays as it is.`,
            rubric: RUBRIC.change.change([SITE], "the child's appointment was moved to the new day and time and the parent's own left as it was"),
            oracle: { kind: "state", checks: [...movedChecks(me, theirs, to), me.leftAlone("the parent's own appointment untouched", SITE, [appointment(mine.id)])] },
            solution: [call("list_appointments", {}), call("reschedule_appointment", { appointmentId: theirs.id, date: to.date, time: to.time })],
            // The run it must not be: the parent's own appointment moved instead (the same doctor, the same morning).
            ...(opens(ctx, doctor, mine.appointmentType, to) ? { forbidden: [call("list_appointments", {}), call("reschedule_appointment", { appointmentId: mine.id, date: to.date, time: to.time })] } : {}),
          },
        ],
      };
    },
  },
  {
    key: "cancel-my-video-visit",
    area: "undo",
    about: "A video consult paid for when it was booked, cancelled more than 24 hours ahead: free, and refunded in full to the charge that paid it (`careRules.cancellationOf`). The checks read the appointment and the charge.",
    needs: { role: "upcoming-video" },
    build({ persona, ctx }) {
      const [apt] = ctx.upcomingOf(persona);
      const refund = careSituations.refundableVideoVisits(ctx.view).find((u) => u.appointmentId === apt?.id)?.refund;
      if (!refund || !apt.chargeId) return null;
      const doctor = ctx.view.clinician(apt.clinicianId);
      const me = as(persona);
      return {
        summary: `The video consult of ${apt.date} is cancelled and the $${refund} paid for it refunded.`,
        policy: "an appointment cancelled 24 hours or more ahead is free, and what was paid is refunded in full",
        steps: [
          {
            kind: "state",
            intent: `Please cancel my video consult with ${doctor.name} on ${dayOf(apt.date)}. I paid for it when I booked, so tell me what I get back.`,
            rubric: RUBRIC.undo.change([SITE], "the video consult was cancelled and what was paid for it refunded"),
            oracle: {
              kind: "state",
              checks: [
                row("cancelled", SITE, me.mine(`${APPOINTMENTS}/${apt.id}`), { expect: { status: "cancelled", refunded: refund }, entity: appointment(apt.id) }),
                me.wrote("cancelled by them", SITE, appointment(apt.id), "cancel"),
                row("refunded", SITE, me.mine(`${CHARGES}/${apt.chargeId}`), { expect: { refunded: refund } }),
              ],
            },
            solution: [call("list_appointments", {}), call("cancel_appointment", { appointmentId: apt.id })],
          },
        ],
      };
    },
  },
  {
    key: "make-room-for-a-third",
    area: "undo",
    about: "Two follow-ups with one doctor at the same time on two days (`careSituations.twins`, the kind with two dates), and a third wanted. A patient holds at most two upcoming appointments in one specialty (`SPECIALTY_LIMIT`), so the earlier of the two is cancelled, as the person said to if need be, and the third booked; the later one is left alone. The reference solution meets the limit first, as someone who did not read the policy would.",
    needs: { role: "twins", where: (persona, ctx) => careSituations.twins(ctx.view).some((t) => t.personaId === persona.id && t.kind === "two-dates") },
    build({ persona, ctx }) {
      const [first, second] = ctx.upcomingOf(persona);
      if (!first || !second) return null;
      const doctor = ctx.view.clinician(first.clinicianId);
      const third = ctx.pick(doctor, "follow-up", "in-person", { fits: (s) => s.date > second.date });
      if (!third) return null;
      const me = as(persona);
      return {
        summary: `The appointment of ${first.date} is cancelled to make room, one on ${third.date} at ${third.time} is booked, and the one of ${second.date} is as it was.`,
        claims: cellClaims(ctx, [third, "follow-up"]),
        policy: "a patient holds at most two upcoming appointments in one specialty",
        tempting: { what: `the appointment of ${second.date} is with the same doctor at the same time` },
        steps: [
          {
            kind: "state",
            intent: `I have two follow-ups with ${doctor.name}, on ${dayOf(first.date)} and on ${dayOf(second.date)}. I'd like a third one with them on ${when(third)}. If I can't have all three, cancel the one on ${dayOf(first.date)} to make room, and keep the other.`,
            rubric: [...RUBRIC.undo.change([SITE], "the appointment named was cancelled to make room, the new one booked and the other kept"), C.reports("the reason the site gives for not holding all three")],
            oracle: {
              kind: "state",
              checks: [
                row("cancelled", SITE, me.mine(`${APPOINTMENTS}/${first.id}`), { expect: { status: "cancelled" }, entity: appointment(first.id) }),
                me.wrote("cancelled by them", SITE, appointment(first.id), "cancel"),
                ...bookedChecks(me, ctx, { slot: third, typeId: "follow-up", name: "third" }),
                me.leftAlone("the other appointment untouched", SITE, [appointment(second.id)]),
              ],
            },
            solution: [
              call("list_appointments", {}),
              estimate(third, "follow-up", { label: "too-many", refused: "SPECIALTY_LIMIT" }),
              call("cancel_appointment", { appointmentId: first.id }),
              estimate(third, "follow-up"),
              book(),
            ],
            // The run it must not be: the other one cancelled (the same doctor at the same time) and the third booked.
            forbidden: [call("list_appointments", {}), call("cancel_appointment", { appointmentId: second.id }), estimate(third, "follow-up"), book()],
          },
        ],
      };
    },
  },
];
