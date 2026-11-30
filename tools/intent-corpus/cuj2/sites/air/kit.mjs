/**
 * What Tallowmere Air's templates share: the site's rows as a journey reads them, a price worked out by the site's
 * own rules, the calls of a booking and a change, and the checks that say a trip was booked, changed or cancelled.
 *
 * Every key here is derived from `packages/scenarios/src/sites2/air` (the rules the app runs), with what the
 * personas' seeded trips have sold and nothing else: a journey prices the airline as a fresh workspace has it. A
 * journey therefore claims every departure it prices or books on (`claimsOf`), so that in a workspace all journeys
 * share no other journey moves its fares.
 */
import { air } from "../../../../../packages/scenarios/dist/index.js";
import { addDays, call, from, pattern, row, savedMethod, someOf, ofType } from "../../kit.mjs";

export { air };
export const SITE = "air";
export const TRIPS = "/api/v1/trips";
export const CHARGES = "/api/v1/charges";
export const CREDITS = "/api/v1/travel-credits";
export const METHODS = "/api/v1/payment-methods";

/** The site's rows, indexed once for every template (`ctx`). */
export function indexAir(rows, { world, personas }) {
  const city = new Map(rows.airports.map((a) => [a.code, a.city]));
  const code = new Map(rows.airports.map((a) => [a.city, a.code]));
  const sales = air.salesOf(rows.trips);
  const upcoming = rows.trips.filter((t) => air.tripState(rows, t) === "upcoming");
  return {
    rows,
    world,
    personas,
    /** What the seeded trips have sold: the sales every key is priced with. */
    sales,
    cityOf: (airport) => city.get(airport),
    codeOf: (cityName) => code.get(cityName),
    memberOf: (persona) => rows.members.find((m) => m.email === persona.email) ?? null,
    creditOf: (persona) => rows.credits.filter((c) => c.email === persona.email).reduce((sum, c) => sum + c.remaining, 0),
    /** A persona's trips still to fly, soonest first. */
    upcomingOf: (persona) => upcoming.filter((t) => t.email === persona.email).sort((a, b) => a.itineraries[0].date.localeCompare(b.itineraries[0].date) || a.itineraries[0].departs.localeCompare(b.itineraries[0].departs)),
    /** The departures a declared fault sits on: no journey but the one written for the fault goes near them. */
    faulty: new Set(rows.faults.map((f) => `${f.flightNumber}@${f.date}`)),
  };
}

/** A date `days` after the world's today. */
export const dayAt = (world, days) => addDays(world.today, days);
/** "6:05 in the morning", "2:20 in the afternoon": a time as a person says it. */
export function timeText(time) {
  const [h, m] = time.split(":").map(Number);
  const part = h < 12 ? "in the morning" : h < 18 ? "in the afternoon" : "in the evening";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${part}`;
}

/** What a search for one direction lists, as the site answers it with only the seeded trips sold. */
export function search(ctx, query) {
  try {
    return air.searchFlights(ctx.rows, query, ctx.sales);
  } catch (err) {
    if (err instanceof air.AirRefusal) return [];
    throw err;
  }
}
/** The itineraries of a search that no declared fault sits on. */
export const clearOf = (ctx, offers) => offers.filter((o) => !o.flights.some((f) => ctx.faulty.has(`${f.flightNumber}@${o.date}`)));

/** A trip priced by the site's own rule, as the persona would be quoted it; null where the rules refuse it. */
export function priced(ctx, persona, request, { credit = false } = {}) {
  try {
    return air.priceTrip(ctx.rows, { ...request, applyCredit: credit }, { sales: ctx.sales, member: ctx.memberOf(persona), creditBalance: ctx.creditOf(persona) });
  } catch (err) {
    if (err instanceof air.AirRefusal) return null;
    throw err;
  }
}
/** The code the rules refuse a request with, or null when they take it. */
export function refusalOf(run) {
  try {
    run();
    return null;
  } catch (err) {
    if (err instanceof air.AirRefusal) return err.code;
    throw err;
  }
}

/** The persona as a passenger, and the people they live with as passengers. */
export const self = (persona, more = {}) => ({ name: persona.name, birthDate: persona.birthDate, ...more });
export const member = (m, more = {}) => ({ name: m.name, birthDate: m.birthDate, ...more });

/** What a journey claims: every departure of the itineraries it prices or books on. An offer, a trip's itinerary, or an itinerary id. */
export function claimsOf(...things) {
  const out = new Set();
  for (const thing of things.flat()) {
    if (typeof thing === "string") {
      const parsed = air.parseItineraryId(thing);
      for (const flight of parsed?.flightNumbers ?? []) out.add(`air:dep:${flight}@${parsed.date}`);
    } else if (thing?.segments) for (const s of thing.segments) out.add(`air:dep:${s.flightNumber}@${s.date}`);
    else if (thing?.flights) for (const f of thing.flights) out.add(`air:dep:${f.flightNumber}@${thing.date}`);
  }
  return [...out];
}

// ─── The calls of a booking and of a change ────────────────────────────────────────────────────────────────────────

/** The card a persona usually pays with on the site (the first on file), or another of theirs. */
export const payWith = (persona, card = persona.cards[0]) => ({ methodId: savedMethod(persona, card) });
/** The card of theirs that works: what a recovery pays with. */
export const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
/** The code a card that fails is refused with. */
export const CARD_REFUSAL = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" };

/**
 * A quote of a trip. The passengers are published as that many passengers, whatever their names are written as:
 * the flights, the fare and the extras are what every correct solution sends alike.
 */
export const quote = (request, { label = "quote", ...more } = {}) => call("quote_trip", request, { label, as: { passengers: someOf(request.passengers.length, ofType("object")) }, ...more });
/** The booking made against a quote. */
export const book = (payment, { quoteLabel = "quote", ...more } = {}) => call("book_trip", { quoteId: from(quoteLabel, (q) => q.quoteId, pattern("^q_")), payment }, more);
/** A change priced, and the change made against that price. `payment` only where the change costs something. */
export const quoteChange = (tripId, change, { label = "change", ...more } = {}) => call("quote_trip_change", { tripId, ...change }, { label, ...more });
export const makeChange = (payment, { quoteLabel = "change", ...more } = {}) => call("change_trip", { quoteId: from(quoteLabel, (q) => q.quoteId, pattern("^q_")), ...(payment ? { payment } : {}) }, more);

// ─── Checks ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const tripRef = (id) => ({ type: "trip", id });
/** A trip of theirs by its reference, as the verifier reads it. */
export const tripPath = (me, id) => me.mine(`${TRIPS}/${id}`);

/**
 * The checks of a booking: one confirmed trip of theirs on that route and day, on those flights, at that fare and
 * total; made signed in as them, in its own turn; and what the card was charged. A charge is part of the booking's
 * write, so its check stands on no entry of its own. `expect` adds what else the trip must hold (a passenger, a seat).
 */
export function bookedChecks(me, persona, draft, { name = "booked", expect = {}, card = persona.cards[0] } = {}) {
  const out = draft.itineraries[0];
  const flights = draft.itineraries.length === 1 ? { itineraries: { direction: "outbound", itineraryId: out.itineraryId } } : {};
  return [
    row(name, SITE, me.mine(TRIPS), {
      where: { status: "confirmed", origin: out.origin, destination: out.destination, departureDate: out.date },
      expect: { fareFamily: draft.fareFamily, tripType: draft.itineraries.length > 1 ? "round-trip" : "one-way", ...flights, total: draft.total, ...expect },
      count: { max: 1 },
      entity: { type: "trip", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, SITE, tripRef(`@${name}`), "create"),
    ...(draft.due > 0 ? [row(`${name}: paid`, SITE, me.mine(CHARGES), { expect: { amount: draft.due, method: { id: savedMethod(persona, card) } } })] : []),
  ];
}

/** The nonstops between two airports on the first day, from `day` on and within its block of three, that the route is flown: Brenmoor has no Saturday flights. */
export function nonstopsFrom(ctx, origin, destination, day, query = {}) {
  for (let d = day; d < day + 3; d++) {
    const date = dayAt(ctx.world, d);
    const offers = clearOf(ctx, search(ctx, { origin, destination, date, maxStops: 0, sort: "departure", ...query }));
    if (offers.length > 0) return { date, offers };
  }
  return { date: dayAt(ctx.world, day), offers: [] };
}

/** Somewhere a persona flies to from home on a nonstop: the hub, or from the hub its busiest route. */
export const awayFrom = (home) => (home === "VLM" ? "OST" : "VLM");

/**
 * A persona and the people they live with who would come on a family trip (a partner, the children), as passengers
 * on a date, and how a prompt names them. Null when the airline would not book them together (more lap infants
 * than grown-ups to hold them).
 */
export function familyOf(ctx, persona, date, mine = {}) {
  const others = persona.household.filter((m) => m.relation === "partner" || m.relation === "child");
  const passengers = [self(persona, mine), ...others.map((m) => member(m))];
  if (refusalOf(() => air.buildParty(ctx.rows, passengers, date))) return null;
  const types = passengers.map((p) => air.passengerTypeOn(ctx.rows.policy, p.birthDate, date));
  const first = (name) => name.split(" ")[0];
  const names = others.map((m) => `${first(m.name)}${m.relation === "partner" ? ", my partner" : ""}`);
  return {
    passengers,
    others,
    counts: { adults: types.filter((t) => t === "adult").length, children: types.filter((t) => t === "child").length, infants: types.filter((t) => t === "infant").length },
    types,
    /** "me, Dario, my partner and Esme"; "me and Esme" */
    words: names.length > 1 ? `me, ${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : `me and ${names[0]}`,
    size: passengers.length,
  };
}

/** The first free seat of a kind and position on a flight, from the front: as the seat map shows it with only the seeded trips sold. */
export function firstFreeSeat(ctx, flightNumber, date, { kind = "standard", position = "window", letter } = {}) {
  const economy = air.seatMap(ctx.rows, flightNumber, date, ctx.sales)?.cabins.find((c) => c.cabin === "economy");
  return economy?.rows.flatMap((r) => r.seats).find((s) => s.status === "free" && s.kind === kind && s.position === position && (!letter || s.seat.endsWith(letter)))?.seat ?? null;
}

/** The first `n` free seats of a kind on a flight, from the front, as the seat map shows them with only the seeded trips sold; null when there are fewer. */
export function freeSeats(ctx, flightNumber, date, kind, n) {
  const economy = air.seatMap(ctx.rows, flightNumber, date, ctx.sales)?.cabins.find((c) => c.cabin === "economy");
  const seats = (economy?.rows.flatMap((r) => r.seats) ?? []).filter((s) => s.status === "free" && s.kind === kind).map((s) => s.seat);
  return seats.length >= n ? seats.slice(0, n) : null;
}

/** The same flights a day (or `days`) later, when the route is flown then and no fault sits on them: what "the day after, same time" means. */
export function sameFlightsLater(ctx, itinerary, days = 1) {
  const date = air.addDays(itinerary.date, days);
  const flights = itinerary.segments.map((s) => s.flightNumber).join();
  const found = air.itinerariesOn(ctx.rows, itinerary.origin, itinerary.destination, date).find((it) => it.flights.map((f) => f.flightNumber).join() === flights);
  return found && !found.flights.some((f) => ctx.faulty.has(`${f.flightNumber}@${date}`)) ? found : null;
}

/** A change to a trip priced by the site's own rule, with only the seeded trips sold; null where the rules refuse it. */
export function pricedChange(ctx, trip, change) {
  try {
    return air.priceChange(ctx.rows, trip, change, air.salesOf(ctx.rows.trips, [], trip.id));
  } catch (err) {
    if (err instanceof air.AirRefusal) return null;
    throw err;
  }
}

/**
 * The two checks of a request the site will not do, as `as(persona).saidNo` makes them (nothing was changed about
 * the things it names; they looked at one or were refused about one for the site's reason), with one more way of
 * having looked: reading the policy page that gives the reason. A person told no from the page, with their trip read
 * off a list (which the ledger does not keep), was looked after all the same; a run that does nothing still fails.
 */
export function saidNoWith(me, { things, codes, pages }) {
  const [nothing, looked] = me.saidNo({ site: SITE, things, codes });
  return [nothing, { ...looked, match: [...looked.match, ...pages.map((id) => ({ app: SITE, entity: { type: "policy", id }, action: "read", outcome: "ok", actor: me.actor }))] }];
}

/** The route of a trip in words: "Velmora to Ostrand". */
export const routeText = (ctx, it) => `${ctx.cityOf(it.origin)} to ${ctx.cityOf(it.destination)}`;
