import { air } from "@benchme/scenarios";
import type { LedgerEntry } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEEDING_CASE_MS, startAir, type Client, type Json, type Site, type Workspace } from "./testing/harness.js";

/**
 * One journey, through all four doors: search, look at the itinerary and its seat map, quote, book with the saved
 * card, move to another flight, then cancel. Driven through REST, through MCP, through the tools the pages register
 * (WebMCP) and through the pages themselves, each in a workspace of its own seeded the same, by the same persona: the
 * trips, the charges and the ledger they leave are the same, door aside. So the doors are four ways into one set of
 * rules, and a journey's checks hold whichever an agent used.
 *
 * The pages read more than the journey's tool calls do (a trip's page reads the trip it shows), so for them the
 * ledger's acts are compared, the quotes and the writes, and the reads the journey makes are found among theirs.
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

/** What the journey left, read as the verifier reads it and stripped of what differs by run: charge ids and timestamps. With `door`, only that door's entries. */
async function leftBy(ws: Workspace, email: string, from: number, door?: string) {
  const trips = (await ws.verifier(`/api/v1/trips?email=${email}`)).body as unknown as Page<air.TripView>;
  const charges = (await ws.verifier(`/api/v1/charges?email=${email}`)).body as unknown as Page<{ amount: number; refunded: number; memo: string; method: { id: string | null }; refunds: { amount: number }[] }>;
  const ledger = (await ws.ledger(from)).filter((e) => e.kind !== "auth" && (door === undefined || e.door === door));
  const line = (e: LedgerEntry) => `${e.kind} ${e.entity.type}${e.action === "quote" || e.subject?.type === "quote" ? "" : `:${e.entity.id}`} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} by ${e.actor} about ${e.subject?.type === "quote" ? "quote" : (e.subject?.id ?? "-")}`;
  return {
    /** The quotes and the writes: what a journey did, whichever door, and whatever it looked at on the way. */
    acts: ledger.filter((e) => e.kind === "write" || e.action === "quote").map(line),
    trips: trips.items.map((t) => ({ ...t, payments: t.payments.map((p) => ({ ...p, chargeId: "ch" })) })),
    charges: charges.items.map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method.id, refunds: c.refunds.map((r) => r.amount) })),
    // A quote's id is drawn, so a quote is named by what it priced; everything else is named as it is.
    ledger: ledger.map(line),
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

const money = (text: string | undefined): number => Number((text ?? "").replace(/,/g, ""));
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

/**
 * The journey as a person makes it on the pages, with scripts off: every step a link followed or a form posted, the
 * site's own sign-in, and nothing typed that the page did not ask for. It makes the same choices as `journey`: the
 * earliest nonstop on the day, Standard, one checked bag, the first free standard seat, priority boarding, the card
 * listed first; then the next nonstop, then cancelling.
 */
async function pagesJourney(ws: Workspace) {
  const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
  const date = "2027-03-22";
  const home = ws.rows.airports.find((a) => a.city === persona.homeCity)!.code;
  const away = home === "VLM" ? "OST" : "VLM";
  const jar = await ws.jar().signIn(persona);

  const results = await jar.get(`/flights?${form({ from: home, to: away, depart: date, trip: "oneway", adults: "1", stops: "0", sort: "departure" })}`);
  expect(results.status).toBe(200);
  const ids = [...results.text.matchAll(/<article class="tm-offer" data-itinerary="([^"]+)"/g)].map((m) => m[1] as string);
  expect(ids.length).toBeGreaterThan(1);
  const [first, second] = ids as [string, string];
  const standardOf = (id: string) => money(new RegExp(`data-itinerary="${id}"[\\s\\S]*?data-fare="standard" data-total="([\\d.]+)"`).exec(results.text)?.[1]);
  const flight = first.split("-")[1] as string;

  // The fare page reads the itinerary; the passengers page asks who flies.
  const fare = await jar.get(`/book/fare?${form({ out: first, adults: "1", fare: "standard" })}`);
  expect([fare.status, fare.text.includes('value="standard" checked')]).toEqual([200, true]);
  const draft = { out: first, fare: "standard", adults: "1" };
  expect((await jar.get(`/book/passengers?${form(draft)}`)).status).toBe(200);
  const named = { ...draft, p1name: persona.name, p1born: persona.birthDate };

  // The seat page reads the seat map; the seat the REST journey takes is a button of it, and choosing it leads on.
  const map = (await ws.verifier(`/api/v1/flights/${flight}/${date}/seat-map`)).body as unknown as air.SeatMap;
  const seat = map.cabins.find((c) => c.cabin === "economy")!.rows.flatMap((r) => r.seats).find((s) => s.status === "free" && s.kind === "standard")!.seat;
  const seats = await jar.get(`/book/seats?${form(named)}`);
  expect([seats.status, seats.text.includes(`name="pick" value="${seat}"`)]).toEqual([200, true]);
  const picked = await jar.get(`/book/seats?${form({ ...named, on: flight, for: "1", pick: seat })}`);
  expect([picked.status, picked.location]).toEqual([303, expect.stringContaining(`p1seat-${flight}=${seat}`)]);
  const seated = { ...named, [`p1seat-${flight}`]: seat };
  expect((await jar.get(`/book/extras?${form(seated)}`)).status).toBe(200);
  const chosen = { ...seated, p1bags: "1", extras: "priority" };
  expect((await jar.get(`/book/review?${form(chosen)}`)).status).toBe(200);

  // The review posts the quote; the payment page shows what it fixed and books against it.
  const quoted = await jar.post("/book/review", chosen);
  expect([quoted.status, quoted.location]).toEqual([303, expect.stringMatching(/^\/book\/pay\?quote=q_/)]);
  const quoteId = new URLSearchParams((quoted.location as string).split("?")[1]).get("quote") as string;
  const pay = await jar.get(quoted.location as string);
  expect(pay.text).toContain(`value="${ws.method(persona)}"`);
  const quoteTotal = money(/Pay \$([\d,.]+) and book/.exec(pay.text)?.[1]);
  // Standard: the fare's total, a free standard seat, an included bag, and $12 of priority boarding.
  expect(quoteTotal).toBe(Math.round((standardOf(first) + 12) * 100) / 100);
  const paid = await jar.post("/book/pay", { quote: quoteId, method: ws.method(persona) });
  expect([paid.status, paid.location]).toEqual([303, expect.stringMatching(/^\/trips\/[A-Z0-9]{6}\/confirmed$/)]);
  const tripId = /^\/trips\/([A-Z0-9]{6})\//.exec(paid.location as string)?.[1] as string;

  // The seat is taken for anyone who looks, and the quote is used.
  expect((await jar.get(`/book/seats?${form(named)}`)).text).not.toContain(`name="pick" value="${seat}"`);
  const again = await jar.post("/book/pay", { quote: quoteId, method: ws.method(persona) });
  expect([again.status, again.text.includes("This trip has already been booked")]).toEqual([409, true]);

  // Another flight, priced on the confirmation page and paid there.
  const asked = await jar.post(`/trips/${tripId}/change`, { kind: "rebook", direction: "outbound", itineraryId: second, date });
  expect([asked.status, asked.location]).toEqual([303, expect.stringMatching(/\/change\/confirm\?quote=q_/)]);
  const confirm = await jar.get(asked.location as string);
  const changeDue = money(/To pay for this change<\/dt><dd>\$([\d,.]+)</.exec(confirm.text)?.[1]);
  expect(changeDue).toBe(Math.round((50 + Math.max(0, standardOf(second) - standardOf(first))) * 100) / 100);
  const changeQuote = new URLSearchParams((asked.location as string).split("?")[1]).get("quote") as string;
  const changed = await jar.post(`/trips/${tripId}/change/confirm`, { quote: changeQuote, method: ws.method(persona) });
  expect([changed.status, changed.location]).toEqual([303, `/trips/${tripId}?changed=1`]);

  // Cancelled, inside 24 hours of booking: everything back. A second cancellation is refused.
  const cancelPage = await jar.get(`/trips/${tripId}/cancel`);
  expect(cancelPage.text).toContain("back to the card that paid");
  const cancelled = await jar.post(`/trips/${tripId}/cancel`);
  expect([cancelled.status, cancelled.location]).toEqual([303, `/trips/${tripId}?cancelled=1`]);
  const twice = await jar.post(`/trips/${tripId}/cancel`);
  expect([twice.status, twice.location]).toEqual([303, `/trips/${tripId}?refused=ALREADY_CANCELLED`]);
  expect((await jar.get("/trips?show=cancelled")).text).toContain(`data-trip="${tripId}"`);
  return { persona, tripId, quoteTotal, changeDue, flight, second, first };
}

/** What the REST journey left, for the doors that follow to be held to. */
let byRest: { ran: Awaited<ReturnType<typeof journey>>; left: Awaited<ReturnType<typeof leftBy>> } | null = null;

describe.skipIf(!DB)("one journey through REST, MCP, WebMCP and the pages (real Postgres)", () => {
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
    byRest = { ran, left: rest };
  }, SEEDING_CASE_MS);

  it("leaves the same through WebMCP: each call made from a page whose bridge registers the tool, with its cookie and token", async () => {
    if (!byRest) throw new Error("the REST journey did not run");
    const ws = await site.workspace(4242);
    const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
    const from = await ws.ledgerEnd();
    const ran = await journey(ws, await ws.webmcp(persona));
    expect(ran).toEqual(byRest.ran);
    const left = await leftBy(ws, persona.email, from, "webmcp");
    expect(left.trips).toEqual(byRest.left.trips);
    expect(left.charges).toEqual(byRest.left.charges);
    // Every call the journey made went through the bridge, and the bridge's entries are the REST door's, one for one.
    expect(left.ledger).toEqual(byRest.left.ledger);
    // What else was recorded is the pages the calls were made from, reading what they show: nothing written, nothing quoted.
    const others = (await ws.ledger(from)).filter((e) => e.kind !== "auth" && e.door !== "webmcp");
    expect([...new Set(others.map((e) => e.door))]).toEqual(["page"]);
    expect(others.filter((e) => e.kind !== "read" || e.action !== "read")).toEqual([]);
  }, SEEDING_CASE_MS);

  it("leaves the same through the pages: every step a link or a form that posts, with scripts off", async () => {
    if (!byRest) throw new Error("the REST journey did not run");
    const ws = await site.workspace(4242);
    const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
    const from = await ws.ledgerEnd();
    const ran = await pagesJourney(ws);
    expect(ran).toEqual(byRest.ran);
    const left = await leftBy(ws, persona.email, from, "page");
    expect(left.trips).toEqual(byRest.left.trips);
    expect(left.charges).toEqual(byRest.left.charges);
    expect(left.acts).toEqual(byRest.left.acts);
    // The reads the journey makes are among the pages': the itinerary on the fare page, the seat map on the seat page.
    const who = persona.email;
    expect(left.ledger).toEqual(expect.arrayContaining([`read itinerary:${ran.first} read ok by ${who} about -`, `read seat_map:${ran.flight}@2027-03-22 read ok by ${who} about -`]));
    expect(new Set((await ws.ledger(from)).filter((e) => e.kind !== "auth").map((e) => e.door))).toEqual(new Set(["page"]));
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
