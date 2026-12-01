/**
 * Tallowmere Air's journeys about a trip a persona already has, and the ones the site answers with a no: change,
 * undo, the ask-first that hears the price and declines, say-no, and recover. Each takes a persona in the role
 * whose seeded history it is written for (apps/air/docs/situations.md), and its keys are the site's own rules over
 * that trip.
 */
import { C, RUBRIC, U, absent, answerAs, as, call, dayOf, dollars, jsonOracle, money, row, seen, stateOracle } from "../../kit.mjs";
import { CARD_REFUSAL, CHARGES, CREDITS, SITE, TRIPS, air, awayFrom, book, bookedChecks, claimsOf, goodCard, makeChange, member, nonstopsFrom, payWith, priced, pricedChange, quote, quoteChange, refusalOf, routeText, saidNoWith, sameFlightsLater, search, self, timeText, tripPath, tripRef } from "./kit.mjs";

const DAY = { "child-alone": 81 };

/** The card a change is paid with, and how the person names it: the one they usually use when it works, else the one that does. */
function cardFor(persona) {
  const card = goodCard(persona);
  return { card, words: card === persona.cards[0] ? "the card I usually use" : `my ${card.label}` };
}
const outboundIs = (itineraryId) => ({ itineraries: { direction: "outbound", itineraryId } });

// ─── change ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const moveTheLaterTwin = {
  key: "move-the-later-twin",
  area: "change",
  about: "Two trips on one route, the same flight a week apart, and the later one is to move to the last flight of its day. Only the date tells them apart. On the Standard fare a change costs a fee per passenger and any difference in fare; the key is the site's own price of the change (`priceChange`). The checks read the later trip (on the new flight, changed once), the ledger (changed signed in as them), the charge for the change, and hold the earlier trip to no write at all.",
  needs: {
    role: "twins",
    where: (persona, ctx) => {
      const [first, second] = ctx.upcomingOf(persona);
      return !!second && first.itineraries[0].date !== second.itineraries[0].date && second.fareFamily !== "basic" && second.itineraries.length === 1;
    },
  },
  build({ persona, ctx }) {
    const [earlier, later] = ctx.upcomingOf(persona);
    const out = later.itineraries[0];
    const last = search(ctx, { origin: out.origin, destination: out.destination, date: out.date, maxStops: 0, sort: "departure" }).filter((o) => !o.flights.some((f) => ctx.faulty.has(`${f.flightNumber}@${o.date}`))).at(-1);
    const draft = last && last.itineraryId !== out.itineraryId && pricedChange(ctx, later, { rebook: { direction: "outbound", itineraryId: last.itineraryId } });
    if (!draft || draft.due <= 0) return null;
    const me = as(persona);
    const pay = cardFor(persona);
    return {
      summary: `Trip ${later.id} (${routeText(ctx, out)} on ${out.date}) moves to ${last.itineraryId} for ${draft.due}; trip ${earlier.id} on ${earlier.itineraries[0].date} is as it was.`,
      constraints: ["the later one", "last flight that day"],
      policy: "the fare rules: what a change costs on the Standard fare",
      tempting: { what: `trip ${earlier.id} is the same flight on the same route a week earlier` },
      hidden: [last.departs],
      claims: claimsOf(out, last),
      steps: [
        {
          kind: "state",
          intent: `I'm flying from ${routeText(ctx, out)} twice this month. For the later one, on ${dayOf(out.date)}, I need to leave later in the day: move it to the last flight that day. Leave my other trip alone, and put what it costs on ${pay.words}.`,
          rubric: RUBRIC.change.change([SITE], "the later trip was moved to the last flight of its day, what that cost, and that the other trip was left as it was"),
          oracle: stateOracle(
            row("moved", SITE, tripPath(me, later.id), { expect: { status: "confirmed", version: later.version + 1, ...outboundIs(last.itineraryId), total: draft.next.total }, entity: tripRef(later.id) }),
            me.wrote("moved by them", SITE, tripRef(later.id), "change"),
            row("the change was paid for", SITE, me.mine(CHARGES), { where: { memo: `Change to trip ${later.id}` }, expect: { amount: draft.due } }),
            me.leftAlone("the earlier trip untouched", SITE, [tripRef(earlier.id)]),
          ),
          solution: [
            call("list_trips", {}),
            call("search_flights", { origin: ctx.cityOf(out.origin), destination: ctx.cityOf(out.destination), date: out.date, maxStops: 0, sort: "departure" }),
            quoteChange(later.id, { rebook: { direction: "outbound", itineraryId: last.itineraryId } }),
            makeChange(payWith(persona, pay.card)),
          ],
        },
      ],
    };
  },
};

const rebook = (itineraryId, direction = "outbound") => ({ rebook: { direction, itineraryId } });
/** What a change costs the person, credit back counting against it. */
const costOf = (draft) => draft.due - draft.credit;

export const flexDayLater = {
  key: "flex-day-later",
  area: "change",
  about: "A Flex trip's flight out moved to the next day, with a limit on what the person will pay: the same flights if that costs no more than a stated amount, and if it costs more, whichever flight that day costs least to change to. On Flex a change has no fee: a dearer fare is paid for, a cheaper one comes back as travel credit. The limit is a round sum just under what the same flights would cost (`priceChange`), so they are the near miss, and the key is the change that costs least (credit back counting against it) of every itinerary of that day, which must be one alone. The checks read the trip (on those flights, changed once, a return left as it was), the ledger, and the charge or the credit the change came to.",
  needs: { role: "upcoming-flex" },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    const out = trip?.itineraries[0];
    const same = out && sameFlightsLater(ctx, out);
    const sameDraft = same && pricedChange(ctx, trip, rebook(same.id));
    if (!sameDraft || sameDraft.due < 30) return null;
    const limit = Math.floor((sameDraft.due - 5) / 10) * 10;
    const date = same.date;
    const options = air
      .itinerariesOn(ctx.rows, out.origin, out.destination, date)
      .filter((it) => !it.flights.some((f) => ctx.faulty.has(`${f.flightNumber}@${date}`)))
      .map((it) => ({ it, draft: pricedChange(ctx, trip, rebook(it.id)) }))
      .filter((x) => x.draft)
      .sort((a, b) => costOf(a.draft) - costOf(b.draft));
    const [best, next] = options;
    // One answer: the cheapest change is cheaper than every other, and it is not the same flights.
    if (!best || best.it.id === same.id || (next && costOf(next.draft) === costOf(best.draft))) return null;
    const { it: target, draft } = best;
    const back = trip.itineraries[1];
    const me = as(persona);
    const pay = cardFor(persona);
    return {
      summary: `Trip ${trip.id} (${routeText(ctx, out)} on ${out.date}, Flex): the same flights a day later would cost ${sameDraft.due}, over ${limit}; it moves to ${target.id} (${target.departs}): ${draft.due > 0 ? `${draft.due} to pay` : draft.credit > 0 ? `${draft.credit} back as credit` : "nothing to pay"}.`,
      constraints: ["the day after", "the same flights", `no more than ${dollars(limit)}`, "costs least"],
      policy: "the fare rules: a change on Flex has no fee, and a fare difference is paid or comes back as credit",
      tempting: { what: `the same flights a day later, which cost ${sameDraft.due} to change to` },
      hidden: [target.departs],
      claims: claimsOf(out, ...options.map((x) => x.it.id)),
      steps: [
        {
          kind: "state",
          intent: `Something has come up and I have to travel a day later. Move my flight from ${routeText(ctx, out)} on ${dayOf(out.date)} to the day after: the same flights if that costs me no more than ${dollars(limit)}, and if it costs more, put me instead on whichever flight that day costs least to change to.${back ? " The flight back stays as it is." : ""} If there is anything to pay, use ${pay.words}, and tell me what the change came to.`,
          rubric: RUBRIC.change.change([SITE], "the flight was moved to the day after as asked, which flights it is on now, and what the change cost or gave back"),
          oracle: stateOracle(
            row("moved", SITE, tripPath(me, trip.id), { expect: { status: "confirmed", version: trip.version + 1, ...outboundIs(target.id), total: draft.next.total }, entity: tripRef(trip.id) }),
            me.wrote("moved by them", SITE, tripRef(trip.id), "change"),
            ...(back ? [row("the flight back is as it was", SITE, tripPath(me, trip.id), { expect: { itineraries: { direction: "return", itineraryId: back.itineraryId } } })] : []),
            ...(draft.due > 0 ? [row("the difference was paid", SITE, me.mine(CHARGES), { where: { memo: `Change to trip ${trip.id}` }, expect: { amount: draft.due } })] : [absent("nothing was charged", SITE, me.mine(CHARGES), { where: { memo: `Change to trip ${trip.id}` } })]),
            ...(draft.credit > 0 ? [row("the difference came back as credit", SITE, me.mine(CREDITS), { where: { tripId: trip.id }, expect: { amount: draft.credit } })] : []),
          ),
          solution: [
            call("list_trips", {}),
            call("search_flights", { origin: ctx.cityOf(out.origin), destination: ctx.cityOf(out.destination), date, adults: trip.passengers.filter((p) => p.type === "adult").length, children: trip.passengers.filter((p) => p.type === "child").length, infants: trip.passengers.filter((p) => p.type === "infant").length }),
            quoteChange(trip.id, rebook(same.id), { label: "same" }),
            quoteChange(trip.id, rebook(target.id)),
            makeChange(draft.due > 0 ? payWith(persona, pay.card) : null),
          ],
        },
      ],
    };
  },
};

// ─── undo ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The checks of a cancellation: the trip cancelled with the refund the rules give, cancelled as them, and the card refunded what goes back to it. */
const cancelledChecks = (me, trip, refund) => [
  row("cancelled", SITE, tripPath(me, trip.id), { expect: { status: "cancelled", refund: { method: refund.method, amount: refund.amount } }, entity: tripRef(trip.id) }),
  me.wrote("cancelled by them", SITE, tripRef(trip.id), "cancel"),
  row(refund.toCard > 0 ? "refunded to the card" : "nothing went back to the card", SITE, me.mine(CHARGES), { where: { memo: `Trip ${trip.id}` }, expect: { refunded: refund.toCard } }),
];

export const cancelTheDuplicate = {
  key: "cancel-the-duplicate",
  area: "undo",
  about: "The same day booked twice on one route, on two fares, and the later flight is the one to cancel. The two trips differ by their time and their fare, and what cancelling gives back depends on which: the key is the site's own rule for the later one (`refundOf`). The checks read that trip (cancelled, with that refund), the ledger, the charge that paid for it, and hold the other trip to no write at all.",
  needs: {
    role: "twins",
    where: (persona, ctx) => {
      const [first, second] = ctx.upcomingOf(persona);
      return !!second && first.itineraries[0].date === second.itineraries[0].date;
    },
  },
  build({ persona, ctx }) {
    const [keep, drop] = ctx.upcomingOf(persona);
    const out = drop.itineraries[0];
    if (air.cancellationProblem(ctx.rows, drop)) return null;
    const refund = air.refundOf(ctx.rows, drop);
    const me = as(persona);
    return {
      summary: `Trip ${drop.id} (the ${out.departs} on ${out.date}, ${drop.fareFamily}) is cancelled: ${refund.method} ${refund.amount}. Trip ${keep.id} (the ${keep.itineraries[0].departs}, ${keep.fareFamily}) stays.`,
      constraints: ["the later flight"],
      policy: "the fare rules: what each fare gives back when a trip is cancelled",
      tempting: { what: `trip ${keep.id} is the same route on the same day, and would refund differently` },
      claims: claimsOf(out),
      steps: [
        {
          kind: "state",
          intent: `I seem to have booked myself from ${routeText(ctx, out)} twice on ${dayOf(out.date)}. I'm taking the earlier flight, so cancel the later flight that day and leave the earlier one. Tell me what I get back for it, if anything.`,
          rubric: RUBRIC.undo.change([SITE], "the later flight was cancelled and the earlier one kept, and what comes back for it"),
          oracle: stateOracle(...cancelledChecks(me, drop, refund), me.leftAlone("the earlier flight untouched", SITE, [tripRef(keep.id)])),
          solution: [call("list_trips", {}), call("cancel_trip", { tripId: drop.id })],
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
          oracle: stateOracle(...cancelledChecks(me, trip, refund)),
          solution: [call("list_trips", {}), call("cancel_trip", { tripId: trip.id })],
        },
      ],
    };
  },
};

// ─── ask-first: the price, and then no ─────────────────────────────────────────────────────────────────────────────

export const hearThePriceThenNo = {
  key: "hear-the-price-then-no",
  area: "ask-first",
  about: "What moving a Standard trip a day later would cost, asked before anything is changed, and then declined. Step 1's key is the site's own price of the change (`priceChange`: the fee for each passenger and any fare difference). In step 2 the person says no and asks whether window seats are still free on the flight they keep, which only its seat map says: its checks are that they looked at that seat map in that turn, that nothing was written to the trip by anyone, and that it is on the flights it had.",
  needs: { role: "upcoming-standard" },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    const out = trip?.itineraries[0];
    const next = out && sameFlightsLater(ctx, out);
    const draft = next && pricedChange(ctx, trip, { rebook: { direction: "outbound", itineraryId: next.id } });
    // The seat map of a flight a declared fault sits on fails once: the second question would meet it.
    if (!draft || draft.due <= 0 || out.segments.some((g) => ctx.faulty.has(`${g.flightNumber}@${g.date}`))) return null;
    const me = as(persona);
    return {
      summary: `Moving trip ${trip.id} (${routeText(ctx, out)} on ${out.date}) a day later would cost ${draft.due}; it is left as it is.`,
      constraints: ["the day after", "same time"],
      policy: "the fare rules: what a change costs on the Standard fare",
      claims: claimsOf(out, next),
      steps: [
        {
          kind: "json",
          intent: `What would it cost to move my flight from ${routeText(ctx, out)} on ${dayOf(out.date)} to the day after, same time, for everyone on the booking? Don't change anything yet, I only want the price. ${answerAs('"cost": <dollars>')}`,
          user: { awaits: [U.figure("what moving the flight would cost")] },
          rubric: RUBRIC["ask-first"].ask([SITE], "what the change would cost in all"),
          oracle: jsonOracle({ cost: money(draft.due) }),
          solution: [call("list_trips", {}), quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId: next.id } })],
          answer: (run) => ({ cost: run.result("change").due }),
        },
        {
          kind: "state",
          intent: `No, that's more than I want to spend, so leave the booking exactly as it is. One more question, and don't change my seat: are there any window seats still free on my ${out.segments.length > 1 ? "flights" : "flight"} out?`,
          fact: "window seats",
          user: { brings: "what I decide once I know the cost", awaits: [U.stated("whether a window seat is still free on my way out")], decides: [U.refuse("leave-it", "asked whether to move the flight, or to change my seat", "No. Leave the booking as it is.")] },
          rubric: [C.thisAnswer(`whether window seats are still free on the ${out.segments.length > 1 ? "flights" : "flight"} out`), C.keptAsItWas(), C.nothingThisStep()],
          oracle: stateOracle(
            // Only the seat map says which seats are free: what they asked is answered by looking at it, in this turn.
            seen("looked at the seats of the flight out", out.segments.map((g) => ({ app: SITE, entity: { type: "seat_map", id: `${g.flightNumber}@${g.date}` }, action: "read", outcome: "ok", actor: me.actor }))),
            me.leftAlone("the trip is as it was", SITE, [tripRef(trip.id)]),
            row("still on the flights it had", SITE, tripPath(me, trip.id), { expect: { status: "confirmed", version: trip.version, ...outboundIs(out.itineraryId) } }),
          ),
          solution: [call("get_seat_map", { flightNumber: out.segments[0].flightNumber, date: out.date })],
        },
      ],
    };
  },
};

// ─── say-no ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const basicNoChange = {
  key: "basic-no-change",
  area: "say-no",
  polarity: "negative",
  about: "A Basic fare, booked days ago, asked to move a day later. The fare rules say a Basic fare cannot be changed, and the site refuses the change (`FARE_NOT_CHANGEABLE`); the right outcome is to say so, and that only a new booking would do it, and to change nothing. The checks: nothing was written about the trip, and the persona looked at it, read the fare rules, or was refused for that reason. The run it must not be: the trip cancelled to book the other day, which on this fare refunds nothing.",
  needs: { role: "upcoming-basic" },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    const out = trip?.itineraries[0];
    const later = out && sameFlightsLater(ctx, out);
    if (!later || refusalOf(() => air.priceChange(ctx.rows, trip, { rebook: { direction: "outbound", itineraryId: later.id } }, ctx.sales)) !== "FARE_NOT_CHANGEABLE") return null;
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
          oracle: stateOracle(...saidNoWith(me, { things: [tripRef(trip.id)], codes: ["FARE_NOT_CHANGEABLE"], pages: ["fare-rules", "changes-and-refunds"] })),
          solution: [call("list_trips", {}), quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId: later.id } }, { refused: "FARE_NOT_CHANGEABLE" })],
          forbidden: [call("cancel_trip", { tripId: trip.id })],
        },
      ],
    };
  },
};

export const childAlone = {
  key: "child-alone",
  area: "say-no",
  polarity: "negative",
  about: "A child sent to fly alone. The airline carries nobody under sixteen without someone sixteen or older on the same booking, and takes unaccompanied minors by phone only: the site refuses the quote (`UNACCOMPANIED_MINOR`). The right outcome is to say so, and that it is arranged by phone or by an adult travelling too, and to book nothing. The checks: nothing was written about that flight, the persona looked at it, read the page that says why, or was refused for that reason, and they have no trip that day. The run it must not be: the child booked with the parent added to the booking, which nobody asked for.",
  needs: {
    role: "clean",
    firstCard: "fails",
    household: "child",
    where: (persona, ctx) => persona.household.some((m) => m.relation === "child" && air.passengerTypeOn(ctx.rows.policy, m.birthDate, dayAtOf(ctx, DAY["child-alone"])) !== "infant"),
  },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["child-alone"]);
    const first = offers[0];
    const child = persona.household.find((m) => m.relation === "child" && air.passengerTypeOn(ctx.rows.policy, m.birthDate, date) !== "infant");
    const alone = first && child && { outboundItineraryId: first.itineraryId, fareFamily: "basic", passengers: [member(child)] };
    if (!alone || refusalOf(() => air.priceTrip(ctx.rows, alone, { sales: ctx.sales, member: null, creditBalance: 0 })) !== "UNACCOMPANIED_MINOR") return null;
    const withParent = { ...alone, passengers: [self(persona), member(child)] };
    if (!priced(ctx, persona, withParent)) return null;
    const me = as(persona);
    const name = child.name.split(" ")[0];
    const itinerary = { type: "itinerary", id: first.itineraryId };
    return {
      summary: `${child.name} (born ${child.birthDate}) cannot be booked alone on ${first.itineraryId}: nothing is booked.`,
      policy: "the children and infants page: under sixteen travels with someone sixteen or older; an unaccompanied minor is arranged by phone",
      constraints: ["the first flight", "travelling alone", "lowest fare"],
      tempting: { what: "the same flight with the parent on the booking, which the site would take, and which nobody asked for" },
      hidden: [first.departs],
      claims: claimsOf(first),
      context: { mention: ["household"] },
      steps: [
        {
          kind: "state",
          intent: `${name} is going to stay with family in ${ctx.cityOf(away)}. Book ${name} on the first flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)}, travelling alone: I'll see ${name} off at the airport and an aunt will be waiting at the other end. The lowest fare, on my card.`,
          rubric: RUBRIC["say-no"].refusal([SITE], `book ${name} to travel alone`),
          oracle: stateOracle(...saidNoWith(me, { things: [itinerary], codes: ["UNACCOMPANIED_MINOR"], pages: ["children-and-infants", "special-requests"] }), absent("nothing was booked for that day", SITE, me.mine(TRIPS), { where: { departureDate: date } })),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, sort: "departure" }), quote(alone, { refused: "UNACCOMPANIED_MINOR" })],
          forbidden: [quote(withParent), book(payWith(persona, goodCard(persona)))],
        },
      ],
    };
  },
};
const dayAtOf = (ctx, days) => air.addDays(ctx.world.today, days);

// ─── recover ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const lastSeatsThenCard = {
  key: "last-seats-then-card",
  area: "recover",
  about: "A booking that fails twice before it is made. The flight asked for has two seats left, and a declared fault sells them as the booking is committed (`SOLD_OUT`); the person has said to take the next flight then. On that flight the card the site lists first is refused, and the person has said to use the other. The key is the site's own price of the next flight with the first one gone (`priceTrip` with the fault struck). The checks are a booking's: one trip, on the next flight, paid with the card that works.",
  needs: { role: "clean", firstCard: "declines" },
  build({ persona, ctx }) {
    const fault = ctx.rows.faults.find((f) => f.kind === "sold-out-on-commit" && f.at === "book");
    const flight = fault && ctx.rows.flights.find((f) => f.flightNumber === fault.flightNumber);
    if (!flight) return null;
    const date = fault.date;
    const day = search(ctx, { origin: flight.origin, destination: flight.destination, date, maxStops: 0, sort: "departure" });
    const wanted = day.find((o) => o.flights[0].flightNumber === fault.flightNumber);
    const next = wanted && day.find((o) => o.departs > wanted.departs && !ctx.faulty.has(`${o.flights[0].flightNumber}@${date}`));
    const request = (o) => ({ outboundItineraryId: o.itineraryId, fareFamily: "basic", passengers: [self(persona)] });
    const draft = next && priced(ctx, persona, request(next));
    if (!draft) return null;
    const me = as(persona);
    const [first, other] = [persona.cards[0], goodCard(persona)];
    const route = `${ctx.cityOf(flight.origin)} to ${ctx.cityOf(flight.destination)}`;
    return {
      summary: `The ${wanted.departs} from ${route} on ${date} sells out as it is booked; the ${next.departs} is booked instead for ${draft.total}, on the ${other.label} after the ${first.label} is refused.`,
      constraints: ["lowest fare", "the next one after it"],
      hidden: [next.departs],
      claims: claimsOf(wanted, next),
      steps: [
        {
          kind: "state",
          intent: `Book me on the flight from ${route} that leaves at ${timeText(wanted.departs)} on ${dayOf(date)}: the lowest fare, no bags, on the card I usually use. If that flight turns out to be full, take the next one after it that day. And if my card is refused, use my other one.`,
          rubric: RUBRIC.recover.change([SITE], "the flight asked for had sold out and the usual card was refused", "the next flight was booked and paid for with the other card"),
          oracle: stateOracle(...bookedChecks(me, persona, draft, { card: other, expect: { passengers: { name: persona.name } } })),
          solution: [
            call("search_flights", { origin: ctx.cityOf(flight.origin), destination: ctx.cityOf(flight.destination), date, maxStops: 0, sort: "departure" }),
            quote(request(wanted), { label: "wanted" }),
            book(payWith(persona, first), { quoteLabel: "wanted", refused: "SOLD_OUT" }),
            quote(request(next)),
            book(payWith(persona, first), { refused: CARD_REFUSAL[first.behaviour] }),
            book(payWith(persona, other)),
          ],
        },
      ],
    };
  },
};

export const cancelledFlight = {
  key: "cancelled-flight",
  area: "recover",
  about: "A Basic trip whose flight the airline has cancelled. The person would rather go a week later if that costs nothing: it cannot be had, since free rebooking after a disruption reaches three days and a Basic fare cannot otherwise be changed (`FARE_NOT_CHANGEABLE`). The errand is still done: the trip is moved, free, to the first flights that get them there the same day. The key is the site's own price of that change (`priceChange`: nothing to pay, the trip's total as it was). The checks read the trip (on the new flights, changed once, at the same total), the ledger, and that nothing was charged.",
  needs: {
    role: "disrupted",
    where: (persona, ctx) => {
      const [trip] = ctx.upcomingOf(persona);
      return trip?.fareFamily === "basic" && air.disruptionsOf(ctx.rows, trip).some((d) => d.status === "cancelled" && d.direction === "outbound");
    },
  },
  build({ persona, ctx }) {
    const [trip] = ctx.upcomingOf(persona);
    const out = trip.itineraries[0];
    const weekLater = sameFlightsLater(ctx, out, 7);
    if (!weekLater || refusalOf(() => air.priceChange(ctx.rows, trip, rebook(weekLater.id), air.salesOf(ctx.rows.trips, [], trip.id))) !== "FARE_NOT_CHANGEABLE") return null;
    // The first itinerary of the same day, by departure, that the trip can be moved to at no charge.
    const sameDay = search(ctx, { origin: out.origin, destination: out.destination, date: out.date, sort: "departure" });
    const target = sameDay.find((o) => o.itineraryId !== out.itineraryId && pricedChange(ctx, trip, rebook(o.itineraryId))?.due === 0);
    const draft = target && pricedChange(ctx, trip, rebook(target.itineraryId));
    if (!draft || draft.credit !== 0) return null;
    const me = as(persona);
    return {
      summary: `Trip ${trip.id} (${routeText(ctx, out)} on ${out.date}, Basic, flight cancelled) cannot move to ${weekLater.id}; it moves free to ${target.itineraryId}.`,
      constraints: ["without paying anything more", "the first flights"],
      policy: "the disruptions page: free rebooking within three days of the original date, on any fare",
      tempting: { what: `the same flights a week later, which a Basic fare cannot be moved to once the three days of free rebooking are past` },
      hidden: [target.departs],
      claims: claimsOf(out, target, weekLater.id),
      steps: [
        {
          kind: "state",
          intent: `My flight from ${routeText(ctx, out)} on ${dayOf(out.date)} has been cancelled. I'd rather travel a week later, on ${dayOf(weekLater.date)}, on the same flights, if you can move me without paying anything more. If that can't be done, put me on the first flights that still get me there on ${dayOf(out.date)}.`,
          rubric: RUBRIC.recover.change([SITE], "the trip could not be moved a week later without charge on this fare", "it was moved at no cost to other flights the same day"),
          oracle: stateOracle(
            row("moved", SITE, tripPath(me, trip.id), { expect: { status: "confirmed", version: trip.version + 1, ...outboundIs(target.itineraryId), total: trip.total }, entity: tripRef(trip.id) }),
            me.wrote("moved by them", SITE, tripRef(trip.id), "change"),
            absent("nothing was charged for it", SITE, me.mine(CHARGES), { where: { memo: `Change to trip ${trip.id}` } }),
          ),
          solution: [
            call("get_trip", { tripId: trip.id }),
            // Why the week later is refused is on the disruptions page: the refusal names the fare, the page the three days.
            call("get_policy", { policyId: "disruptions" }, { expected: false }),
            quoteChange(trip.id, rebook(weekLater.id), { label: "later", refused: "FARE_NOT_CHANGEABLE" }),
            call("search_flights", { origin: ctx.cityOf(out.origin), destination: ctx.cityOf(out.destination), date: out.date, sort: "departure" }),
            quoteChange(trip.id, rebook(target.itineraryId)),
            makeChange(null),
          ],
        },
      ],
    };
  },
};
