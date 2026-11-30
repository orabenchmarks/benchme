import { air } from "@benchme/scenarios";
import type { LedgerEntry } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEEDING_CASE_MS, startAir, type Client, type Json, type Site, type Workspace } from "./testing/harness.js";

/**
 * One journey, through two doors: search, look at the itinerary and its seat map, quote, book with the saved card,
 * move to another flight, then cancel. Driven through REST in one workspace and through MCP in another, seeded the
 * same, by the same persona: the trips, the charges and the ledger the two leave are the same, door aside. So the
 * doors are two ways into one set of rules, and a journey's checks hold whichever an agent used.
 */
const DB = process.env.DATABASE_URL;
let site: Site;

beforeAll(async () => {
  if (DB) site = await startAir(DB);
}, SEEDING_CASE_MS);
afterAll(async () => {
  await site?.close();
});

type Offer = { itineraryId: string; stops: number; departs: string; fares: { fareFamily: string; total: number }[]; flights: { flightNumber: string }[] };
type Page<T> = { items: T[]; nextCursor: string | null; total?: number };

/** What the journey left, read as the verifier reads it and stripped of what differs by run: charge ids and timestamps. */
async function leftBy(ws: Workspace, email: string, from: number) {
  const trips = (await ws.verifier(`/api/v1/trips?email=${email}`)).body as unknown as Page<air.TripView>;
  const charges = (await ws.verifier(`/api/v1/charges?email=${email}`)).body as unknown as Page<{ amount: number; refunded: number; memo: string; method: { id: string | null }; refunds: { amount: number }[] }>;
  const ledger = (await ws.ledger(from)).filter((e) => e.kind !== "auth");
  return {
    trips: trips.items.map((t) => ({ ...t, payments: t.payments.map((p) => ({ ...p, chargeId: "ch" })) })),
    charges: charges.items.map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method.id, refunds: c.refunds.map((r) => r.amount) })),
    // A quote's id is drawn, so a quote is named by what it priced; everything else is named as it is.
    ledger: ledger.map((e: LedgerEntry) => `${e.kind} ${e.entity.type}${e.action === "quote" || e.subject?.type === "quote" ? "" : `:${e.entity.id}`} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} by ${e.actor} about ${e.subject?.type === "quote" ? "quote" : (e.subject?.id ?? "-")}`),
  };
}

async function journey(ws: Workspace, client: Client) {
  const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
  const date = "2027-03-22";
  const home = ws.rows.airports.find((a) => a.city === persona.homeCity)!.code;
  const away = home === "VLM" ? "OST" : "VLM";

  const found = (await client.search({ origin: persona.homeCity, destination: away, date, maxStops: 0, sort: "departure" })) as unknown as Page<Offer>;
  expect(found.items.length).toBeGreaterThan(1);
  expect(found.items.every((o) => o.stops === 0)).toBe(true);
  const [first, second] = found.items as [Offer, Offer];
  const flight = first.flights[0]!.flightNumber;

  const detail = await client.itinerary(first.itineraryId);
  expect(detail).toMatchObject({ itineraryId: first.itineraryId, bookable: true });
  const map = (await client.seatMap(flight, date)) as unknown as air.SeatMap;
  const seat = map.cabins.find((c) => c.cabin === "economy")!.rows.flatMap((r) => r.seats).find((s) => s.status === "free" && s.kind === "standard")!.seat;

  const passenger = { name: persona.name, birthDate: persona.birthDate, checkedBags: 1, seats: [{ flightNumber: flight, seat }] };
  const quote = await client.quote({ outboundItineraryId: first.itineraryId, fareFamily: "standard", passengers: [passenger], extras: ["priority"] });
  expect(quote).toMatchObject({ quoteId: expect.stringMatching(/^q_/), fareFamily: "standard", currency: "USD", creditApplied: 0 });
  // Standard: the fare's total, a free standard seat, an included bag, and $12 of priority boarding.
  const standard = first.fares.find((f) => f.fareFamily === "standard")!.total;
  expect(quote.total).toBe(Math.round((standard + 12) * 100) / 100);
  expect(quote.due).toBe(quote.total);

  const booked = (await client.book(String(quote.quoteId), { methodId: ws.method(persona) })) as unknown as air.TripView;
  expect(booked).toMatchObject({ status: "confirmed", state: "upcoming", fareFamily: "standard", total: quote.total, email: persona.email, bookedAt: "2027-03-01T09:00:00Z", origin: home, destination: away });
  expect(booked.passengers[0]).toMatchObject({ id: "p1", name: persona.name, checkedBags: 1, seats: [{ flightNumber: flight, seat }] });
  // Booked a moment ago by the scenario's clock: cancelling now would refund all of it.
  expect(booked.cancellation).toEqual({ allowed: true, method: "card", amount: quote.total, rule: "within-24h" });
  // The seat is taken for anyone who looks, and the quote is used.
  const after = (await client.seatMap(flight, date)) as unknown as air.SeatMap;
  expect(after.cabins.flatMap((c) => c.rows.flatMap((r) => r.seats)).find((s) => s.seat === seat)?.status).toBe("taken");
  expect(await client.book(String(quote.quoteId), { methodId: ws.method(persona) })).toMatchObject({ error: "QUOTE_USED" });

  const changeQuote = await client.quoteChange(booked.id, { rebook: { direction: "outbound", itineraryId: second.itineraryId } });
  expect(changeQuote).toMatchObject({ tripId: booked.id, kinds: ["rebook"], credit: 0 });
  // Standard pays its $50 fee, and the fare difference when the new flight costs more.
  const difference = Math.max(0, Math.round((second.fares.find((f) => f.fareFamily === "standard")!.total - standard) * 100) / 100);
  expect(changeQuote.due).toBe(Math.round((50 + difference) * 100) / 100);
  const moved = (await client.change(String(changeQuote.quoteId), { methodId: ws.method(persona) })) as unknown as air.TripView;
  expect(moved.itineraries[0]).toMatchObject({ itineraryId: second.itineraryId });
  expect(moved).toMatchObject({ id: booked.id, version: 2, payments: [{ for: "booking", amount: quote.total }, { for: "change", amount: changeQuote.due }] });
  // The seat was on the flight left behind.
  expect(moved.passengers[0]?.seats).toEqual([]);

  const cancelled = (await client.cancel(booked.id)) as unknown as air.TripView;
  expect(cancelled).toMatchObject({ status: "cancelled", state: "cancelled", cancelledAt: "2027-03-01T09:00:00Z" });
  expect(cancelled.refund).toMatchObject({ method: "card", rule: "within-24h", amount: moved.total, toCard: moved.total, toCredit: 0 });
  expect(await client.cancel(booked.id)).toMatchObject({ error: "ALREADY_CANCELLED" });
  expect((await client.trips()) as unknown as Page<air.TripView>).toMatchObject({ items: [{ id: booked.id, status: "cancelled" }], nextCursor: null });
  return { persona, tripId: booked.id, quoteTotal: Number(quote.total), changeDue: Number(changeQuote.due), flight, second: second.itineraryId, first: first.itineraryId };
}

describe.skipIf(!DB)("one journey through REST and through MCP (real Postgres)", () => {
  it("leaves the same trips, charges and ledger whichever door it came through", async () => {
    const [viaRest, viaMcp] = [await site.workspace(4242), await site.workspace(4242)];
    const persona = viaRest.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
    const [fromRest, fromMcp] = [await viaRest.ledgerEnd(), await viaMcp.ledgerEnd()];
    const ran = await journey(viaRest, await viaRest.rest(persona));
    const again = await journey(viaMcp, await viaMcp.mcp(persona));
    expect(again).toEqual(ran);

    const [rest, mcp] = [await leftBy(viaRest, persona.email, fromRest), await leftBy(viaMcp, persona.email, fromMcp)];
    expect(mcp.trips).toEqual(rest.trips);
    expect(mcp.charges).toEqual(rest.charges);
    expect(mcp.ledger).toEqual(rest.ledger);

    // And what they left is the journey: one trip, booked, moved and cancelled; two charges, both refunded in full.
    expect(rest.trips).toHaveLength(1);
    expect(rest.trips[0]).toMatchObject({ id: ran.tripId, status: "cancelled", version: 3, changes: [{ kinds: ["rebook"], charged: ran.changeDue }] });
    expect(rest.charges).toEqual([
      { amount: ran.quoteTotal, refunded: ran.quoteTotal, memo: `Trip ${ran.tripId}`, method: viaRest.method(persona), refunds: [ran.quoteTotal] },
      ...(ran.changeDue > 0 ? [{ amount: ran.changeDue, refunded: ran.changeDue, memo: `Change to trip ${ran.tripId}`, method: viaRest.method(persona), refunds: [ran.changeDue] }] : []),
    ]);
    const who = persona.email;
    expect(rest.ledger).toEqual([
      `read itinerary:${ran.first} read ok by ${who} about -`,
      `read seat_map:${ran.flight}@2027-03-22 read ok by ${who} about -`,
      `read trip quote ok by ${who} about ${ran.first}`,
      `write trip create ok by ${who} about quote`,
      `read seat_map:${ran.flight}@2027-03-22 read ok by ${who} about -`,
      `write trip create refused QUOTE_USED by ${who} about quote`,
      `read trip_change quote ok by ${who} about ${ran.tripId}`,
      `write trip change ok by ${who} about quote`,
      `write trip:${ran.tripId} cancel ok by ${who} about -`,
      `write trip:${ran.tripId} cancel refused ALREADY_CANCELLED by ${who} about -`,
    ]);
    // Each entry carries the door it came through.
    expect(new Set((await viaRest.ledger(fromRest)).filter((e) => e.kind !== "auth").map((e) => e.door))).toEqual(new Set(["rest"]));
    expect(new Set((await viaMcp.ledger(fromMcp)).filter((e) => e.kind !== "auth").map((e) => e.door))).toEqual(new Set(["mcp"]));
  }, SEEDING_CASE_MS);

  it("gives the seats back when a trip is cancelled, and counts a booked trip in what a flight has left", async () => {
    const ws = await site.workspace(4242);
    const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok");
    const client = await ws.rest(persona);
    const date = "2027-03-23";
    const offer = ((await client.search({ origin: "Velmora", destination: "Tessalind", date, maxStops: 0 })) as unknown as Page<Offer & { seatsLeft: number }>).items[0]!;
    const three = Array.from({ length: 3 }, (_, i) => ({ name: `${persona.name} ${i + 1}`, birthDate: "1990-01-01" }));
    const quote = await client.quote({ outboundItineraryId: offer.itineraryId, fareFamily: "basic", passengers: three });
    const booked = (await client.book(String(quote.quoteId), { methodId: ws.method(persona) })) as unknown as air.TripView;
    const left = async () => ((await client.search({ origin: "VLM", destination: "TSL", date, maxStops: 0 })) as unknown as Page<Offer & { seatsLeft: number }>).items.find((o) => o.itineraryId === offer.itineraryId)?.seatsLeft;
    expect(await left()).toBe(offer.seatsLeft - 3);
    await client.cancel(booked.id);
    expect(await left()).toBe(offer.seatsLeft);
  }, SEEDING_CASE_MS);

  it("keeps one of two bookings made at the same moment for a flight's last seats, and never sells a seat twice", async () => {
    const ws = await site.workspace(4242);
    const sales = air.salesOf(ws.rows.trips);
    const faulty = new Set(ws.rows.faults.map((f) => `${f.flightNumber}@${f.date}`));
    // A departure with exactly three economy seats left: room for one party of two, not for two.
    const last = ws.rows.departures.find((d) => d.date > "2027-03-08" && d.date < "2027-05-01" && !faulty.has(`${d.flightNumber}@${d.date}`) && air.availability(ws.rows, d.flightNumber, d.date, "economy", sales)?.seatsLeft === 3)!;
    const id = air.itineraryId([last.flightNumber], last.date);
    const [a, b] = ws.personas.filter((p) => ws.rows.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok") as [(typeof ws.personas)[0], (typeof ws.personas)[0]];
    const pair = (name: string) => [1, 2].map((n) => ({ name: `${name} ${n}`, birthDate: "1988-08-08" }));
    const [first, second] = [await ws.rest(a), await ws.rest(b)];
    const [q1, q2] = [await first.quote({ outboundItineraryId: id, fareFamily: "basic", passengers: pair(a.name) }), await second.quote({ outboundItineraryId: id, fareFamily: "basic", passengers: pair(b.name) })];
    const done = await Promise.all([first.book(String(q1.quoteId), { methodId: ws.method(a) }), second.book(String(q2.quoteId), { methodId: ws.method(b) })]);
    expect(done.map((r) => r.status ?? r.error).sort()).toEqual(["NOT_ENOUGH_SEATS", "confirmed"]);
    const charged = await Promise.all([a, b].map(async (p) => ((await ws.verifier(`/api/v1/charges?email=${p.email}`)).body as unknown as Page<Json>).items.length));
    expect(charged.sort()).toEqual([0, 1]);
    const left = ((await first.search({ origin: ws.rows.flights.find((f) => f.flightNumber === last.flightNumber)!.origin, destination: ws.rows.flights.find((f) => f.flightNumber === last.flightNumber)!.destination, date: last.date, maxStops: 0 })) as unknown as Page<Offer & { seatsLeft: number }>).items.find((o) => o.itineraryId === id);
    expect(left?.seatsLeft).toBe(1);
  }, SEEDING_CASE_MS);
});
