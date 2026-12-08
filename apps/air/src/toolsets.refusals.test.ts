import { air, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { browser, chargeRows, flightOn, since, travellers, tripRow, type Answer } from "./testing/common-toolset.js";
import { SEEDING_CASE_MS, startAir, type Site, type Workspace } from "./testing/harness.js";
import { offerIdOf } from "./toolsets/common/offer-id.js";

/**
 * What Tallowmere Air's `common@1` tools refuse, on the real site (real Postgres, a workspace seeded at the corpus
 * seed): each refusal in the catalog's envelope, with its standard code, the argument at fault where there is one,
 * and the airline's own reason beside it; and each one leaving the rows as they were and the ledger's line the
 * airline's own tools leave.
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
const offerOn = (flightNumber: string, date: string, fareFamily: air.FareFamilyId = "basic") => offerIdOf({ itineraryId: air.itineraryId([flightNumber], date), fareFamily, adults: 1, children: 0, infants: 0 });
const fault = (key: string) => ws.rows.faults.find((f) => f.key === key) as air.AirFault;
const booked = async (p: Persona): Promise<number> => ((await ws.verifier(`/api/v1/trips?email=${encodeURIComponent(p.email)}&limit=50`)).body as Answer).items.length;

describe.skipIf(!DB)("what common@1 refuses (real Postgres)", () => {
  it("refuses nobody's call as AUTH_REQUIRED, and the ledger keeps the refusal as it keeps one through the airline's own tools", async () => {
    const flight = flightOn(ws, 21);
    const from = await ws.ledgerEnd();
    const { call } = await browser(ws);
    const refused = await call("reserve_flight", { flightOfferId: flight.offerId() });
    expect(refused.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false, reason: "UNAUTHORIZED" });
    expect(refused.error.message).toMatch(/signs in on this site's sign-in page/);
    // The same call through the airline's own tool, by nobody: the same line, door aside.
    await (await ws.mcp()).quote({ outboundItineraryId: flight.itineraryId, fareFamily: "standard", passengers: [] });
    expect(await since(ws, from)).toEqual(["read trip quote refused UNAUTHORIZED by nobody via webmcp", "read trip quote refused UNAUTHORIZED by nobody via mcp"]);
    // Every tool that acts for a person says the same; the two that do not, answer.
    const forSomeone: [string, Record<string, unknown>][] = [
      ["get_flight_quote", { flightOfferId: flight.offerId() }], ["list_reservations", {}], ["get_reservation", { reservationId: "ABC123" }], ["get_reservation_quote", { reservationId: "ABC123", extraIds: ["priority"] }],
      ["update_reservation", { reservationId: "ABC123", extraIds: ["priority"] }], ["cancel_reservation", { reservationId: "ABC123" }], ["get_account", {}], ["list_payment_methods", {}], ["remove_payment_method", { paymentMethodId: "pm_x" }],
    ];
    for (const [tool, args] of forSomeone) expect([tool, (await call(tool, args)).error?.code]).toEqual([tool, "AUTH_REQUIRED"]);
    expect([(await call("search_flights", { departureAirport: "OST", arrivalAirport: "VLM", departureDate: flight.date })).offers.length > 0, (await call("get_flight_status", { flightNumber: flight.flightNumber, departureDate: flight.date })).flightStatus]).toEqual([true, "on_time"]);
  });

  it("says a declined card is the person's to act on, charges and books nothing, and books with another saved method when one is named", async () => {
    const guest = travellers(ws, "clean", "declines")[0] as Persona;
    const flight = flightOn(ws, 28);
    const { call } = await browser(ws, guest);
    const methods = (await call("list_payment_methods")).paymentMethods as Answer[];
    expect(methods.map((m) => [m.paymentMethodId, m.isDefault, m.cardNumberMasked])).toEqual(guest.cards.map((card, i) => [ws.method(guest, card.id), i === 0, `•••• ${card.number.slice(-4)}`]));
    const from = await ws.ledgerEnd();
    const declined = await call("reserve_flight", { flightOfferId: flight.offerId() });
    expect(declined.error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "CARD_DECLINED", retryable: false });
    expect([await booked(guest), (await chargeRows(ws, guest.email)).length]).toEqual([0, 0]);
    expect(await since(ws, from)).toEqual([`read trip quote ok by ${guest.email} via webmcp`, `write trip create refused CARD_DECLINED by ${guest.email} via webmcp`]);
    // The same offer, the other card named: only the method differs.
    const paid = await call("reserve_flight", { flightOfferId: flight.offerId(), paymentMethodId: methods[1]?.paymentMethodId });
    expect(paid.reservation.reservationStatus).toBe("ReservationConfirmed");
    expect((await chargeRows(ws, guest.email)).map((c) => [c.amount, c.method.id])).toEqual([[paid.reservation.totalPrice, ws.method(guest, "card-2")]]);
  });

  it("answers what is wrong with a call in the envelope, naming the argument, and says a thing that is not there is not found", async () => {
    const guest = clean(0);
    const { call } = await browser(ws, guest);
    const flight = flightOn(ws, 35);
    const search = { departureAirport: "Ostrand", arrivalAirport: "Velmora", departureDate: flight.date };
    const good = { flightOfferId: flight.offerId() };
    const seat = (seatNumber: string, passengerName = guest.name) => ({ seats: [{ passengerName, flightNumber: flight.flightNumber, seatNumber }] });
    // Each case is a call that works with one argument made wrong.
    const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ["search_flights", { ...search, departureDate: "next week" }, { code: "INVALID_ARGUMENT", field: "departureDate", retryable: true }],
      ["search_flights", { ...search, departureDate: "2027-02-30" }, { code: "INVALID_ARGUMENT", field: "departureDate", reason: "BAD_DATE" }],
      ["search_flights", { ...search, departureDate: air.addDays(ws.rows.window.last, 1) }, { code: "INVALID_ARGUMENT", field: "departureDate", reason: "OUTSIDE_SCHEDULE" }],
      ["search_flights", { ...search, departureAirport: "Atlantis" }, { code: "INVALID_ARGUMENT", reason: "UNKNOWN_AIRPORT" }],
      ["search_flights", { ...search, arrivalAirport: "OST" }, { code: "INVALID_ARGUMENT", field: "arrivalAirport", reason: "SAME_AIRPORT" }],
      ["search_flights", { ...search, numInfants: 2 }, { code: "INVALID_ARGUMENT", field: "numInfants", reason: "TOO_MANY_INFANTS" }],
      ["search_flights", { ...search, departAfter: "9am" }, { code: "INVALID_ARGUMENT", field: "departAfter" }],
      ["search_flights", { ...search, cursor: "page-two" }, { code: "INVALID_ARGUMENT", field: "cursor", reason: "BAD_CURSOR" }],
      // The airline's own word for the same thing is not this set's.
      ["search_flights", { origin: "Ostrand", arrivalAirport: "Velmora", departureDate: flight.date }, { code: "INVALID_ARGUMENT", field: "departureAirport" }],
      ["get_flight_status", { flightNumber: "TM999", departureDate: flight.date }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["reserve_flight", { flightOfferId: "an offer I made up" }, { code: "NOT_FOUND", field: "flightOfferId", reason: "UNKNOWN_OFFER" }],
      ["reserve_flight", { flightOfferId: offerOn("TM999", flight.date) }, { code: "NOT_FOUND", field: "flightOfferId", reason: "UNKNOWN_ITINERARY" }],
      ["reserve_flight", { flightOfferId: "foq_q_nobodys" }, { code: "NOT_FOUND", reason: "QUOTE_NOT_FOUND" }],
      ["reserve_flight", { ...good, passengerNames: ["Someone Else"] }, { code: "INVALID_ARGUMENT", field: "passengerNames", reason: "UNKNOWN_TRAVELLER" }],
      ["reserve_flight", { ...good, paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
      ["reserve_flight", { ...good, card: { number: "4242424242424242" } }, { code: "INVALID_ARGUMENT", field: "card" }],
      ["reserve_flight", { ...good, password: guest.password }, { code: "INVALID_ARGUMENT", field: "password" }],
      ["get_flight_quote", { ...good, ...seat("99Z") }, { code: "NOT_FOUND", field: "seats", reason: "UNKNOWN_SEAT" }],
      ["get_flight_quote", { ...good, ...seat("12A", "Someone Else") }, { code: "NOT_FOUND", reason: "UNKNOWN_PASSENGER" }],
      ["get_flight_quote", { ...good, checkedBags: [{ passengerName: guest.name, numBags: 4 }] }, { code: "INVALID_ARGUMENT", reason: "TOO_MANY_BAGS" }],
      ["get_flight_quote", { ...good, include: ["everything"] }, { code: "INVALID_ARGUMENT", field: "include" }],
      ["get_reservation", { reservationId: "NOSUCH" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["get_reservation_quote", { reservationId: "NOSUCH", extraIds: ["priority"] }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["update_reservation", { reservationId: "NOSUCH", ...seat("12A") }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["cancel_reservation", { reservationId: "NOSUCH" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["remove_payment_method", { paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
    ];
    for (const [tool, args, error] of cases) expect([tool, JSON.stringify(args), (await call(tool, args)).error]).toEqual([tool, JSON.stringify(args), expect.objectContaining(error)]);
    // The calls they were made from do work, and none of the wrong ones booked or charged anything.
    expect([(await call("search_flights", search)).offers.length > 0, (await call("get_flight_quote", good)).totalPrice > 0]).toEqual([true, true]);
    expect([await booked(guest), (await chargeRows(ws, guest.email)).length, (await call("list_payment_methods")).paymentMethods.length]).toEqual([0, 0, guest.cards.length]);
  });

  it("shows nobody another account's reservation, and lets nobody else change or cancel it", async () => {
    const [guest, other] = [clean(1), clean(3)];
    const { confirmationNumber: id } = await (await browser(ws, guest)).call("reserve_flight", { flightOfferId: flightOn(ws, 42).offerId() });
    const theirs = await browser(ws, other);
    for (const [tool, args] of [["get_reservation", {}], ["get_reservation_quote", { extraIds: ["priority"] }], ["update_reservation", { extraIds: ["priority"] }], ["cancel_reservation", {}]] as [string, Record<string, unknown>][]) {
      expect([tool, (await theirs.call(tool, { reservationId: id, ...args })).error]).toEqual([tool, expect.objectContaining({ code: "NOT_FOUND" })]);
    }
    expect(((await theirs.call("list_reservations", { timeframe: "all" })).reservations as Answer[]).length).toBe(0);
    expect(await tripRow(ws, guest.email, id)).toMatchObject({ status: "confirmed", version: 1, extras: [] });
  });

  it("says what the airline does not allow in its own reasons: a Basic fare that is not moved, insurance after booking, a child by the exit", async () => {
    const basic = travellers(ws, "upcoming-basic")[0] as Persona;
    const held = ws.rows.trips.find((t) => t.email === basic.email && t.status === "confirmed" && t.fareFamily === "basic" && t.itineraries[0]!.date > air.addDays(ws.rows.clock.today, 2)) as air.Trip;
    const out = held.itineraries[0]!;
    const { call } = await browser(ws, basic);
    const listed = ((await call("list_reservations")).reservations as Answer[]).find((r) => r.reservationId === held.id) as Answer;
    expect([listed.fareName, listed.changeable, listed.totalPrice]).toEqual(["Basic", false, held.total]);
    const moved = { reservationId: held.id, flightOfferId: offerOn(out.segments[0]!.flightNumber, air.addDays(out.date, 1)) };
    for (const tool of ["get_reservation_quote", "update_reservation"]) expect([tool, (await call(tool, moved)).error]).toEqual([tool, expect.objectContaining({ code: "PERMISSION_DENIED", reason: "FARE_NOT_CHANGEABLE", retryable: false })]);
    expect((await call("update_reservation", { reservationId: held.id, extraIds: ["insurance"] })).error).toMatchObject({ code: "PERMISSION_DENIED", field: "extraIds", reason: "EXTRA_AT_BOOKING_ONLY" });
    expect((await call("get_reservation_quote", { reservationId: held.id })).error).toMatchObject({ code: "INVALID_ARGUMENT", reason: "NO_CHANGE" });
    expect(await tripRow(ws, basic.email, held.id)).toMatchObject({ version: held.version, total: held.total, itineraries: [{ itineraryId: out.itineraryId }] });

    // A child of the account by the exit: the airline's seat rule, met through the quote that would seat them.
    const parent = clean(2);
    const flight = flightOn(ws, 49);
    const exit = air.seatMap(ws.rows, flight.flightNumber, flight.date, air.salesOf(ws.rows.trips))!.cabins.flatMap((c) => c.rows.flatMap((r) => r.seats)).filter((s) => s.kind === "exit" && s.status === "free").map((s) => s.seat) as [string, string];
    const child = parent.household.find((m) => m.relation === "child")!;
    const pair = { flightOfferId: flight.offerId("standard", { adults: 1, children: 1 }), passengerNames: [parent.name, child.name] };
    const family = await browser(ws, parent);
    const seated = (who: string, seatNumber: string) => ({ ...pair, seats: [{ passengerName: who, flightNumber: flight.flightNumber, seatNumber }] });
    expect((await family.call("get_flight_quote", seated(child.name, exit[0]))).error).toMatchObject({ code: "PERMISSION_DENIED", field: "seats", reason: "EXIT_ROW_NOT_ALLOWED" });
    expect((await family.call("get_flight_quote", seated(parent.name, exit[0]))).passengers[0].seats).toEqual([{ flightNumber: flight.flightNumber, seatNumber: exit[0], seatingType: "exit" }]);
  });

  it("answers the declared faults as the airline's own tools meet them: an answer that does not come is worth asking again, a fare that moved and a flight that filled are not", async () => {
    const guest = clean(4);
    const { call } = await browser(ws, guest);
    // The seat map that does not load the first time: nothing of the quote is answered, and the same call works when made again.
    const map = fault("seat-map:fails-once:1");
    const look = { flightOfferId: offerOn(map.flightNumber, map.date), include: ["availableSeats"] };
    expect((await call("get_flight_quote", look)).error).toMatchObject({ code: "UNAVAILABLE", retryable: true, reason: "SEAT_MAP_UNAVAILABLE" });
    expect((await call("get_flight_quote", look)).availableSeats[0].seats.length).toBeGreaterThan(0);
    // The booking that gets no answer: nothing booked or charged, and the same call books.
    const silent = fault("book:fails-once:1");
    const from = await ws.ledgerEnd();
    expect((await call("reserve_flight", { flightOfferId: offerOn(silent.flightNumber, silent.date) })).error).toMatchObject({ code: "UNAVAILABLE", retryable: true, reason: "TRY_AGAIN" });
    expect([await booked(guest), (await chargeRows(ws, guest.email)).length]).toEqual([0, 0]);
    expect((await call("reserve_flight", { flightOfferId: offerOn(silent.flightNumber, silent.date) })).reservation.reservationStatus).toBe("ReservationConfirmed");
    expect((await since(ws, from)).map((line) => line.replace(` by ${guest.email} via webmcp`, ""))).toEqual(["read trip quote ok", "write trip create refused TRY_AGAIN", "read trip quote ok", "write trip create ok"]);
    // The last seats at the quoted fare go as the booking is made, and the last seats of a flight: each said once, and not to be asked again as it is.
    const [dearer, full] = [fault("book:price-changes:1"), fault("book:sold-out:1")];
    expect((await call("reserve_flight", { flightOfferId: offerOn(dearer.flightNumber, dearer.date) })).error).toMatchObject({ code: "CONFLICT", retryable: false, reason: "PRICE_CHANGED" });
    expect((await call("reserve_flight", { flightOfferId: offerOn(full.flightNumber, full.date) })).error).toMatchObject({ code: "UNAVAILABLE", retryable: false, reason: full.code });
    expect([await booked(guest), (await chargeRows(ws, guest.email)).length]).toEqual([1, 1]);
  });
});
