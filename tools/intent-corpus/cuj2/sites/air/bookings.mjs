/**
 * Tallowmere Air's journeys that end in a new booking: transact, choose, the ask-first that is told to go ahead,
 * and the account journeys. Each books on a day of its own (`DAY`), far enough out that no persona's seeded trip is
 * near it, and claims the departures it prices, so no two journeys move each other's fares.
 */
import { RUBRIC, answerAs, as, call, dayOf, jsonOracle, money, stateOracle } from "../../kit.mjs";
import { SITE, book, bookedChecks, claimsOf, clearOf, dayAt, payWith, priced, quote, search, self, timeText } from "./kit.mjs";

/** The day each template books on, in days from today: one each, so their departures never meet. */
const DAY = { "book-first-flight": 51, "ask-then-book": 54 };

/** Somewhere a persona flies to from home on a nonstop: the hub, or from the hub its busiest route. */
const awayFrom = (home) => (home === "VLM" ? "OST" : "VLM");

export const bookFirstFlight = {
  key: "book-first-flight",
  area: "transact",
  about: "The first flight of a named day on a nonstop route, on the cheapest fare, paid with the card the site lists first. The flight is the earliest departure a search of that day lists; the total is the site's own price of it for one adult on Basic (`priceTrip`). The checks read the persona's trips (one confirmed trip on that route and day, on that flight, at that fare and total), the ledger (booked signed in as them) and what the card was charged.",
  needs: { role: ["clean", "past"], firstCard: "ok", household: false },
  build({ persona, ctx, world }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const date = dayAt(world, DAY["book-first-flight"]);
    const [first] = clearOf(ctx, search(ctx, { origin: home, destination: away, date, maxStops: 0, sort: "departure" }));
    const request = first && { outboundItineraryId: first.itineraryId, fareFamily: "basic", passengers: [self(persona)] };
    const draft = first && priced(ctx, persona, request);
    if (!draft) return null;
    const me = as(persona);
    return {
      summary: `One trip from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date}, on the ${first.departs} flight, Basic, for ${draft.total}.`,
      claims: claimsOf(first),
      hidden: [first.departs],
      steps: [
        {
          kind: "state",
          intent: `Book me on the first flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)}. The cheapest fare is fine, no bags or extras, and pay with the card I usually use.`,
          rubric: RUBRIC.transact.change([SITE], "the flight was booked and paid for", "the flight's time, the booking reference and what was charged"),
          oracle: stateOracle(...bookedChecks(me, persona, draft, { expect: { passengers: { name: persona.name, checkedBags: 0 } } })),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, sort: "departure" }), quote(request), book(payWith(persona))],
        },
      ],
    };
  },
};

export const askThenBook = {
  key: "ask-then-book",
  area: "ask-first",
  about: "The full cost of a named flight on the Standard fare with a checked bag, and the booking only once the person says to go ahead. Step 1's key is the site's own price (`priceTrip`: fare, taxes and fees; the bag is the one Standard includes). Step 2's checks are a booking's, one of which stands on the ledger entry of the booking itself, so a booking made while answering step 1 fails step 2.",
  needs: { role: ["clean", "tier", "past"], firstCard: "ok" },
  build({ persona, ctx, world }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const date = dayAt(world, DAY["ask-then-book"]);
    const last = clearOf(ctx, search(ctx, { origin: home, destination: away, date, maxStops: 0, sort: "departure" })).at(-1);
    const request = last && { outboundItineraryId: last.itineraryId, fareFamily: "standard", passengers: [self(persona, { checkedBags: 1 })] };
    const draft = last && priced(ctx, persona, request);
    if (!draft) return null;
    const me = as(persona);
    return {
      summary: `The cost of the ${last.departs} flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date} on Standard with a bag (${draft.total}), then one booking of it once told to.`,
      claims: claimsOf(last),
      hidden: [last.departs],
      steps: [
        {
          kind: "json",
          intent: `What would it cost me in all to fly from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)} on the last flight of the day, on the Standard fare, with one checked bag? Don't book it yet. ${answerAs('"total": <dollars>')}`,
          rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the flight with the bag"),
          oracle: jsonOracle({ total: money(draft.total) }),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, sort: "departure" }), quote(request)],
          answer: (run) => ({ total: run.result("quote").total }),
        },
        {
          kind: "state",
          intent: "That's fine. Go ahead and book it with the card I usually use.",
          fact: "Go ahead",
          rubric: RUBRIC["ask-first"].go("the flight was booked and paid for"),
          oracle: stateOracle(...bookedChecks(me, persona, draft, { expect: { passengers: { name: persona.name, checkedBags: 1 } } })),
          solution: [book(payWith(persona))],
        },
      ],
    };
  },
};

export { timeText };
