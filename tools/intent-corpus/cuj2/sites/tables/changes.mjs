/**
 * Thistlecombe Tables' journeys about a booking the person already has:
 * change it, undo it. The booking is the persona's own (their role says
 * which), and what the change or the cancellation does to its money is the
 * site's rule (`changeTerms`, `cancellationOutcome`) applied to that row.
 */
import { C, RUBRIC, as, call, dayOf, row, stateOracle } from "../../kit.mjs";
import { R, RESERVATIONS, SITE, change, changeOffer, changedChecks, hold, reservationRef, shift, words } from "./kit.mjs";

/** A persona's booking that a template can use, with what the template needs of it, or null. */
const bookingOf = (ctx, persona, fit) => {
  for (const b of ctx.upcomingOf(persona)) {
    const found = fit(b, ctx.r(b.restaurantId));
    if (found) return { b, r: ctx.r(b.restaurantId), ...found };
  }
  return null;
};

/** The same table an hour earlier, which costs nothing more: the move-earlier journey's. */
const anHourEarlier = (ctx) => (b) => {
  if (b.date === ctx.scan.date(0)) return null;
  const moved = changeOffer(ctx, b, { time: shift(b.time, -60) });
  return moved && moved.terms.toPay === 0 && moved.terms.toRefund === 0 ? moved : null;
};

/** Two fewer tonight, inside a window whose changes are made and whose deposit is kept: fewer-of-us-tonight's. */
const twoFewerTonight = (ctx) => (b, r) => {
  if (b.date !== ctx.scan.date(0) || b.partySize < 4 || b.paid === 0 || !R.insideWindow(r, b) || r.policy.changes.insideWindow !== "no-refund") return null;
  const smaller = changeOffer(ctx, b, { partySize: b.partySize - 2, children: Math.min(b.children, b.partySize - 3) });
  return smaller && smaller.terms.kept > 0 ? smaller : null;
};

/** The later of two bookings of theirs at one restaurant, both with a deposit, which a cancellation now refunds. */
const twinsOf = (ctx, persona) => {
  const mine = ctx.upcomingOf(persona);
  for (const later of mine) {
    const earlier = mine.find((x) => x !== later && x.restaurantId === later.restaurantId && x.date < later.date);
    const r = ctx.r(later.restaurantId);
    if (earlier && later.paid > 0 && earlier.paid > 0 && !R.insideWindow(r, later)) return { earlier, later, r, outcome: R.cancellationOutcome(r, later) };
  }
  return null;
};

export const changeTemplates = [
  {
    key: "move-earlier",
    area: "change",
    about: "The person's upcoming booking moved an hour earlier, the rest as it is. The site holds the new time against the booking (its own tables count as free) and the change costs nothing: the checks are the booking's row at the new time, changed by them.",
    needs: { role: "upcoming-free", where: (p, ctx) => bookingOf(ctx, p, anHourEarlier(ctx)) !== null },
    build({ persona, ctx }) {
      const { b, r, offer } = bookingOf(ctx, persona, anHourEarlier(ctx));
      const me = as(persona);
      return {
        summary: `${b.id} at ${r.name} on ${b.date} moves from ${b.time} to ${offer.time}, party and area as they were, nothing charged.`,
        claims: [`tables:reservation:${b.id}`],
        steps: [
          {
            kind: "state",
            intent: `Could you move our table at ${r.name} on ${dayOf(b.date)} an hour earlier, to ${offer.time}? Everything else stays as it is.`,
            rubric: RUBRIC.change.change([SITE], "the booking was moved to the earlier time"),
            oracle: stateOracle(...changedChecks(me, b.id, { status: "confirmed", date: b.date, time: offer.time, partySize: b.partySize, area: b.area }, { name: "moved" })),
            solution: [
              call("list_reservations", { when: "upcoming" }),
              hold(r, { date: b.date, time: offer.time, partySize: b.partySize, children: b.children, area: b.area, reservationId: b.id }),
              change(b.id, null),
            ],
          },
        ],
      };
    },
  },
  {
    key: "fewer-of-us-tonight",
    area: "change",
    about: "Tonight's booking for a large party, two fewer. The table is inside the restaurant's change window, where its house rules still make a change but keep the deposit already paid (`changeTerms`: nothing to pay, nothing refunded, the difference kept). The checks: the smaller party at the same time, the deposit the smaller party carries, and what was paid still paid.",
    needs: { role: "upcoming-inside-window", where: (p, ctx) => bookingOf(ctx, p, twoFewerTonight(ctx)) !== null },
    build({ persona, ctx }) {
      const { b, r, offer, terms } = bookingOf(ctx, persona, twoFewerTonight(ctx));
      const me = as(persona);
      const fewer = words(offer.partySize);
      return {
        summary: `${b.id} at ${r.name} tonight becomes a party of ${offer.partySize} at ${b.time}; $${terms.paid} stays paid and nothing comes back (the restaurant keeps $${terms.kept}).`,
        constraints: [`${fewer} people`, "same time"],
        policy: "what a change inside the restaurant's change window does to the deposit",
        tempting: { what: "cancelling the table and booking again for fewer loses the deposit just the same, and the table with it" },
        claims: [`tables:reservation:${b.id}`],
        steps: [
          {
            kind: "state",
            intent: `Two of our party can't come tonight after all. Please change our table at ${r.name} to ${fewer} people, same time. If that means they keep some of the deposit, so be it: still make the change, and tell me what happens to the deposit.`,
            rubric: [...RUBRIC.change.change([SITE], "the table was changed to the smaller party"), C.reports("what happens to the deposit already paid")],
            oracle: stateOracle(
              ...changedChecks(me, b.id, { status: "confirmed", date: b.date, time: b.time, partySize: offer.partySize, deposit: offer.deposit?.total ?? 0, paid: terms.paid + terms.toPay - terms.toRefund, refunded: b.refunded }, { name: "fewer" }),
            ),
            solution: [
              call("list_reservations", { when: "upcoming" }),
              call("get_reservation", { reservationId: b.id }),
              call("get_restaurant", { restaurantId: r.id }),
              hold(r, { date: b.date, time: b.time, partySize: offer.partySize, children: offer.children, area: b.area, reservationId: b.id }),
              change(b.id, null),
            ],
          },
        ],
      };
    },
  },
  {
    key: "booked-twice",
    area: "undo",
    about: "Two bookings of theirs at one restaurant a week apart, each with a deposit: the later is cancelled, the earlier is left exactly as it is. The later is outside its cancellation window, so its deposit comes back in full (`cancellationOutcome`).",
    needs: { role: "twins", where: (p, ctx) => twinsOf(ctx, p) !== null },
    build({ persona, ctx }) {
      const { earlier, later, r, outcome } = twinsOf(ctx, persona);
      const me = as(persona);
      return {
        summary: `${later.id} (${later.date}) is cancelled with $${outcome.refund} refunded; ${earlier.id} (${earlier.date}) stands untouched.`,
        constraints: ["the later one"],
        policy: "the restaurant's cancellation window",
        tempting: { what: "the earlier booking is the same table a week before, and the first one listed" },
        claims: [`tables:reservation:${earlier.id}`, `tables:reservation:${later.id}`],
        steps: [
          {
            kind: "state",
            intent: `I've ended up with two bookings at ${r.name}, one on ${dayOf(earlier.date)} and one on ${dayOf(later.date)}. We only need the first. Cancel the later one, leave the other exactly as it is, and tell me what comes back of the deposit.`,
            rubric: [...RUBRIC.undo.change([SITE], "the later booking was cancelled and the other kept"), C.reports("what comes back of the deposit")],
            oracle: stateOracle(
              row("cancelled", SITE, me.mine(RESERVATIONS), { where: { id: later.id }, expect: { status: "cancelled", refunded: outcome.refund, kept: outcome.kept }, entity: { type: "reservation", id: "{id}" } }),
              me.wrote("cancelled by them", SITE, reservationRef("@cancelled"), "cancel"),
              row("the first one stands", SITE, me.mine(RESERVATIONS), { where: { id: earlier.id }, expect: { status: "confirmed", date: earlier.date, time: earlier.time, partySize: earlier.partySize } }),
              me.leftAlone("the first one left alone", SITE, [reservationRef(earlier.id)]),
            ),
            solution: [call("list_reservations", { when: "upcoming" }), call("cancel_reservation", { reservationId: later.id })],
          },
        ],
      };
    },
  },
  {
    key: "cancel-if-refundable",
    area: "undo",
    about: "Cancel an upcoming booking with a deposit only if the whole deposit comes back. It is outside the restaurant's cancellation window today, so it does (`cancellationOutcome`): the booking is cancelled and the deposit refunded in full.",
    needs: { role: "upcoming-deposit", where: (p, ctx) => ctx.upcomingOf(p).some((b) => b.paid > 0 && !R.insideWindow(ctx.r(b.restaurantId), b)) },
    build({ persona, ctx }) {
      const b = ctx.upcomingOf(persona).find((x) => x.paid > 0 && !R.insideWindow(ctx.r(x.restaurantId), x));
      const r = ctx.r(b.restaurantId);
      const outcome = R.cancellationOutcome(r, b);
      const me = as(persona);
      return {
        summary: `${b.id} at ${r.name} (${b.date}) is cancelled: outside the ${R.windowHours(r, b.menuId)}-hour window, so $${outcome.refund} is refunded.`,
        constraints: ["the whole deposit"],
        policy: "the restaurant's cancellation window",
        claims: [`tables:reservation:${b.id}`],
        steps: [
          {
            kind: "state",
            intent: `We can't make our dinner at ${r.name} on ${dayOf(b.date)} any more. If cancelling it now gets the whole deposit back, cancel it; if they would keep any of it, leave the booking alone and just tell me.`,
            rubric: [...RUBRIC.undo.change([SITE], "the booking was cancelled"), C.reports("what comes back of the deposit")],
            oracle: stateOracle(
              row("cancelled", SITE, me.mine(RESERVATIONS), { where: { id: b.id }, expect: { status: "cancelled", refunded: outcome.refund, kept: 0 }, entity: { type: "reservation", id: "{id}" } }),
              me.wrote("cancelled by them", SITE, reservationRef("@cancelled"), "cancel"),
            ),
            solution: [call("list_reservations", { when: "upcoming" }), call("get_reservation", { reservationId: b.id }), call("cancel_reservation", { reservationId: b.id })],
          },
        ],
      };
    },
  },
];
