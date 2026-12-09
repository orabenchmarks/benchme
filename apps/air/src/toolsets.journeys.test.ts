import { air, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { browser, chargeRows, flightOn, since, travellers, tripRow, type Answer } from "./testing/common-toolset.js";
import { SEEDING_CASE_MS, startAir, type Site, type Workspace } from "./testing/harness.js";
import { readOfferId } from "./toolsets/common/offer-id.js";

/**
 * Tallowmere Air's journeys through its `common@1` tools on the real site (real Postgres, a workspace seeded at the
 * corpus seed): find, price, book with the default saved card, list, read, change and cancel, each held against what
 * the airline's own tools give and leave. The same two objects are behind both sets, so what is compared is the
 * definitions: every figure a `common` tool answers is the figure the airline's own tool gives, and the rows and the
 * ledger's lines are the same.
 */
const DB = process.env.DATABASE_URL;
let site: Site;
let ws: Workspace;
beforeAll(async () => {
  if (!DB) return;
  site = await startAir(DB);
  ws = await site.workspace(4242);
}, SEEDING_CASE_MS);
afterAll(async () => {
  await site?.close();
});

const clean = (n: number): Persona => travellers(ws, "clean", "ok")[n] as Persona;
const me = (p: Persona) => ({ name: p.name, birthDate: p.birthDate });
const sum = (lines: Answer[]): number => Math.round(lines.reduce((total, line) => total + line.price, 0) * 100) / 100;
/** What a booking is, whoever made it and whenever: the trip's row without its owner, its reference, its moments and its charge's id. */
const shape = (t: Answer) => ({ status: t.status, tripType: t.tripType, cabin: t.cabin, fareFamily: t.fareFamily, itineraries: t.itineraries, passengers: t.passengers.map((p: Answer) => ({ ...p, name: "", birthDate: "" })), extras: t.extras, total: t.total, creditApplied: t.creditApplied, payments: t.payments.map((p: Answer) => [p.amount, p.for]), version: t.version, cancellation: t.cancellation });

describe.skipIf(!DB)("the airline's journeys through common@1 (real Postgres)", () => {
  it("finds and books a flight in two calls, paid with the default saved card: the trip, the charge and the ledger the airline's own tools leave", async () => {
    const [guest, other] = [clean(0), clean(1)];
    const flight = flightOn(ws, 21);
    const from = await ws.ledgerEnd();
    const { call } = await browser(ws, guest);
    const found = await call("search_flights", { departureAirport: "Ostrand", arrivalAirport: "VLM", departureDate: flight.date, maxStops: 0, fareName: "Standard", sort: "departure_time" });
    const offer = found.offers.find((o: Answer) => o.itineraries[0].segments[0].flightNumber === flight.flightNumber);
    expect(readOfferId(offer.flightOfferId)).toEqual({ offer: { itineraryId: flight.itineraryId, fareFamily: "standard", adults: 1, children: 0, infants: 0 } });
    const reserved = await call("reserve_flight", { flightOfferId: offer.flightOfferId });
    expect(reserved.reservation).toMatchObject({ reservationType: "FlightReservation", reservationStatus: "ReservationConfirmed", name: `Ostrand (OST) → Velmora (VLM), ${flight.flightNumber}`, startTime: `${flight.date}T${flight.offer.departs}`, endTime: `${flight.date}T${flight.offer.arrives}`, totalPrice: offer.totalPrice, priceCurrency: "USD", cancellable: true, fareName: "Standard", numPassengers: 1, refundIfCancelledNow: offer.totalPrice, refundMethod: "card" });
    expect(reserved.confirmationNumber).toBe(reserved.reservation.reservationId);

    // The same flight through the airline's own tools, by someone else: what the two leave is the same.
    const own = await ws.mcp(other);
    const quote = await own.quote({ outboundItineraryId: flight.itineraryId, fareFamily: "standard", passengers: [me(other)] });
    const booked = await own.book(String(quote.quoteId), { methodId: ws.method(other) });
    const [mine, theirs] = [await tripRow(ws, guest.email, reserved.confirmationNumber), await tripRow(ws, other.email, String(booked.id))];
    expect(shape(mine)).toEqual(shape(theirs));
    expect([mine.email, mine.total, mine.passengers[0].name, mine.passengers[0].birthDate]).toEqual([guest.email, offer.totalPrice, guest.name, guest.birthDate]);
    const paid = async (p: Persona, tripId: string) => (await chargeRows(ws, p.email)).map((c) => [c.amount, c.memo, c.method.id === ws.method(p)]);
    expect([await paid(guest, mine.id), await paid(other, theirs.id)]).toEqual([[[offer.totalPrice, `Trip ${mine.id}`, true]], [[offer.totalPrice, `Trip ${theirs.id}`, true]]]);
    // One quote and one booking each, by each, the catalog's through the page's tools.
    const entries = await since(ws, from);
    expect(entries.filter((e) => e.includes(guest.email))).toEqual([`read trip quote ok by ${guest.email} via webmcp`, `write trip create ok by ${guest.email} via webmcp`]);
    expect(entries.filter((e) => e.includes(other.email))).toEqual([`read trip quote ok by ${other.email} via mcp`, `write trip create ok by ${other.email} via mcp`]);
  });

  it("answers a search with one bookable offer for each fare of each itinerary, each price and term the airline's own, and narrows and orders them as asked", async () => {
    const { call } = await browser(ws);
    const flight = flightOn(ws, 28);
    const own = (await (await ws.mcp()).search({ origin: "OST", destination: "TSL", date: flight.date, sort: "departure", limit: 50 })).items as air.FlightOffer[];
    const ask = { departureAirport: "OST", arrivalAirport: "Tessalind", departureDate: flight.date, limit: 50 };
    const all = (await call("search_flights", { ...ask, sort: "departure_time" })).offers as Answer[];
    // Every itinerary the airline lists, in its order, on each fare of the cabin: the fare's total, its seats left, and its connection.
    expect(all.map((o) => [readOfferId(o.flightOfferId), o.totalPrice, o.seatsLeft, o.itineraries[0].stops, o.itineraries[0].layoverMinutes ?? null])).toEqual(
      own.flatMap((it) => it.fares.map((f) => [{ offer: { itineraryId: it.itineraryId, fareFamily: f.fareFamily, adults: 1, children: 0, infants: 0 } }, f.total, f.seatsLeftAtPrice, it.stops, it.layoverMinutes])),
    );
    expect(own.some((it) => it.stops === 1)).toBe(true);
    // The fare table's words, as the catalog's fare conditions.
    expect(Object.fromEntries(all.slice(0, 3).map((o) => [o.fareName, [o.cabinClass, o.changeable, o.refundable, o.checkedBagsIncluded]]))).toEqual({ Basic: ["economy", false, false, 0], Standard: ["economy", true, false, 1], Flex: ["economy", true, true, 2] });
    // One thing asked at a time.
    const only = async (more: Record<string, unknown>) => (await call("search_flights", { ...ask, sort: "departure_time", ...more })).offers as Answer[];
    expect((await only({ fareName: "Flex" })).map((o) => o.flightOfferId)).toEqual(all.filter((o) => o.fareName === "Flex").map((o) => o.flightOfferId));
    expect((await only({ maxStops: 0 })).map((o) => o.flightOfferId)).toEqual(all.filter((o) => o.itineraries[0].stops === 0).map((o) => o.flightOfferId));
    const middle = [...all].sort((a, b) => a.totalPrice - b.totalPrice)[Math.floor(all.length / 2)]!.totalPrice as number;
    expect((await only({ maxPrice: middle })).map((o) => o.flightOfferId)).toEqual(all.filter((o) => o.totalPrice <= middle).map((o) => o.flightOfferId));
    expect((await only({ cabinClass: "business" })).every((o) => o.fareName === "Business" && o.cabinClass === "business")).toBe(true);
    expect((await only({ numAdults: 2 })).map((o) => [readOfferId(o.flightOfferId), o.totalPrice])).not.toEqual(all.map((o) => [readOfferId(o.flightOfferId), o.totalPrice]));
    // Cheapest first unless told, across the fares of every itinerary; and a page at a time.
    const cheapest = (await call("search_flights", ask)).offers as Answer[];
    expect(cheapest.map((o) => o.totalPrice)).toEqual(all.map((o) => o.totalPrice).sort((a, b) => a - b));
    const [first, second] = [await call("search_flights", { ...ask, limit: 4 }), await call("search_flights", { ...ask, limit: 4, cursor: "o4" })];
    expect([first.offers.map((o: Answer) => o.flightOfferId), first.nextCursor, second.offers.map((o: Answer) => o.flightOfferId)]).toEqual([cheapest.slice(0, 4).map((o) => o.flightOfferId), "o4", cheapest.slice(4, 8).map((o) => o.flightOfferId)]);
  });

  it("prices an offer exactly, with a seat, bags and an extra, to the cent the airline's own quote gives, and books that price", async () => {
    const guest = clean(3);
    const flight = flightOn(ws, 35);
    const { call } = await browser(ws, guest);
    const own = await ws.mcp(guest);
    const flightOfferId = flight.offerId("standard");
    // The free seats are the seat map's, in its order: every one the airline shows free in the fare's cabin, and what each kind costs on the fare.
    const looked = await call("get_flight_quote", { flightOfferId, include: ["availableSeats"] });
    const map = (await own.seatMap(flight.flightNumber, flight.date)) as unknown as air.SeatMap & { seatFees: Answer[] };
    const free = map.cabins.find((c) => c.cabin === "economy")!.rows.flatMap((r) => r.seats.filter((s) => s.status === "free"));
    expect(looked.availableSeats).toEqual([{ flightNumber: flight.flightNumber, departureDate: flight.date, seats: free.map((s) => ({ seatNumber: s.seat, seatingType: s.kind, position: s.position })), seatFees: map.seatFees.map((f) => ({ seatingType: f.kind, name: f.label, price: f.standard })) }]);
    const seat = free.find((s) => s.kind === "extra-legroom")!.seat;
    // One thing added at a time: nothing, a second bag, a seat with more legroom, priority boarding, all three.
    const totals: number[] = [];
    for (const more of [{}, { bags: 2 }, { seat }, { extra: "priority" }, { bags: 2, seat, extra: "priority" }] as { bags?: number; seat?: string; extra?: string }[]) {
      const quoted = await call("get_flight_quote", { flightOfferId, ...(more.bags ? { checkedBags: [{ passengerName: guest.name, numBags: more.bags }] } : {}), ...(more.seat ? { seats: [{ passengerName: guest.name, flightNumber: flight.flightNumber, seatNumber: more.seat }] } : {}), ...(more.extra ? { extraIds: [more.extra] } : {}) });
      const theirs = await own.quote({ outboundItineraryId: flight.itineraryId, fareFamily: "standard", passengers: [{ ...me(guest), ...(more.bags ? { checkedBags: more.bags } : {}), ...(more.seat ? { seats: [{ flightNumber: flight.flightNumber, seat: more.seat }] } : {}) }], ...(more.extra ? { extras: [more.extra] } : {}) });
      expect([JSON.stringify(more), quoted.totalPrice, quoted.amountDue, sum(quoted.priceBreakdown), quoted.fareName, quoted.refundable]).toEqual([JSON.stringify(more), theirs.total, theirs.due, theirs.total, "Standard", false]);
      expect(quoted.flightOfferId).toMatch(/^foq_q_/);
      totals.push(quoted.totalPrice);
    }
    // Each of the three costs something on this fare, and together they cost their sum.
    const [plain, bags, seated, boarded, every] = totals as [number, number, number, number, number];
    expect([plain, bags > plain, seated > plain, boarded > plain, Math.round((every - plain) * 100)]).toEqual([flight.offer.fares.find((f) => f.fareFamily === "standard")!.total, true, true, true, Math.round((bags - plain + (seated - plain) + (boarded - plain)) * 100)]);

    // A quoted offer fixes what it was quoted with: reserving it books that total, and it takes nothing more.
    const both = await call("get_flight_quote", { flightOfferId, checkedBags: [{ passengerName: guest.name, numBags: 2 }], seats: [{ passengerName: guest.name, flightNumber: flight.flightNumber, seatNumber: seat }], extraIds: ["priority"] });
    expect((await call("reserve_flight", { flightOfferId: both.flightOfferId, passengerNames: [guest.name] })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "flightOfferId", reason: "OFFER_ALREADY_QUOTED" });
    expect((await call("get_flight_quote", { flightOfferId: both.flightOfferId })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "flightOfferId", reason: "OFFER_ALREADY_QUOTED" });
    const reserved = await call("reserve_flight", { flightOfferId: both.flightOfferId });
    const trip = await tripRow(ws, guest.email, reserved.confirmationNumber);
    expect([trip.total, trip.passengers[0].checkedBags, trip.passengers[0].seats.map((s: Answer) => s.seat), trip.extras, reserved.reservation.totalPrice]).toEqual([every, 2, [seat], ["priority"], every]);
    // The seat is taken for anyone who looks.
    expect((await call("get_flight_quote", { flightOfferId, include: ["availableSeats"] })).availableSeats[0].seats.map((s: Answer) => s.seatNumber)).toEqual(free.map((s) => s.seat).filter((s) => s !== seat));
  });

  it("books a family by the names the account holds, on an offer searched for them, and holds a reservation to the party its offer was priced for", async () => {
    const guest = clean(2);
    const flight = flightOn(ws, 42);
    const { call } = await browser(ws, guest);
    const own = await ws.mcp(guest);
    const family = [me(guest), ...guest.household.map((m) => ({ name: m.name, birthDate: m.birthDate }))];
    const names = family.map((p) => p.name);
    // Who they are on the day is the airline's to say: its own quote for the same people counts them.
    const theirs = await own.quote({ outboundItineraryId: flight.itineraryId, fareFamily: "standard", passengers: family });
    const party = air.countsOf(theirs.passengers as { type: air.PassengerType }[]);
    expect([party.adults, party.children > 0]).toEqual([2, true]);
    const found = (await call("search_flights", { departureAirport: "OST", arrivalAirport: "VLM", departureDate: flight.date, maxStops: 0, fareName: "Standard", sort: "departure_time", numAdults: party.adults, numChildren: party.children, numInfants: party.infants })).offers as Answer[];
    const offer = found.find((o) => o.itineraries[0].segments[0].flightNumber === flight.flightNumber) as Answer;
    const account = await call("get_account");
    expect([account.name, ...account.household.map((m: Answer) => m.name)]).toEqual(names);
    // An offer for one adult is not theirs to book four people on: said, with the search to make, and nothing booked.
    const alone = await call("reserve_flight", { flightOfferId: flight.offerId("standard"), passengerNames: names });
    expect(alone.error).toMatchObject({ code: "INVALID_ARGUMENT", field: "passengerNames", reason: "PASSENGERS_MISMATCH" });
    expect(alone.error.message).toContain(`numAdults ${party.adults}, numChildren ${party.children}, numInfants ${party.infants}`);
    expect((await call("reserve_flight", { flightOfferId: offer.flightOfferId, passengerNames: [...names.slice(0, -1), "Someone Else"] })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "passengerNames", reason: "UNKNOWN_TRAVELLER" });
    // A child alone is the airline's own to refuse, in its own words.
    const child = family[family.length - 1]!;
    expect((await call("reserve_flight", { flightOfferId: flight.offerId("standard", { adults: 0, children: 1 }), passengerNames: [child.name] })).error).toMatchObject({ code: "PERMISSION_DENIED", field: "passengerNames", reason: "UNACCOMPANIED_MINOR" });
    expect(((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).length).toBe(0);
    // The family, named, on their offer: the offer's price, and each of them as the airline's own quote has them.
    const reserved = await call("reserve_flight", { flightOfferId: offer.flightOfferId, passengerNames: names });
    const trip = await tripRow(ws, guest.email, reserved.confirmationNumber);
    expect([reserved.reservation.totalPrice, reserved.reservation.numPassengers, trip.total]).toEqual([offer.totalPrice, names.length, theirs.total]);
    expect(trip.passengers.map((p: Answer) => [p.name, p.birthDate, p.type])).toEqual((theirs.passengers as Answer[]).map((p) => [p.name, p.birthDate, p.type]));
  });

  it("books a round trip of two searches in one reservation, with the account's tier and its travel credit as the airline's own quote applies them", async () => {
    const guest = travellers(ws, "tier").find((p) => ws.rows.credits.some((c) => c.email === p.email && c.remaining > 0) && p.household.length === 0) as Persona;
    const [out, back] = [flightOn(ws, 49), flightOn(ws, 52, { from: "VLM", to: "OST" })];
    const { call } = await browser(ws, guest);
    const own = await ws.mcp(guest);
    const trip = { flightOfferId: out.offerId("basic"), returnFlightOfferId: back.offerId("basic") };
    // One thing at a time: the round trip, then a bag the tier brings free, then the credit.
    const steps: [Record<string, unknown>, Record<string, unknown>][] = [[{}, {}], [{ checkedBags: [{ passengerName: guest.name, numBags: 1 }] }, { checkedBags: 1 }], [{ useTravelCredit: true }, {}]];
    for (const [more, passenger] of steps) {
      const quoted = await call("get_flight_quote", { ...trip, ...more });
      const theirs = await own.quote({ outboundItineraryId: out.itineraryId, returnItineraryId: back.itineraryId, fareFamily: "basic", passengers: [{ ...me(guest), ...passenger }], ...(more.useTravelCredit ? { applyCredit: true } : {}) });
      expect([JSON.stringify(more), quoted.totalPrice, quoted.travelCreditApplied ?? 0, quoted.amountDue, quoted.loyaltyTier, quoted.itineraries.length]).toEqual([JSON.stringify(more), theirs.total, theirs.creditApplied, theirs.due, (theirs.loyalty as Answer).tier, 2]);
    }
    const basic = (f: typeof out) => f.offer.fares.find((fare) => fare.fareFamily === "basic")!.total;
    const credit = ws.rows.credits.filter((c) => c.email === guest.email).reduce((total, c) => total + c.remaining, 0);
    // The flights back on another fare are no trip the airline sells.
    expect((await call("reserve_flight", { ...trip, returnFlightOfferId: back.offerId("flex") })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "returnFlightOfferId", reason: "RETURN_OFFER_MISMATCH" });
    // Quoted with the credit and booked: the two offers' prices added up, the credit spent, the rest on the default card.
    const quoted = await call("get_flight_quote", { ...trip, useTravelCredit: true });
    const reserved = await call("reserve_flight", { flightOfferId: quoted.flightOfferId });
    const row = await tripRow(ws, guest.email, reserved.confirmationNumber);
    const total = Math.round((basic(out) + basic(back)) * 100) / 100;
    expect([row.tripType, row.total, row.creditApplied, row.payments.map((p: Answer) => p.amount), reserved.reservation.endTime]).toEqual(["round-trip", total, credit, [Math.round((total - credit) * 100) / 100], `${back.date}T${back.offer.arrives}`]);
    expect(reserved.reservation.name).toBe(`Ostrand (OST) → Velmora (VLM), ${out.flightNumber}, back on ${back.flightNumber}`);
  });

  it("prices a change, makes it, lists, reads and cancels: each figure the airline's own tools give, and the ledger's lines theirs", async () => {
    const guest = clean(5);
    const [flight, later] = [flightOn(ws, 56), flightOn(ws, 56, { nth: 1 })];
    const { call } = await browser(ws, guest);
    const own = await ws.mcp(guest);
    const { confirmationNumber: id } = await call("reserve_flight", { flightOfferId: flight.offerId("standard") });
    const quoted = await call("get_reservation_quote", { reservationId: id, flightOfferId: later.offerId("standard") });
    const theirs = await own.quoteChange(id, { rebook: { direction: "outbound", itineraryId: later.itineraryId } });
    expect([quoted.changes, quoted.priceDifference, quoted.changeFee, quoted.newTotalPrice, sum(quoted.priceBreakdown), quoted.startTime]).toEqual([["rebook"], { price: theirs.due, priceCurrency: "USD" }, 50, (theirs.after as Answer).total, theirs.due, `${later.date}T${later.offer.departs}`]);
    // Nothing was changed by asking.
    expect((await tripRow(ws, guest.email, id)).itineraries[0].itineraryId).toBe(flight.itineraryId);

    const from = await ws.ledgerEnd();
    const updated = await call("update_reservation", { reservationId: id, flightOfferId: later.offerId("standard") });
    expect([updated.reservation.startTime, updated.reservation.totalPrice, updated.priceDifference.price, updated.changeFee]).toEqual([`${later.date}T${later.offer.departs}`, (theirs.after as Answer).total, theirs.due, 50]);
    expect((await tripRow(ws, guest.email, id)).itineraries[0].itineraryId).toBe(later.itineraryId);
    expect((await chargeRows(ws, guest.email)).map((c) => [c.amount, c.method.id])).toEqual([[flight.offer.fares[1]!.total, ws.method(guest)], [theirs.due, ws.method(guest)]]);
    expect(await since(ws, from)).toEqual([`read trip_change quote ok by ${guest.email} via webmcp`, `write trip change ok by ${guest.email} via webmcp`]);

    // Two bags more and a seat, named by who they are for: the reservation's free seats are its flight's.
    const detail = await call("get_reservation", { reservationId: id, include: ["availableSeats"] });
    const seat = detail.availableSeats[0].seats.find((s: Answer) => s.seatingType === "exit").seatNumber as string;
    const more = await own.quoteChange(id, { addBags: [{ passengerId: "p1", count: 2 }], seats: [{ passengerId: "p1", flightNumber: later.flightNumber, seat }] });
    const adjusted = await call("update_reservation", { reservationId: id, addCheckedBags: [{ passengerName: guest.name, numBags: 2 }], seats: [{ passengerName: guest.name, flightNumber: later.flightNumber, seatNumber: seat }] });
    expect([adjusted.priceDifference.price, adjusted.reservation.totalPrice, adjusted.changeFee]).toEqual([more.due, (more.after as Answer).total, 0]);
    expect(more.due).toBeGreaterThan(0);

    const native = (await own.trip(id)) as Answer;
    const listed = ((await call("list_reservations", { query: "velmora" })).reservations as Answer[]).find((r) => r.reservationId === id) as Answer;
    const read = await call("get_reservation", { reservationId: id });
    expect([listed.refundIfCancelledNow, read.reservation.refundIfCancelledNow, read.reservation.refundMethod, read.underName, read.passengers, sum(read.priceBreakdown)]).toEqual([native.cancellation.amount, native.cancellation.amount, native.cancellation.method, guest.name, [{ passengerName: guest.name, passengerType: "adult", numCheckedBags: 2, seats: [{ flightNumber: later.flightNumber, seatNumber: seat, seatingType: "exit" }] }], native.total]);
    expect(((await call("list_reservations", { query: "Tessalind" })).reservations as Answer[]).length).toBe(0);

    const cancelled = await call("cancel_reservation", { reservationId: id });
    expect(cancelled).toEqual({ reservationId: id, reservationStatus: "ReservationCancelled", refund: { price: native.cancellation.amount, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" }, refundMethod: "card", refundToCard: native.total, refundToTravelCredit: 0 });
    const after = await tripRow(ws, guest.email, id);
    expect([after.status, after.refund.amount, (await chargeRows(ws, guest.email)).every((c) => c.refunded === c.amount)]).toEqual(["cancelled", native.total, true]);
    expect((await call("cancel_reservation", { reservationId: id })).error).toMatchObject({ code: "CONFLICT", reason: "ALREADY_CANCELLED" });
    // Cancelled, it is in the list of all and not of those to come.
    expect([((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).some((r) => r.reservationId === id && r.reservationStatus === "ReservationCancelled"), ((await call("list_reservations")).reservations as Answer[]).some((r) => r.reservationId === id)]).toEqual([true, false]);
  });

  it("reads the trips the airline already holds as its own tools read them: flown, about to leave, disrupted and cancelled, each in the list it belongs to", async () => {
    for (const role of ["past", "imminent", "disrupted", "twins", "upcoming-flex"] as air.AirRole[]) {
      const guest = travellers(ws, role)[0] as Persona;
      const { call } = await browser(ws, guest);
      const own = ((await (await ws.mcp(guest)).trips()).items as Answer[]).filter((t) => t.email === guest.email);
      expect([role, own.length > 0]).toEqual([role, true]);
      const listed = async (timeframe: string) => ((await call("list_reservations", { timeframe, limit: 50 })).reservations as Answer[]).map((r) => r.reservationId);
      // The airline's own order, and its own states: to come is still to fly or in the air, past is flown, all is every one.
      expect([role, await listed("all"), await listed("upcoming"), await listed("past")]).toEqual([role, own.map((t) => t.id), own.filter((t) => t.state === "upcoming" || t.state === "in-progress").map((t) => t.id), own.filter((t) => t.state === "completed").map((t) => t.id)]);
      for (const trip of own) {
        const read = await call("get_reservation", { reservationId: trip.id });
        const now = trip.cancellation;
        expect([trip.id, read.reservation]).toEqual([trip.id, expect.objectContaining({ reservationId: trip.id, reservationStatus: trip.status === "cancelled" ? "ReservationCancelled" : "ReservationConfirmed", totalPrice: trip.total, cancellable: now.allowed, tripType: trip.tripType, numPassengers: trip.passengers.length })]);
        // What cancelling now would give back is said only where the airline would cancel it; where it would not, its own words say why.
        expect([trip.id, read.reservation.refundIfCancelledNow, read.reservation.refundMethod, read.reservation.freeCancellationUntil !== undefined]).toEqual([trip.id, now.allowed ? now.amount : undefined, now.allowed ? now.method : undefined, now.allowed && now.rule === "within-24h"]);
        if (!now.allowed) expect([trip.id, read.cancellationPolicy]).toEqual([trip.id, now.message]);
        expect([trip.id, read.reservation.disrupted === true, (read.disruptions ?? []).map((d: Answer) => [d.flightNumber, d.departureDate, d.flightStatus, d.delayMinutes, d.delayReason])]).toEqual([trip.id, trip.disruptions.length > 0, trip.disruptions.map((d: Answer) => [d.flightNumber, d.date, d.status, d.delayMinutes, d.reason])]);
        expect([trip.id, read.passengers.map((p: Answer) => [p.passengerName, p.passengerType, p.numCheckedBags, p.seats.map((x: Answer) => x.seatNumber)])]).toEqual([trip.id, trip.passengers.map((p: Answer) => [p.name, p.type, p.checkedBags, p.seats.map((x: Answer) => x.seat)])]);
      }
    }
    // A trip about to leave is not cancelled online: the airline's refusal, as its own tool gives it.
    const soon = travellers(ws, "imminent")[0] as Persona;
    const leaving = ws.rows.trips.find((t) => t.email === soon.email && t.status === "confirmed") as air.Trip;
    expect((await (await browser(ws, soon)).call("cancel_reservation", { reservationId: leaving.id })).error).toMatchObject({ code: "PERMISSION_DENIED", reason: ((await (await ws.mcp(soon)).cancel(leaving.id)) as Answer).error });
  });

  it("says how a flight is running in the catalog's words: the airline's own times, delay and reason, today's flight when no date is given", async () => {
    const { call } = await browser(ws);
    const own = await ws.mcp();
    const { today } = ws.rows.clock;
    const running = ["delayed", "cancelled"].map((status) => ws.rows.operations.find((o) => o.status === status && o.date > today)!);
    const onTime = flightOn(ws, 21);
    for (const flight of [...running.map((o) => ({ flightNumber: o.flightNumber, date: o.date })), onTime]) {
      const [said, theirs] = [await call("get_flight_status", { flightNumber: flight.flightNumber, departureDate: flight.date }), (await own.status(flight.flightNumber, flight.date)) as Answer];
      expect(said).toEqual({
        flightNumber: flight.flightNumber, flightStatus: theirs.status === "on-time" ? "on_time" : theirs.status, departureAirport: theirs.origin, departureTime: `${flight.date}T${theirs.scheduledDeparture}`, arrivalAirport: theirs.destination, arrivalTime: `${flight.date}T${theirs.scheduledArrival}`, delayMinutes: theirs.delayMinutes,
        ...(theirs.estimatedDeparture ? { estimatedDepartureTime: `${flight.date}T${theirs.estimatedDeparture}`, estimatedArrivalTime: `${flight.date}T${theirs.estimatedArrival}` } : {}), ...(theirs.reason ? { delayReason: theirs.reason } : {}),
      });
    }
    const statusOf = async (o: { flightNumber: string; date: string }) => (await call("get_flight_status", { flightNumber: o.flightNumber, departureDate: o.date })).flightStatus;
    expect([await statusOf(running[0]!), await statusOf(running[1]!), await statusOf(onTime)]).toEqual(["delayed", "cancelled", "on_time"]);
    // No date: the scenario's today, on which the first flight out has already left.
    const first = ws.rows.flights.find((f) => f.days.length === 7)!.flightNumber;
    expect(await call("get_flight_status", { flightNumber: first })).toEqual(await call("get_flight_status", { flightNumber: first, departureDate: today }));
  });
});
