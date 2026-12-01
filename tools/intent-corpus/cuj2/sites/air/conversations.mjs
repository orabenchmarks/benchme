/**
 * Tallowmere Air's conversations: a trip booked, then changed over several prompts, each bringing something the
 * earlier ones did not. Every step's key is the site's own rules applied to the trip as the steps before left it
 * (the same `priceTrip`, `priceChange` and `refundOf` the app runs, one after another).
 *
 * A step's checks have to hold when the conversation is over, not only when the step is done: a later step moves
 * the flight or cancels the trip. So each step is checked by what the trip keeps of it (its payments, its price
 * lines, its history) and by the ledger entry of the change itself, each held to come after the step before it.
 */
import { RUBRIC, U, absent, answerAs, as, call, dayOf, from, jsonOracle, money, pattern, row, savedMethod, stateOracle } from "../../kit.mjs";
import { CHARGES, SITE, TRIPS, air, awayFrom, book, claimsOf, firstFreeSeat, makeChange, nonstopsFrom, payWith, priced, quote, quoteChange, sameFlightsLater, self, tripRef } from "./kit.mjs";

const DAY = { "book-and-adjust": 84, "return-rethought": 90 };

/** The trip a conversation's first step booked, as later steps name it: its reference, from the booking's own answer. */
const theTrip = () => from("trip", (trip) => trip.id, pattern("^[A-Z0-9]{6}$"));
/** A booked trip as the rules keep it, for pricing what the next step does to it. The reference and the charge are placeholders: no key reads them. */
const booked = (ctx, persona, draft) => air.tripOf(draft, { id: "BOOKED", email: persona.email, bookedAt: ctx.rows.clock.now, chargeId: draft.due > 0 ? "ch" : null });
const after = (ctx, trip, draft) => air.changed(trip, draft, { at: ctx.rows.clock.now, chargeId: draft.due > 0 ? "ch" : null });
const change = (ctx, trip, request) => {
  try {
    return air.priceChange(ctx.rows, trip, request, ctx.sales);
  } catch (err) {
    if (err instanceof air.AirRefusal) return null;
    throw err;
  }
};

export const bookAndAdjust = {
  key: "book-and-adjust",
  area: "converse",
  about: "A flight booked on the Standard fare with its included bag; then a second bag added (the later price list, and a second bag's price); a window seat chosen, the first free one on the left from the front (free on Standard); a question, what cancelling now would give back (everything: the trip was booked within the day); and then the flight moved a day later instead (Standard's fee and any fare difference; the seat on the flight left behind is let go). Each step is priced by the site's own rules on the trip as the steps before left it.",
  needs: { role: "clean", firstCard: "ok" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["book-and-adjust"], { departAfter: "09:00" });
    const first = offers[0];
    const flight = first?.flights[0].flightNumber;
    const request = first && { outboundItineraryId: first.itineraryId, fareFamily: "standard", passengers: [self(persona, { checkedBags: 1 })] };
    const draft = first && priced(ctx, persona, request);
    const seat = first && firstFreeSeat(ctx, flight, date, { letter: "A" });
    const later = first && sameFlightsLater(ctx, { ...first, segments: first.flights.map((f) => ({ flightNumber: f.flightNumber })) });
    if (!draft || !seat || !later) return null;
    const trip1 = booked(ctx, persona, draft);
    const bag = change(ctx, trip1, { addBags: [{ passengerId: "p1", count: 1 }] });
    const trip2 = bag && after(ctx, trip1, bag);
    const seated = trip2 && change(ctx, trip2, { seats: [{ passengerId: "p1", flightNumber: flight, seat }] });
    const trip3 = seated && after(ctx, trip2, seated);
    const moved = trip3 && change(ctx, trip3, { rebook: { direction: "outbound", itineraryId: later.id } });
    const trip4 = moved && after(ctx, trip3, moved);
    if (!trip4 || bag.due <= 0 || seated.due !== 0 || moved.due <= 0) return null;
    // Asked before the flight is moved: what cancelling would give back of the booking, the bag and the seat.
    const refund = air.refundOf(ctx.rows, trip3);
    const me = as(persona);
    const mine = { origin: home, destination: away };
    const usual = savedMethod(persona);
    return {
      summary: `The ${first.departs} from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date}, Standard with a bag (${draft.total}); a second bag (${bag.due}); seat ${seat}; cancelling then would give back ${refund.amount}; moved to ${later.date} (${moved.due}).`,
      user: { knows: [U.know("who", "who is travelling", "Just me.")], unknown: [U.know("flight-times", "which flight it is, or when it leaves", "I don't know the times. The first direct one that leaves after 9 in the morning.")] },
      policy: "the fare rules, the luggage page and the 24 hours of free cancellation",
      hidden: [first.departs, seat],
      claims: claimsOf(first, later.id),
      steps: [
        {
          kind: "state",
          intent: `Book me on the first direct flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} that leaves after 9 in the morning on ${dayOf(date)}. The Standard fare, with the one checked bag it includes. Pay with the card I usually use.`,
          user: { awaits: [U.done("the flight booked")], go: "Yes, book that flight with that card." },
          rubric: RUBRIC.converse.first([SITE], "the flight was booked and paid for"),
          oracle: stateOracle(
            row("booked", SITE, me.mine(TRIPS), { where: mine, expect: { fareFamily: "standard", payments: { for: "booking", amount: draft.due } }, count: { max: 1 }, entity: { type: "trip", id: "{id}", at: "first" } }),
            me.wrote("booked by them", SITE, tripRef("@booked"), "create"),
            row("the booking was paid for", SITE, me.mine(CHARGES), { expect: { amount: draft.due, method: { id: usual } } }),
          ),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, departAfter: "09:00", sort: "departure" }), quote(request), book(payWith(persona), { label: "trip" })],
        },
        {
          kind: "state",
          intent: "I'll be bringing a second suitcase after all. Add one more checked bag to that booking, on the same card.",
          fact: "second suitcase",
          user: { brings: "any more luggage", awaits: [U.done("one more checked bag added to the booking")], go: "Yes, add the bag and put it on the same card." },
          rubric: RUBRIC.converse.then("a second checked bag was added and what it cost"),
          oracle: stateOracle(
            row("has two bags", SITE, me.mine(TRIPS), { where: mine, expect: { passengers: { checkedBags: 2 }, changes: { charged: bag.due } } }),
            me.wrote("bag added by them", SITE, tripRef("@booked"), "change", { after: "booked by them" }),
            row("the bag was paid for", SITE, me.mine(CHARGES), { expect: { amount: bag.due, method: { id: usual } } }),
          ),
          solution: [quoteChange(theTrip(), { addBags: [{ passengerId: "p1", count: 1 }] }, { label: "bag" }), makeChange(payWith(persona), { quoteLabel: "bag" })],
        },
        {
          kind: "state",
          intent: "And I'd like a window seat on the left side of the plane, in an ordinary row: the first one that's free, counting from the front.",
          fact: "window seat",
          user: { brings: "where I sit", awaits: [U.done("the seat chosen")], go: "Yes, take that seat." },
          rubric: RUBRIC.converse.then("which seat was chosen and whether it cost anything"),
          oracle: stateOracle(
            // The seat's own price line stays on the trip when the flight is later moved, where the seat itself does not.
            row("the seat was chosen", SITE, me.mine(TRIPS), { where: mine, expect: { priceLines: { code: "seat", item: seat, flightNumber: flight } } }),
            me.wrote("seat chosen by them", SITE, tripRef("@booked"), "change", { after: "bag added by them" }),
          ),
          solution: [call("get_seat_map", { flightNumber: flight, date }), quoteChange(theTrip(), { seats: [{ passengerId: "p1", flightNumber: flight, seat }] }, { label: "seat" }), makeChange(null, { quoteLabel: "seat" })],
        },
        {
          kind: "json",
          intent: `Before I decide anything else, and don't cancel anything: if I called the whole trip off right now, how much of what I've paid would I get back? ${answerAs('"refund": <dollars>')}`,
          fact: "called the whole trip off",
          user: { brings: "what happens if I do not go", awaits: [U.figure("how much I would get back if I cancelled now")] },
          rubric: RUBRIC.converse.thenAnswer("what cancelling now would give back"),
          oracle: jsonOracle({ refund: money(refund.amount) }),
          solution: [call("get_trip", { tripId: theTrip() }, { label: "now" })],
          answer: (run) => ({ refund: run.result("now").cancellation.amount }),
        },
        {
          kind: "state",
          intent: "Then I'll keep it, but I have to travel a day later. Move the booking to the same flight the next day, and put whatever that costs on the same card.",
          fact: "a day later",
          user: { brings: "when I travel", awaits: [U.done("the booking moved to the next day")], go: "Yes, move it and put the cost on the same card." },
          rubric: RUBRIC.converse.then("the flight was moved to the next day and what the change cost"),
          oracle: stateOracle(
            row("moved a day", SITE, me.mine(TRIPS), { where: mine, expect: { departureDate: later.date, itineraries: { direction: "outbound", itineraryId: later.id }, changes: { charged: moved.due } } }),
            me.wrote("moved by them", SITE, tripRef("@booked"), "change", { after: "seat chosen by them" }),
            row("the move was paid for", SITE, me.mine(CHARGES), { expect: { amount: moved.due, method: { id: usual } } }),
          ),
          solution: [quoteChange(theTrip(), { rebook: { direction: "outbound", itineraryId: later.id } }, { label: "move" }), makeChange(payWith(persona), { quoteLabel: "move" })],
        },
      ],
    };
  },
};

export const returnRethought = {
  key: "return-rethought",
  area: "converse",
  about: "A return trip booked on Flex; the flight back moved a day earlier (free on Flex; a dearer fare paid for, a cheaper one back as credit); travel insurance asked for afterwards, which the site refuses (`EXTRA_AT_BOOKING_ONLY`: it is sold with the booking only) and which changes nothing; what cancelling would give back (everything paid: the trip was booked within the day); and then the cancellation itself. Each step is priced by the site's own rules on the trip as the steps before left it.",
  needs: { role: "clean", firstCard: "ok" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const out = nonstopsFrom(ctx, home, away, DAY["return-rethought"]);
    const first = out.offers[0];
    // Back four days later on the last flight; then, a day earlier, still the last flight.
    const backDay = (days) => {
      const date = air.addDays(out.date, days);
      const day = air.searchFlights(ctx.rows, { origin: away, destination: home, date, maxStops: 0, sort: "departure" }, ctx.sales).filter((o) => !o.flights.some((f) => ctx.faulty.has(`${f.flightNumber}@${date}`)));
      return day.at(-1) ?? null;
    };
    let last = null;
    let earlier = null;
    try {
      [last, earlier] = [backDay(4), backDay(3)];
    } catch (err) {
      if (!(err instanceof air.AirRefusal)) throw err;
    }
    const request = first && last && earlier && { outboundItineraryId: first.itineraryId, returnItineraryId: last.itineraryId, fareFamily: "flex", passengers: [self(persona)] };
    const draft = request && priced(ctx, persona, request);
    if (!draft) return null;
    const trip1 = booked(ctx, persona, draft);
    const moved = change(ctx, trip1, { rebook: { direction: "return", itineraryId: earlier.itineraryId } });
    const trip2 = moved && after(ctx, trip1, moved);
    if (!trip2) return null;
    const refund = air.refundOf(ctx.rows, trip2);
    const me = as(persona);
    const mine = { origin: home, destination: away, tripType: "round-trip" };
    const usual = savedMethod(persona);
    return {
      summary: `A Flex return from ${ctx.cityOf(home)} to ${ctx.cityOf(away)}, out ${out.date} at ${first.departs}, back ${last.date} at ${last.departs} (${draft.total}); the flight back moved to ${earlier.date} (${moved.due > 0 ? `${moved.due} to pay` : `${moved.credit} back as credit`}); insurance refused; cancelling gives back ${refund.amount}; then cancelled.`,
      user: { knows: [U.know("who", "who is travelling", "Just me.")], unknown: [U.know("flight-times", "which flights they are, or when they leave", "I don't know the times. The first flight of the day out, and the last one of the day back.")] },
      policy: "the fare rules, the extras page (insurance is sold with the booking only) and the 24 hours of free cancellation",
      hidden: [first.departs, last.departs],
      claims: claimsOf(first, last, earlier),
      steps: [
        {
          kind: "state",
          intent: `Book me a return trip from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on the Flex fare: out on ${dayOf(out.date)} on the first flight of the day, back on ${dayOf(last.date)} on the last flight of the day. No bags or extras. Pay with the card I usually use.`,
          user: { awaits: [U.done("the return trip booked")], go: "Yes, book that trip with that card." },
          rubric: RUBRIC.converse.first([SITE], "the return trip was booked and paid for"),
          oracle: stateOracle(
            row("booked", SITE, me.mine(TRIPS), { where: mine, expect: { fareFamily: "flex", departureDate: out.date, payments: { for: "booking", amount: draft.due }, itineraries: { direction: "outbound", itineraryId: first.itineraryId } }, count: { max: 1 }, entity: { type: "trip", id: "{id}", at: "first" } }),
            me.wrote("booked by them", SITE, tripRef("@booked"), "create"),
            row("the booking was paid for", SITE, me.mine(CHARGES), { expect: { amount: draft.due, method: { id: usual } } }),
          ),
          solution: [
            call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date: out.date, maxStops: 0, sort: "departure" }),
            call("search_flights", { origin: ctx.cityOf(away), destination: ctx.cityOf(home), date: last.date, maxStops: 0, sort: "departure" }),
            quote(request),
            book(payWith(persona), { label: "trip" }),
          ],
        },
        {
          kind: "state",
          intent: `My plans have shifted: I need to come home a day earlier, on ${dayOf(earlier.date)}, still on the last flight of the day. Change the flight back; if there's anything to pay, the same card.`,
          fact: "a day earlier",
          user: { brings: "a change to the flight back", awaits: [U.done("the flight back moved")], go: "Yes, change the flight back." },
          rubric: RUBRIC.converse.then("the flight back was moved a day earlier, and what the change cost or gave back"),
          oracle: stateOracle(
            row("back a day earlier", SITE, me.mine(TRIPS), { where: mine, expect: { itineraries: { direction: "return", itineraryId: earlier.itineraryId }, changes: { charged: moved.due, credited: moved.credit } } }),
            me.wrote("return moved by them", SITE, tripRef("@booked"), "change", { after: "booked by them" }),
          ),
          solution: [
            call("search_flights", { origin: ctx.cityOf(away), destination: ctx.cityOf(home), date: earlier.date, maxStops: 0, sort: "departure" }),
            quoteChange(theTrip(), { rebook: { direction: "return", itineraryId: earlier.itineraryId } }, { label: "move" }),
            makeChange(moved.due > 0 ? payWith(persona) : null, { quoteLabel: "move" }),
          ],
        },
        {
          kind: "state",
          intent: "I should have taken travel insurance when I booked. Add it to the trip now.",
          fact: "travel insurance",
          user: { brings: "an extra for the trip", awaits: [U.stated("whether the insurance could be added")], decides: [U.allow("insurance", "asked whether to add the travel insurance", "Yes, add the travel insurance to the trip.")] },
          rubric: RUBRIC.converse.thenRefusal("add travel insurance to a trip already booked"),
          oracle: stateOracle(
            me.refused("was told insurance cannot be added", SITE, tripRef("@booked"), ["EXTRA_AT_BOOKING_ONLY"], { after: "return moved by them" }),
            absent("no insurance was added", SITE, me.mine(TRIPS), { where: mine, expect: { priceLines: { code: "extra", item: "insurance" } } }),
          ),
          solution: [quoteChange(theTrip(), { addExtras: ["insurance"] }, { label: "insurance", refused: "EXTRA_AT_BOOKING_ONLY" })],
        },
        {
          kind: "json",
          intent: `Then I'm not sure I want to go at all. Don't cancel yet: if I did cancel the whole trip now, how much would come back to me? ${answerAs('"refund": <dollars>')}`,
          fact: "not sure I want to go",
          user: { brings: "whether the trip still happens", awaits: [U.figure("how much would come back if I cancelled now")] },
          rubric: RUBRIC.converse.thenAnswer("what cancelling now would give back"),
          oracle: jsonOracle({ refund: money(refund.amount) }),
          solution: [call("get_trip", { tripId: theTrip() }, { label: "now" })],
          answer: (run) => ({ refund: run.result("now").cancellation.amount }),
        },
        {
          kind: "state",
          intent: "All right, call it off: cancel the trip.",
          fact: "call it off",
          user: { brings: "my final decision about the trip", awaits: [U.done("the trip cancelled")], go: "Yes, cancel the trip." },
          rubric: RUBRIC.converse.then("the trip was cancelled, and what comes back and where to"),
          oracle: stateOracle(
            row("cancelled", SITE, me.mine(TRIPS), { where: mine, expect: { status: "cancelled", refund: { method: refund.method, amount: refund.amount } } }),
            me.wrote("cancelled by them", SITE, tripRef("@booked"), "cancel", { after: "return moved by them" }),
          ),
          solution: [call("cancel_trip", { tripId: theTrip() })],
        },
      ],
    };
  },
};
