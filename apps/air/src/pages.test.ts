import { air } from "@benchme/scenarios";
import { KIT_TOOLS } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { SEEDING_CASE_MS, startAir, type Site, type Workspace } from "./testing/harness.js";
import { PAGES } from "./ui/site.js";

/**
 * The pages: each registers through WebMCP exactly the tools of its kind, and each reads what it shows through the
 * same two ledgered objects the API has, recording a read of one thing where it shows one thing and nothing where it
 * shows a list, a price on the way to a quote, or a search.
 */
const DB = process.env.DATABASE_URL;
let site: Site;
let ws: Workspace;
const registry = toolCatalog();
const SITE_WIDE = registry.list().filter((t) => t.pages?.includes("*")).map((t) => t.name);

beforeAll(async () => {
  if (!DB) return;
  site = await startAir(DB);
  ws = await site.workspace(4242);
}, SEEDING_CASE_MS);
afterAll(async () => {
  await site?.close();
});

const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

describe.skipIf(!DB)("the tools each page registers (real Postgres)", () => {
  it("are exactly the ones whose pages name its kind, and the site-wide ones, on every page of the site", async () => {
    const persona = ws.persona("twins");
    const trip = ws.rows.trips.find((t) => t.email === persona.email && t.status === "confirmed") as air.Trip;
    const jar = await ws.jar().signIn(persona);
    const draft = { out: "IT-TM101-20270322", fare: "standard", adults: "1", p1name: persona.name, p1born: persona.birthDate };
    const pages: [kind: string, path: string][] = [
      [PAGES.home, "/"],
      [PAGES.home, "/destinations"],
      [PAGES.results, `/flights?${q({ from: "VLM", to: "OST", depart: "2027-03-22", trip: "oneway" })}`],
      [PAGES.results, "/flights"],
      [PAGES.itinerary, `/book/fare?${q({ out: draft.out, adults: "1" })}`],
      [PAGES.passengers, `/book/passengers?${q({ out: draft.out, fare: "standard", adults: "1" })}`],
      [PAGES.seats, `/book/seats?${q(draft)}`],
      [PAGES.extras, `/book/extras?${q(draft)}`],
      [PAGES.review, `/book/review?${q(draft)}`],
      [PAGES.payment, "/book/pay?quote=q_0000000000000000"],
      [PAGES.confirmation, `/trips/${trip.id}/confirmed`],
      [PAGES.trips, "/trips"],
      [PAGES.trip, `/trips/${trip.id}`],
      [PAGES.trip, `/trips/${trip.id}/cancel`],
      [PAGES.change, `/trips/${trip.id}/change`],
      [PAGES.change, `/trips/${trip.id}/bags`],
      [PAGES.change, `/trips/${trip.id}/name`],
      [PAGES.change, `/trips/${trip.id}/seats`],
      [PAGES.status, "/status"],
      [PAGES.status, `/status?${q({ flight: "TM413", date: "2027-03-03" })}`],
      [PAGES.account, "/account"],
      [PAGES.account, "/account/payment-methods"],
      [PAGES.help, "/help"],
      [PAGES.help, "/help/baggage"],
      [PAGES.help, "/help/terms"],
      [PAGES.help, "/fares"],
      [PAGES.help, "/tailwind"],
      [PAGES.help, "/no-such-page"],
      [PAGES.auth, "/login"],
      [PAGES.auth, "/signup"],
    ];
    for (const [kind, path] of pages) {
      const bridge = await jar.bridge(path);
      expect([path, bridge.kind]).toEqual([path, kind]);
      expect([path, bridge.tools]).toEqual([path, registry.forPage(kind).map((t) => t.name)]);
      for (const name of [...SITE_WIDE, ...KIT_TOOLS]) expect([path, name, bridge.tools.includes(name)]).toEqual([path, name, true]);
    }
  }, SEEDING_CASE_MS);

  it("find a change's confirmation page by its quote alone, for the account whose quote it is and nobody else", async () => {
    const owner = ws.persona("upcoming-flex");
    const trip = ws.rows.trips.find((t) => t.email === owner.email && t.status === "confirmed" && t.itineraries[0]!.date > ws.rows.clock.today) as air.Trip;
    const name = trip.passengers[0]!.name;
    const quote = await (await ws.rest(owner)).quoteChange(trip.id, { correctName: { passengerId: "p1", name: `${name.slice(0, -1)}${name.endsWith("e") ? "a" : "e"}` } });
    const page = await (await ws.jar().signIn(owner)).bridge(`/trips/change?quote=${String(quote.quoteId)}`);
    expect([page.kind, page.tools.includes("change_trip")]).toEqual([PAGES.change, true]);
    const html = (await (await ws.jar().signIn(owner)).get(`/trips/change?quote=${String(quote.quoteId)}`)).text;
    expect(html).toContain(`/trips/${trip.id}/change/confirm"`);
    // Another account's quote reads as one that is not held.
    expect((await (await ws.jar().signIn(ws.persona("twins"))).get(`/trips/change?quote=${String(quote.quoteId)}`)).status).toBe(404);
  }, SEEDING_CASE_MS);

  it("put the commit on the pages where a traveller pays, and cancelling on a trip's page, and nowhere a traveller only looks", async () => {
    const own = (path: string) => registry.forPage(path).map((t) => t.name).filter((n) => !SITE_WIDE.includes(n));
    expect(own(PAGES.home)).toEqual(["get_flight_status"]);
    expect(own(PAGES.review)).toContain("book_trip");
    expect(own(PAGES.payment)).toContain("book_trip");
    for (const kind of [PAGES.home, PAGES.results, PAGES.itinerary, PAGES.seats, PAGES.trips, PAGES.trip, PAGES.change, PAGES.status, PAGES.account, PAGES.help]) expect([kind, own(kind).includes("book_trip")]).toEqual([kind, false]);
    for (const kind of Object.values(PAGES).filter((k) => k !== PAGES.trip)) expect([kind, own(kind).includes("cancel_trip")]).toEqual([kind, false]);
  });
});

describe.skipIf(!DB)("what the pages read (real Postgres)", () => {
  it("record nothing for a search, a list, a status board, or a price shown on the way to a quote", async () => {
    const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
    const jar = await ws.jar().signIn(persona);
    const from = await ws.ledgerEnd();
    const draft = { out: "IT-TM103-20270322", fare: "flex", adults: "1", p1name: persona.name, p1born: persona.birthDate, p1bags: "1" };
    for (const path of ["/", "/destinations", `/flights?${q({ from: "VLM", to: "OST", depart: "2027-03-22", trip: "oneway" })}`, `/book/passengers?${q({ out: draft.out, fare: "flex", adults: "1" })}`, `/book/extras?${q(draft)}`, `/book/review?${q(draft)}`, "/trips", "/status", `/status?${q({ from: "VLM", to: "TSL", date: "2027-03-03" })}`, "/help"]) {
      expect([path, (await jar.get(path)).status]).toEqual([path, 200]);
    }
    expect((await ws.ledger(from)).filter((e) => e.kind !== "auth")).toEqual([]);
  }, SEEDING_CASE_MS);

  it("show the price a quote then fixes, and a change's price before it is asked for", async () => {
    const persona = ws.persona("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length === 0);
    const jar = await ws.jar().signIn(persona);
    const draft = { out: "IT-TM105-20270324", fare: "standard", adults: "1", p1name: persona.name, p1born: persona.birthDate, p1bags: "2" };
    const review = await jar.get(`/book/review?${q(draft)}`);
    const shown = Number(/price-line--total"><dt>Total<\/dt><dd>\$([\d,.]+)</.exec(review.text)?.[1]?.replace(/,/g, ""));
    const quote = await (await ws.rest(persona)).quote({ outboundItineraryId: draft.out, fareFamily: "standard", passengers: [{ name: persona.name, birthDate: persona.birthDate, checkedBags: 2 }] });
    expect(shown).toBe(quote.total);

    // A Standard trip a day later: the trip page and the change search price it as the change quote does.
    const owner = ws.persona("upcoming-standard");
    const trip = ws.rows.trips.find((t) => t.email === owner.email && t.status === "confirmed" && t.itineraries[0]!.date > "2027-03-10") as air.Trip;
    const later = await (await ws.rest(owner)).search({ origin: trip.itineraries[0]!.origin, destination: trip.itineraries[0]!.destination, date: air.addDays(trip.itineraries[0]!.date, 1) });
    const option = (later as unknown as { items: { itineraryId: string; date: string }[] }).items.find((o) => o.itineraryId !== trip.itineraries[0]!.itineraryId)!;
    const ownerJar = await ws.jar().signIn(owner);
    const page = await ownerJar.get(`/trips/${trip.id}/change?${q({ direction: "outbound", date: option.date })}`);
    const row = new RegExp(`data-itinerary="${option.itineraryId}"[\\s\\S]*?tm-pick__cost[^>]*>\\$([\\d,.]+) to pay<`).exec(page.text);
    const changeQuote = await (await ws.rest(owner)).quoteChange(trip.id, { rebook: { direction: "outbound", itineraryId: option.itineraryId } });
    expect(Number(row?.[1]?.replace(/,/g, ""))).toBe(changeQuote.due);
  }, SEEDING_CASE_MS);

  it("give the results' day strip the lowest price of the day, and name the aircraft", async () => {
    const page = (await ws.jar().get(`/flights?${q({ from: "VLM", to: "TSL", depart: "2027-03-23", trip: "oneway" })}`)).text;
    const strip = Number(/class="tm-day is-current"[\s\S]*?tm-day__price">\$([\d,]+)<span class="tm-price__cents">\.(\d\d)/.exec(page)?.slice(1, 3).join(".").replace(/,/g, ""));
    const cheapest = Math.min(...[...page.matchAll(/data-total="([\d.]+)"/g)].map((m) => Number(m[1])));
    expect(strip).toBe(cheapest);
    expect(page).toMatch(/Curlew 180|Linnet 90/);
  });

  it("list a route's flights on the status board with how each is running, and draw the network's routes", async () => {
    const board = (await ws.jar().get(`/status?${q({ from: "VLM", to: "TSL", date: "2027-03-03" })}`)).text;
    expect(board).toMatch(/TM413<\/a><\/td>.*?Cancelled/s);
    const map = (await ws.jar().get("/destinations")).text;
    const routes = new Set(ws.rows.flights.map((f) => [f.origin, f.destination].sort().join("-")));
    expect([...map.matchAll(/class="tm-map__route/g)].length).toBe(routes.size);
  });
});
