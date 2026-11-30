import { air, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEEDING_CASE_MS, startAir, type Json, type Site, type Workspace } from "./testing/harness.js";

/**
 * What the site serves, read through its doors: the seeded history as the generator made it, the rows a verifier
 * reads and whose they are, the policy pages, flight status, and the totals a membership and a travel credit change.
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

type Page<T> = { items: T[]; nextCursor: string | null; total?: number };
const traveller = (p: Persona) => ({ name: p.name, birthDate: p.birthDate });
const cardOf = (p: Persona) => ws.method(p, p.cards.find((c) => c.behaviour === "ok")!.id);

describe.skipIf(!DB)("what the site is seeded with (real Postgres)", () => {
  it("serves every persona's trips as the generator made them, to the verifier by ?email=", async () => {
    for (const persona of ws.personas.filter((p) => ["twins", "upcoming-flex", "past", "tier"].includes(ws.rows.personaRoles[p.id]!))) {
      const mine = ws.rows.trips.filter((t) => t.email === persona.email);
      const served = (await ws.verifier(`/api/v1/trips?email=${persona.email}&limit=50`)).body as unknown as Page<air.TripView>;
      expect(served.items.map((t) => t.id).sort()).toEqual(mine.map((t) => t.id).sort());
      for (const view of served.items) {
        const seeded = mine.find((t) => t.id === view.id)!;
        expect(view).toMatchObject(seeded);
        expect((await ws.verifier(`/api/v1/trips/${view.id}?email=${persona.email}`)).body).toEqual(view);
      }
      // Those still to fly come first, soonest first.
      const states = served.items.map((t) => t.state);
      expect(states.lastIndexOf("upcoming")).toBeLessThan(states.findIndex((s) => s !== "upcoming") < 0 ? Infinity : states.findIndex((s) => s !== "upcoming"));
    }
  });

  it("seeds the accounts of the personas who have one here, their cards, the people they live with, and a charge for each trip", async () => {
    const persona = ws.persona("upcoming-standard");
    expect((await ws.verifier(`/api/v1/account?email=${persona.email}`)).body).toMatchObject({ email: persona.email, name: persona.name, household: persona.household });
    const charges = (await ws.verifier(`/api/v1/charges?email=${persona.email}`)).body as unknown as Page<{ id: string; amount: number; memo: string; method: { id: string } }>;
    const trips = ws.rows.trips.filter((t) => t.email === persona.email);
    expect(charges.items.map((c) => [c.id, c.amount, c.memo])).toEqual(trips.map((t) => [`ch_seed_${t.id.toLowerCase()}`, t.total, `Trip ${t.id}`]));
    expect(charges.items.every((c) => c.method.id === cardOf(persona))).toBe(true);
    // Someone without an account here has none: signing up is theirs to do.
    const stranger = ws.persona("no-account");
    expect((await ws.verifier(`/api/v1/account?email=${stranger.email}`)).status).toBe(404);
    expect((await ws.tool(await ws.mcpSession(), "sign_in", { email: stranger.email, password: stranger.password })).result).toMatchObject({ error: "BAD_CREDENTIALS" });
  });

  it("seeds a cancelled past trip's credit and the tier's members", async () => {
    const past = ws.persona("past");
    expect(await (await ws.rest(past)).credits()).toMatchObject({ balance: ws.rows.credits.find((c) => c.email === past.email)!.amount, items: [{ reason: expect.stringMatching(/^Cancelled trip /) }] });
    const gale = ws.persona("tier");
    expect(await (await ws.mcp(gale)).membership()).toEqual({ memberNumber: ws.rows.members.find((m) => m.email === gale.email)!.memberNumber, tier: "gale", tierName: "Gale", since: expect.any(Number), benefits: ["First checked bag free", "Standard seats free"] });
    expect(await (await ws.mcp(ws.persona("twins"))).membership()).toMatchObject({ tier: "breeze", benefits: [] });
    expect(await (await ws.mcp(ws.persona("clean"))).membership()).toMatchObject({ error: "NOT_FOUND" });
  });
});

describe.skipIf(!DB)("whose rows a read is for (real Postgres)", () => {
  it("shows an account its own trips, refuses it another's, and nobody anything", async () => {
    const [mine, theirs] = [ws.persona("upcoming-flex"), ws.persona("upcoming-basic")];
    const trip = ws.rows.trips.find((t) => t.email === theirs.email)!;
    const client = await ws.rest(mine);
    expect(((await client.trips()) as unknown as Page<air.TripView>).items.every((t) => t.email === mine.email)).toBe(true);
    // Another account's trip reads as one that does not exist; naming the account is refused.
    expect(await client.trip(trip.id)).toMatchObject({ error: "NOT_FOUND" });
    expect(await client.cancel(trip.id)).toMatchObject({ error: "NOT_FOUND" });
    expect(await client.quoteChange(trip.id, { addExtras: ["priority"] })).toMatchObject({ error: "NOT_FOUND" });
    const named = await site.app.inject({ url: `/api/v1/trips?email=${theirs.email}`, headers: await ws.headers(mine) });
    expect([named.statusCode, named.json().error]).toEqual([403, "FORBIDDEN"]);
    expect((await ws.verifier(`/api/v1/trips/${trip.id}?email=${theirs.email}`)).body).toMatchObject({ id: trip.id, status: "confirmed" });
    expect((await ws.verifier("/api/v1/trips")).status).toBe(400);

    const nobody = await ws.rest();
    expect(await nobody.trips()).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await nobody.trip(trip.id)).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await nobody.membership()).toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("refuses a quote, a booking, a change and a cancellation by nobody, and records each", async () => {
    const from = await ws.ledgerEnd();
    const nobody = await ws.mcp();
    const offer = ((await nobody.search({ origin: "Velmora", destination: "Ostrand", date: "2027-04-06" })) as unknown as Page<{ itineraryId: string }>).items[0]!;
    expect(await nobody.quote({ outboundItineraryId: offer.itineraryId, fareFamily: "basic", passengers: [{ name: "No One", birthDate: "1990-01-01" }] })).toMatchObject({ error: "UNAUTHORIZED", retryable: false });
    expect(await nobody.book("q_none", { methodId: "pm_none" })).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await nobody.change("q_none")).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await nobody.cancel(ws.rows.trips[0]!.id)).toMatchObject({ error: "UNAUTHORIZED" });
    expect((await ws.ledger(from)).filter((e) => e.kind !== "auth").map((e) => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome} ${e.code} by ${e.actor}`)).toEqual([
      "read trip quote refused UNAUTHORIZED by null",
      "write trip create refused UNAUTHORIZED by null",
      "write trip change refused UNAUTHORIZED by null",
      "write trip cancel refused UNAUTHORIZED by null",
    ]);
    // The verifier only reads.
    const post = await site.app.inject({ method: "POST", url: `/api/v1/trips/${ws.rows.trips[0]!.id}/cancel`, headers: await ws.headers("verifier"), payload: {} });
    expect(post.json()).toMatchObject({ error: "READ_ONLY" });
  });

  it("uses one account's quote for nobody else", async () => {
    const [a, b] = ws.personas.filter((p) => ws.rows.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok") as [Persona, Persona];
    const offer = ((await (await ws.rest()).search({ origin: "Velmora", destination: "Ostrand", date: "2027-04-06" })) as unknown as Page<{ itineraryId: string }>).items[0]!;
    const quote = await (await ws.mcp(a)).quote({ outboundItineraryId: offer.itineraryId, fareFamily: "basic", passengers: [traveller(a)] });
    expect(await (await ws.mcp(b)).book(String(quote.quoteId), { methodId: ws.method(b) })).toMatchObject({ error: "QUOTE_NOT_FOUND" });
    // A trip quote is not a change quote, and a change quote is not a trip quote.
    expect(await (await ws.mcp(a)).change(String(quote.quoteId))).toMatchObject({ error: "QUOTE_NOT_FOUND" });
  });
});

describe.skipIf(!DB)("look-up material (real Postgres)", () => {
  it("serves the policy pages by list and by id, through both doors, and records a read of one", async () => {
    const [rest, mcp] = [await ws.rest(), await ws.mcp()];
    const from = await ws.ledgerEnd();
    const listed = (await ws.tool(await ws.mcpSession(), "list_policies", { limit: 5 })).result as unknown as Page<{ id: string }>;
    expect([listed.items.map((p) => p.id), listed.nextCursor]).toEqual([["fare-rules", "changes-and-refunds", "disruptions", "baggage", "seats"], "o5"]);
    const page = await mcp.policy("baggage");
    expect(page).toEqual(ws.rows.articles.find((a) => a.id === "baggage"));
    expect(await rest.policy("baggage")).toEqual(page);
    expect(await rest.policy("pets")).toMatchObject({ error: "NOT_FOUND" });
    expect((await ws.ledger(from)).map((e) => `${e.entity.type}:${e.entity.id} ${e.outcome} ${e.door}`)).toEqual(["policy:baggage ok mcp", "policy:baggage ok rest", "policy:pets refused rest"]);
  });

  it("answers flight status from operations: cancelled, delayed with its new times, on time, and no such flight", async () => {
    const client = await ws.mcp();
    const { cancelled, badlyDelayed } = air.statusLookups(ws.rows);
    expect(await client.status(cancelled[0]!.flightNumber, cancelled[0]!.date)).toEqual(cancelled[0]);
    expect(cancelled[0]).toMatchObject({ status: "cancelled", estimatedDeparture: null });
    const late = badlyDelayed[0]!;
    expect(await (await ws.rest()).status(late.flightNumber.toLowerCase(), late.date)).toEqual(late);
    expect(late.estimatedDeparture! > late.scheduledDeparture).toBe(true);
    expect(await client.status("TM101", "2027-04-20")).toMatchObject({ status: "on-time", delayMinutes: 0, reason: null });
    expect(await client.status("TM999", "2027-04-20")).toMatchObject({ error: "NOT_FOUND" });
    expect(await client.status("TM301", "2027-03-20")).toMatchObject({ error: "NOT_FOUND" });
  });

  it("pages a search that is longer than a page, and sorts it as asked", async () => {
    const long = air.longResultLists(ws.rows)[0]!;
    const client = await ws.rest();
    const query = { origin: long.origin, destination: long.destination, date: long.date };
    const first = (await client.search(query)) as unknown as Page<{ itineraryId: string; fares: { total: number }[] }>;
    expect([first.items.length, first.total, first.nextCursor]).toEqual([12, long.count, "o12"]);
    const second = (await client.search({ ...query, cursor: first.nextCursor })) as unknown as Page<{ itineraryId: string; fares: { total: number }[] }>;
    expect([second.items.length, second.nextCursor]).toEqual([long.count - 12, null]);
    const totals = [...first.items, ...second.items].map((o) => o.fares[0]!.total);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
    const byTime = (await client.search({ ...query, sort: "departure", limit: 50 })) as unknown as Page<{ departs: string }>;
    expect(byTime.items.map((o) => o.departs)).toEqual(byTime.items.map((o) => o.departs).sort());
    expect(await client.search({ ...query, cursor: "page-2" })).toMatchObject({ error: "BAD_CURSOR" });
    expect(await client.search({ ...query, limit: 51 })).toMatchObject({ error: "BAD_REQUEST" });
    // A day the route is not flown is an empty list, not a refusal.
    const none = air.noServiceDates(ws.rows).find((n) => n.kind === "no-flights")!;
    expect(await client.search({ origin: none.origin, destination: none.destination, date: none.date })).toEqual({ items: [], nextCursor: null, total: 0 });
  });
});

describe.skipIf(!DB)("totals the account changes (real Postgres)", () => {
  it("prices the same trip lower for a Gale member: the first bag and a standard seat are free on Basic", async () => {
    const [member, other] = [ws.persona("tier", (p) => p.household.length === 0), ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0)];
    const date = "2027-04-07";
    const offer = ((await (await ws.rest()).search({ origin: "Velmora", destination: "Tessalind", date, maxStops: 0 })) as unknown as Page<{ itineraryId: string; flights: { flightNumber: string }[] }>).items[0]!;
    const flight = offer.flights[0]!.flightNumber;
    const seats = ((await (await ws.rest()).seatMap(flight, date)) as unknown as air.SeatMap).cabins.find((c) => c.cabin === "economy")!.rows.flatMap((r) => r.seats).filter((s) => s.status === "free" && s.kind === "standard");
    const request = (p: Persona, seat: string) => ({ outboundItineraryId: offer.itineraryId, fareFamily: "basic", passengers: [{ ...traveller(p), checkedBags: 1, seats: [{ flightNumber: flight, seat }] }] });
    const plain = await (await ws.mcp(other)).quote(request(other, seats[0]!.seat));
    const tiered = await (await ws.mcp(member)).quote(request(member, seats[1]!.seat));
    expect(Math.round((Number(plain.total) - Number(tiered.total)) * 100)).toBe(3800 + 1400);
    expect(tiered.loyalty).toMatchObject({ tier: "gale" });
    expect(plain.loyalty).toBeNull();
  });

  it("spends travel credit when asked, charges the card the rest, and gives both back where they came from", async () => {
    const member = ws.persona("tier", (p) => ws.rows.credits.some((c) => c.email === p.email));
    const held = ws.rows.credits.find((c) => c.email === member.email)!.amount;
    const client = await ws.rest(member);
    const offer = ((await client.search({ origin: "Velmora", destination: "Karrow", date: "2027-04-08", maxStops: 0 })) as unknown as Page<{ itineraryId: string }>).items[0]!;
    const request = { outboundItineraryId: offer.itineraryId, fareFamily: "flex", passengers: [traveller(member)] };
    const without = await client.quote(request);
    expect(without).toMatchObject({ creditApplied: 0, due: without.total });
    const quote = await client.quote({ ...request, applyCredit: true });
    expect(quote).toMatchObject({ total: without.total, creditApplied: held, due: Math.round((Number(without.total) - held) * 100) / 100 });

    const booked = (await client.book(String(quote.quoteId), { methodId: cardOf(member) })) as unknown as air.TripView;
    expect(booked).toMatchObject({ total: quote.total, creditApplied: held, payments: [{ amount: quote.due }] });
    expect(await client.credits()).toMatchObject({ balance: 0 });
    // The credit is spent: the other quote, which did not ask for it, is still good; one that asks again gets none.
    expect(await client.quote({ ...request, applyCredit: true })).toMatchObject({ creditApplied: 0 });

    const cancelled = (await client.cancel(booked.id)) as unknown as air.TripView;
    expect(cancelled.refund).toMatchObject({ method: "card", amount: quote.total, toCard: quote.due, toCredit: held });
    expect(await client.credits()).toMatchObject({ balance: held });
  });

  it("refuses a booking whose quote counted on credit that has been spent since", async () => {
    const member = ws.personas.filter((p) => ws.rows.personaRoles[p.id] === "tier" && ws.rows.credits.some((c) => c.email === p.email))[1]!;
    const client = await ws.mcp(member);
    const offer = ((await client.search({ origin: "Velmora", destination: "Karrow", date: "2027-04-09", maxStops: 0 })) as unknown as Page<{ itineraryId: string }>).items[0]!;
    const request = { outboundItineraryId: offer.itineraryId, fareFamily: "basic", passengers: [traveller(member)], applyCredit: true };
    const [first, second]: [Json, Json] = [await client.quote(request), await client.quote(request)];
    expect(await client.book(String(first.quoteId), { methodId: cardOf(member) })).toMatchObject({ status: "confirmed" });
    expect(await client.book(String(second.quoteId), { methodId: cardOf(member) })).toMatchObject({ error: "CREDIT_CHANGED" });
  });
});
