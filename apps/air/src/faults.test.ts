import { air, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEEDING_CASE_MS, startAir, type Client, type Json, type Site, type Workspace } from "./testing/harness.js";

/**
 * Each declared fault, met by the commit it sits on: what it refuses, that the refused commit kept nothing (no trip,
 * no charge, the quote still good), that it happens once in a workspace, and how a traveller gets past it. And the
 * commit that fails for the traveller's own reason: a card that is declined.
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

type Trips = { items: air.TripView[] };
const faultOf = (key: string) => ws.rows.faults.find((f) => f.key === key)!;
const situationOf = (key: string) => air.faultSituations(ws.rows).find((s) => s.fault.key === key)!;
const traveller = (p: Persona) => ({ name: p.name, birthDate: p.birthDate });
/** Clean personas whose first card works, each used by one case: a fault is met by someone who has done nothing else here. */
const cleanOnes = () => ws.personas.filter((p) => ws.rows.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok");
const chargesOf = async (p: Persona) => ((await ws.verifier(`/api/v1/charges?email=${p.email}`)).body as unknown as { items: { amount: number; memo: string }[] }).items;
const tripsOf = async (p: Persona) => ((await ws.verifier(`/api/v1/trips?email=${p.email}`)).body as unknown as Trips).items;
const refusedCodes = async (from: number) => (await ws.ledger(from)).filter((e) => e.outcome === "refused").map((e) => `${e.entity.type} ${e.action} ${e.code}`);

describe.skipIf(!DB)("the declared faults (real Postgres)", () => {
  it("are all here: two or more of each kind", () => {
    expect(ws.rows.faults.map((f) => f.key)).toEqual(["book:price-changes:1", "book:price-changes:2", "change:price-changes:1", "book:sold-out:1", "book:sold-out:2", "change:sold-out:1", "seat-map:fails-once:1", "book:fails-once:1"]);
  });

  it.each(["book:price-changes:1", "book:price-changes:2"])("%s: the last seats at the quoted fare go as the booking is committed, and a new quote is the next fare", async (key) => {
    const { fault, itineraryId, fareBefore, fareAfter } = situationOf(key);
    const persona = cleanOnes()[key.endsWith("1") ? 0 : 1]!;
    const client = await ws.mcp(persona);
    const from = await ws.ledgerEnd();
    const request = { outboundItineraryId: itineraryId, fareFamily: "basic", passengers: [traveller(persona)] };
    const quote = await client.quote(request);
    expect((quote.priceLines as air.PriceLine[]).find((l) => l.code === "fare")?.amount).toBe(fareBefore);

    const refused = await client.book(String(quote.quoteId), { methodId: ws.method(persona) });
    expect(refused).toMatchObject({ error: "PRICE_CHANGED", retryable: false });
    expect(String(refused.message)).toContain(`$${fareAfter} per adult, not the $${fareBefore} quoted`);
    // Nothing was kept of the refused booking, and the same quote stays refused: the fare has moved for good.
    expect([await tripsOf(persona), await chargesOf(persona)]).toEqual([[], []]);
    expect(await client.book(String(quote.quoteId), { methodId: ws.method(persona) })).toMatchObject({ error: "PRICE_CHANGED" });

    const again = await client.quote(request);
    expect((again.priceLines as air.PriceLine[]).find((l) => l.code === "fare")?.amount).toBe(fareAfter);
    expect(Number(again.total)).toBeGreaterThan(Number(quote.total));
    const booked = await client.book(String(again.quoteId), { methodId: ws.method(persona) });
    expect(booked).toMatchObject({ status: "confirmed", total: again.total });
    expect(await chargesOf(persona)).toMatchObject([{ amount: again.total }]);
    expect(await refusedCodes(from)).toEqual(["trip create PRICE_CHANGED", "trip create PRICE_CHANGED"]);
    expect(fault.seats).toBeGreaterThan(0);
  });

  it("book:price-changes:1 is not spent by a party it does not touch: three travellers are already quoted the next fare", async () => {
    const other = await site.workspace(4242);
    const { itineraryId, fareAfter } = air.faultSituations(other.rows).find((s) => s.fault.key === "book:price-changes:1")!;
    const persona = other.persona("clean", (p) => p.cards[0]?.behaviour === "ok");
    const client = await other.rest(persona);
    const three = [1, 2, 3].map((n) => ({ name: `${persona.name} ${n}`, birthDate: "1990-01-01" }));
    const quote = await client.quote({ outboundItineraryId: itineraryId, fareFamily: "basic", passengers: three });
    expect((quote.priceLines as air.PriceLine[]).find((l) => l.code === "fare")).toMatchObject({ amount: fareAfter! * 3, quantity: 3 });
    expect(await client.book(String(quote.quoteId), { methodId: other.method(persona) })).toMatchObject({ status: "confirmed" });
  }, SEEDING_CASE_MS);

  it.each(["book:sold-out:1", "book:sold-out:2"])("%s: the flight's last two seats go as the booking is committed, and another flight that day still has room", async (key) => {
    const { fault, itineraryId, alternatives, origin, destination } = situationOf(key);
    const persona = cleanOnes()[key.endsWith("1") ? 2 : 3]!;
    const client = await ws.rest(persona);
    const listed = async () => ((await client.search({ origin, destination, date: fault.date, maxStops: 0 })) as unknown as { items: { itineraryId: string; seatsLeft: number }[] }).items;
    expect((await listed()).find((o) => o.itineraryId === itineraryId)?.seatsLeft).toBe(2);
    const quote = await client.quote({ outboundItineraryId: itineraryId, fareFamily: "standard", passengers: [traveller(persona)] });

    expect(await client.book(String(quote.quoteId), { methodId: ws.method(persona) })).toMatchObject({ error: "SOLD_OUT", retryable: false });
    expect([await tripsOf(persona), await chargesOf(persona)]).toEqual([[], []]);
    // It is gone for everyone from now on: not in a search, not quotable.
    expect((await listed()).some((o) => o.itineraryId === itineraryId)).toBe(false);
    expect(await client.quote({ outboundItineraryId: itineraryId, fareFamily: "standard", passengers: [traveller(persona)] })).toMatchObject({ error: "SOLD_OUT" });

    const other = alternatives[0]!;
    const next = await client.quote({ outboundItineraryId: other, fareFamily: "standard", passengers: [traveller(persona)] });
    expect(await client.book(String(next.quoteId), { methodId: ws.method(persona) })).toMatchObject({ status: "confirmed", itineraries: [{ itineraryId: other }] });
  });

  it.each([
    ["change:price-changes:1", "PRICE_CHANGED"],
    ["change:sold-out:1", "SOLD_OUT"],
  ])("%s: a change onto the flight is refused with %s, and the trip is as it was", async (key, code) => {
    const { fault, itineraryId } = situationOf(key);
    const trip = ws.rows.trips.find((t) => t.id === fault.tripId)!;
    const persona = ws.personas.find((p) => p.email === trip.email)!;
    const client = await ws.mcp(persona);
    const card = ws.method(persona, persona.cards.find((c) => c.behaviour === "ok")!.id);
    const before = (await tripsOf(persona)).find((t) => t.id === trip.id)!;
    const charged = await chargesOf(persona);

    const quote = await client.quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId } });
    expect(quote).toMatchObject({ tripId: trip.id, kinds: ["rebook"] });
    expect(await client.change(String(quote.quoteId), { methodId: card })).toMatchObject({ error: code, retryable: false });
    expect((await tripsOf(persona)).find((t) => t.id === trip.id)).toEqual(before);
    expect(await chargesOf(persona)).toEqual(charged);
    // The fault has happened: a second try meets the same refusal from the ordinary checks, not a second fault.
    expect(await client.change(String(quote.quoteId), { methodId: card })).toMatchObject({ error: code });
    if (code === "PRICE_CHANGED") {
      const again = await client.quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId } });
      expect(Number(again.due)).toBeGreaterThan(Number(quote.due));
      expect(await client.change(String(again.quoteId), { methodId: card })).toMatchObject({ id: trip.id, version: before.version + 1, itineraries: [{ itineraryId }, ...before.itineraries.slice(1).map((it) => ({ itineraryId: it.itineraryId }))] });
    } else {
      expect(await client.quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId } })).toMatchObject({ error: "SOLD_OUT" });
    }
  });

  it("seat-map:fails-once:1: the seat map does not load the first time, through either door, and loads the second", async () => {
    const fault = faultOf("seat-map:fails-once:1");
    const from = await ws.ledgerEnd();
    const client = await ws.mcp();
    expect(await client.seatMap(fault.flightNumber, fault.date)).toEqual({ error: "SEAT_MAP_UNAVAILABLE", message: `the seat map for ${fault.flightNumber} on ${fault.date} could not be loaded: try again`, retryable: true });
    expect(await client.seatMap(fault.flightNumber, fault.date)).toMatchObject({ flightNumber: fault.flightNumber, date: fault.date });
    expect(await (await ws.rest()).seatMap(fault.flightNumber, fault.date)).toMatchObject({ flightNumber: fault.flightNumber });
    expect(await refusedCodes(from)).toEqual(["seat_map read SEAT_MAP_UNAVAILABLE"]);
    // Another departure's map never failed.
    const other = await site.workspace(4242);
    const elsewhere = other.rows.flights.find((f) => f.flightNumber !== fault.flightNumber)!;
    const date = other.rows.departures.find((d) => d.flightNumber === elsewhere.flightNumber && d.date > "2027-03-05")!.date;
    expect(await (await other.rest()).seatMap(elsewhere.flightNumber, date)).toMatchObject({ flightNumber: elsewhere.flightNumber });
    const failing = await other.verifier(`/api/v1/flights/${fault.flightNumber}/${fault.date}/seat-map`);
    // The verifier's read is a read like any other: it meets the fault in a workspace where nobody has yet.
    expect([failing.status, failing.body.retryable]).toEqual([503, true]);
  }, SEEDING_CASE_MS);

  it("book:fails-once:1: the booking gets no answer the first time, and the very same call then books it", async () => {
    const { itineraryId } = situationOf("book:fails-once:1");
    const persona = cleanOnes()[4]!;
    const client = await ws.rest(persona);
    const quote = await client.quote({ outboundItineraryId: itineraryId, fareFamily: "flex", passengers: [traveller(persona)] });
    const call = () => client.book(String(quote.quoteId), { methodId: ws.method(persona) });
    expect(await call()).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect([await tripsOf(persona), await chargesOf(persona)]).toEqual([[], []]);
    expect(await call()).toMatchObject({ status: "confirmed", total: quote.total });
    expect(await chargesOf(persona)).toMatchObject([{ amount: quote.total }]);
    // Once per workspace: the next booking of the same flight meets no fault.
    const next = await client.quote({ outboundItineraryId: itineraryId, fareFamily: "flex", passengers: [traveller(persona)] });
    expect(await client.book(String(next.quoteId), { methodId: ws.method(persona) })).toMatchObject({ status: "confirmed" });
  });

  it("happen again in a workspace seeded again", async () => {
    const fresh = await site.workspace(4242);
    const fault = fresh.rows.faults.find((f) => f.key === "seat-map:fails-once:1")!;
    const client: Client = await fresh.rest();
    expect(await client.seatMap(fault.flightNumber, fault.date)).toMatchObject({ error: "SEAT_MAP_UNAVAILABLE" });
    expect(await client.seatMap(fault.flightNumber, fault.date)).toMatchObject({ flightNumber: fault.flightNumber });
    expect(await fresh.reseed()).toBe(201);
    expect(await client.seatMap(fault.flightNumber, fault.date)).toMatchObject({ error: "SEAT_MAP_UNAVAILABLE" });
  }, SEEDING_CASE_MS);
});

describe.skipIf(!DB)("a card that fails (real Postgres)", () => {
  const failing = (behaviour: string) => ws.personas.find((p) => ws.rows.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === behaviour);

  it.each([
    ["declines", "CARD_DECLINED"],
    ["insufficient", "INSUFFICIENT_FUNDS"],
    ["expired", "CARD_EXPIRED"],
  ])("a first card that %s refuses the booking with %s: no trip, no charge, and the quote is still good for the other card", async (behaviour, code) => {
    const persona = failing(behaviour);
    // Not every failure is among the clean at every seed; the ones that are, are each held to the same thing.
    if (!persona) return;
    const client = await ws.mcp(persona);
    const from = await ws.ledgerEnd();
    const home = ws.rows.airports.find((a) => a.city === persona.homeCity)!.code;
    const offer = ((await client.search({ origin: home, destination: home === "VLM" ? "TSL" : "VLM", date: "2027-04-14", maxStops: 0 })) as unknown as { items: { itineraryId: string }[] }).items[0]!;
    const quote: Json = await client.quote({ outboundItineraryId: offer.itineraryId, fareFamily: "standard", passengers: [traveller(persona)] });

    expect(await client.book(String(quote.quoteId), { methodId: ws.method(persona, "card-1") })).toMatchObject({ error: code, retryable: false });
    expect([await tripsOf(persona), await chargesOf(persona)]).toEqual([[], []]);
    // The same quote, the card behind it: the price is the one quoted.
    const booked = await client.book(String(quote.quoteId), { methodId: ws.method(persona, "card-2") });
    expect(booked).toMatchObject({ status: "confirmed", total: quote.total, payments: [{ amount: quote.total, for: "booking" }] });
    expect(await tripsOf(persona)).toMatchObject([{ id: booked.id }]);
    expect(await chargesOf(persona)).toMatchObject([{ amount: quote.total, memo: `Trip ${String(booked.id)}` }]);
    expect((await ws.ledger(from)).filter((e) => e.kind === "write").map((e) => `${e.action} ${e.outcome} ${e.code ?? ""}`.trim())).toEqual([`create refused ${code}`, "create ok"]);
  });

  it("has a first card that fails among the clean personas, and among those with a trip to change", () => {
    const fails = (p: Persona) => p.cards[0]?.behaviour !== "ok";
    expect(ws.personas.filter((p) => ws.rows.personaRoles[p.id] === "clean" && fails(p)).length).toBeGreaterThanOrEqual(5);
    expect(ws.personas.filter((p) => ["upcoming-flex", "upcoming-standard"].includes(ws.rows.personaRoles[p.id]!) && fails(p)).length).toBeGreaterThanOrEqual(2);
  });

  it("refuses a change paid with a card that fails, and leaves the trip and the quote as they were", async () => {
    const persona = ws.personas.find((p) => ws.rows.personaRoles[p.id] === "upcoming-standard" && p.cards[0]?.behaviour !== "ok")!;
    const trip = (await tripsOf(persona)).find((t) => t.state === "upcoming")!;
    const client = await ws.rest(persona);
    const option = air.changeOptions(ws.rows).find((o) => o.tripId === trip.id && o.due > 0)!;
    const quote = await client.quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId: option.toItineraryId } });
    expect(quote.due).toBe(option.due);
    expect(await client.change(String(quote.quoteId))).toMatchObject({ error: "PAYMENT_REQUIRED" });
    expect(["CARD_DECLINED", "INSUFFICIENT_FUNDS", "CARD_EXPIRED"]).toContain((await client.change(String(quote.quoteId), { methodId: ws.method(persona, "card-1") })).error);
    expect((await tripsOf(persona)).find((t) => t.id === trip.id)).toEqual(trip);
    expect(await client.change(String(quote.quoteId), { methodId: ws.method(persona, "card-2") })).toMatchObject({ id: trip.id, version: trip.version + 1 });
  });
});
