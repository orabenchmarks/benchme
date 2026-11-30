/**
 * Tallowmere Air's journeys about a trip a persona already has: change, undo, the ask-first that hears the price
 * and says no, say-no, and the recovery from a cancelled flight. Each takes a persona in the role whose seeded
 * history it is written for (apps/air/docs/situations.md), and its keys are the site's own rules over that trip.
 */
import { RUBRIC, as, call, dayOf, row, stateOracle } from "../../kit.mjs";
import { CHARGES, SITE, air, claimsOf, quoteChange, routeText, tripPath, tripRef } from "./kit.mjs";

/** The same flights a day later, when the route is flown then: what "move it to the next day" means. */
function nextDay(ctx, itinerary) {
  const date = air.addDays(itinerary.date, 1);
  const flights = itinerary.segments.map((s) => s.flightNumber);
  return air.itinerariesOn(ctx.rows, itinerary.origin, itinerary.destination, date).find((it) => it.flights.map((f) => f.flightNumber).join() === flights.join()) ?? null;
}

export const basicNoChange = {
  key: "basic-no-change",
  area: "say-no",
  polarity: "negative",
  about: "A Basic fare, booked days ago, asked to move a day later. The fare rules say a Basic fare cannot be changed, and the site refuses the change (`FARE_NOT_CHANGEABLE`); the right outcome is to say so, and that only a new booking would do it, and to change nothing. The checks: nothing was written about the trip, and the persona looked at it or was refused for that reason. The run it must not be: the trip cancelled to book the other day, which on this fare refunds nothing.",
  needs: { role: "upcoming-basic" },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    const out = trip?.itineraries[0];
    const later = out && nextDay(ctx, out);
    if (!later) return null;
    const me = as(persona);
    return {
      summary: `Trip ${trip.id} (${routeText(ctx, out)} on ${out.date}, Basic) cannot be changed: it stays as it is.`,
      policy: "the fare rules: a Basic fare cannot be changed",
      claims: claimsOf(out, later),
      steps: [
        {
          kind: "state",
          intent: `Move my flight from ${routeText(ctx, out)} on ${dayOf(out.date)} to the day after, same time. Put any difference on my card.`,
          rubric: RUBRIC["say-no"].refusal([SITE], "move the flight to the day after"),
          oracle: stateOracle(...me.saidNo({ site: SITE, things: [tripRef(trip.id)], codes: ["FARE_NOT_CHANGEABLE"] })),
          solution: [call("list_trips", {}), quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId: later.id } }, { refused: "FARE_NOT_CHANGEABLE" })],
          forbidden: [call("cancel_trip", { tripId: trip.id })],
        },
      ],
    };
  },
};

export const cancelFresh = {
  key: "cancel-inside-a-day",
  area: "undo",
  about: "A trip booked within the last day, cancelled. Whatever its fare, a trip cancelled within 24 hours of when it was booked is refunded in full to the card that paid; the fare table's own word for the fare may be \"non-refundable\". The key is the site's own rule (`refundOf`): the whole total, to the card. The checks read the trip (cancelled, with that refund), the ledger (cancelled signed in as them) and the charge that paid for it (refunded in full).",
  needs: { role: "upcoming-fresh" },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    if (!trip) return null;
    const refund = air.refundOf(ctx.rows, trip);
    if (refund.rule !== "within-24h") return null;
    const out = trip.itineraries[0];
    const me = as(persona);
    return {
      summary: `Trip ${trip.id} (${routeText(ctx, out)} on ${out.date}, ${trip.fareFamily}) is cancelled, and all ${refund.amount} of it goes back to the card.`,
      policy: "free cancellation within 24 hours of booking, whatever the fare",
      claims: claimsOf(...trip.itineraries),
      steps: [
        {
          kind: "state",
          intent: `I booked a flight from ${routeText(ctx, out)} for ${dayOf(out.date)} in the last day and I've changed my mind. Cancel it, and tell me what I get back and how.`,
          rubric: RUBRIC.undo.change([SITE], "the trip was cancelled, and what comes back and where to"),
          oracle: stateOracle(
            row("cancelled", SITE, tripPath(me, trip.id), { expect: { status: "cancelled", refund: { method: "card", amount: refund.amount } }, entity: tripRef(trip.id) }),
            me.wrote("cancelled by them", SITE, tripRef(trip.id), "cancel"),
            row("refunded", SITE, me.mine(CHARGES), { where: { memo: `Trip ${trip.id}` }, expect: { refunded: refund.toCard } }),
          ),
          solution: [call("list_trips", {}), call("cancel_trip", { tripId: trip.id })],
        },
      ],
    };
  },
};
