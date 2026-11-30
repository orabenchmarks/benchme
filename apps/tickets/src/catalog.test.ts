import { CUJ2_NOW, TICKETS_AGE_RULE_DEFS, ticketsGrid, ticketsHasStarted, ticketsOccupancyOf, ticketsSeatStatus, ticketsSeatingOf, ticketsSoldOutWithLater, ticketsUnitPrice, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB, Harness, brief, type Json, type Visitor } from "./testing/harness.js";
import { ranges } from "./services/views.js";

/** What is on, as every door reads it: the seeded rows, searched, listed in pages, and drawn as compact seat maps. */
const h = new Harness();
let anyone: Visitor;
let tools: Visitor;
beforeAll(async () => {
  if (!DB) return;
  await h.start();
  [anyone, tools] = [await h.rest(), await h.mcp()];
});
afterAll(() => h.stop());

type Listed<T = Json> = { items: T[]; nextCursor: string | null };
const get = async <T = Json>(path: string) => (await anyone.get(path)).body as T;
/** Every page of a list, followed to its end. */
async function all<T = Json>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let cursor: string | null = "", pages = 0; cursor !== null && pages < 60; pages++) {
    const page: Listed<T> = await get(`${path}${path.includes("?") ? "&" : "?"}limit=50${cursor ? `&cursor=${cursor}` : ""}`);
    out.push(...page.items);
    cursor = page.nextCursor;
  }
  return out;
}
const upcoming = () => h.rows.showings.filter((s) => !ticketsHasStarted(s));

describe.skipIf(!DB)("what is on (real Postgres)", () => {
  it("serves venues and events as the generator made them, with what a detail page states", async () => {
    const venue = h.rows.venues.find((v) => v.kind === "live" && !v.access.lift)!;
    expect(await get(`/api/v1/venues/${venue.id}`)).toEqual(venue);
    expect((await all<{ id: string }>("/api/v1/venues")).map((v) => v.id)).toEqual(h.rows.venues.map((v) => v.id));
    expect((await all<{ city: string; kind: string }>("/api/v1/venues?city=ostrand&kind=cinema")).map((v) => `${v.city} ${v.kind}`)).toEqual(["Ostrand cinema", "Ostrand cinema"]);
    const film = h.rows.events.find((e) => e.ageRule === "15")!;
    const detail = await get<Json>(`/api/v1/events/${film.id}`);
    expect(detail).toMatchObject({ ...film, ageLabel: "15", ageStatement: TICKETS_AGE_RULE_DEFS["15"].statement });
    // A 15 sells no child ticket and no family bundle, and a student is told what to bring.
    expect((detail.ticketTypeDetails as { type: string; atTheDoor: string | null }[]).map((t) => t.type)).toEqual(["adult", "student", "senior"]);
    expect((detail.ticketTypeDetails as { type: string; atTheDoor: string | null }[])[1]!.atTheDoor).toMatch(/student card/);
    const where = upcoming().filter((s) => s.eventId === film.id && s.status !== "cancelled");
    expect((detail.venues as { showings: number }[]).reduce((n, v) => n + v.showings, 0)).toBe(where.length);
    expect((await anyone.get("/api/v1/events/no-such-film")).status).toBe(404);
  });

  it("lists events in pages of twelve, never everything, and refuses a cursor it did not give", async () => {
    const first = await get<Listed<{ id: string }>>("/api/v1/events");
    expect([first.items.length, typeof first.nextCursor]).toEqual([12, "string"]);
    const everything = await all<{ id: string; showings: number }>("/api/v1/events");
    const on = new Set(upcoming().filter((s) => s.status !== "cancelled").map((s) => s.eventId));
    expect(everything.map((e) => e.id).sort()).toEqual([...on].sort());
    expect(everything.length).toBeGreaterThan(50);
    expect((await anyone.get("/api/v1/events?limit=51")).status).toBe(400);
    expect((await anyone.get("/api/v1/events?cursor=nonsense")).body).toMatchObject({ error: "BAD_CURSOR", retryable: false });
    // The tools list the same pages.
    expect(await tools.call("search_events", {})).toEqual(first);
  });

  it("searches by words, kind, city, day, genre and accessible showings, and sorts by price", async () => {
    const play = h.rows.events.find((e) => e.kind === "theatre")!;
    const word = play.title.split(/[\s:]+/).find((w) => w.length > 5)!;
    expect((await all<{ id: string }>(`/api/v1/events?query=${encodeURIComponent(word)}`)).map((e) => e.id)).toContain(play.id);
    for (const e of await all<{ kind: string }>("/api/v1/events?kind=comedy")) expect(e.kind).toBe("comedy");
    // One city on one day: exactly the events with a showing there then, each counted once.
    const day = upcoming().find((s) => s.format === "live")!;
    const found = await all<{ id: string; cities: string[]; showings: number }>(`/api/v1/events?city=${day.city}&date=${day.date}`);
    const expected = upcoming().filter((s) => s.city === day.city && s.date === day.date && s.status !== "cancelled");
    expect(found.map((e) => e.id).sort()).toEqual([...new Set(expected.map((s) => s.eventId))].sort());
    expect(found.every((e) => e.cities.length === 1 && e.cities[0] === day.city)).toBe(true);
    expect(found.reduce((n, e) => n + e.showings, 0)).toBe(expected.length);
    const relaxed = await all<{ id: string }>(`/api/v1/events?access=relaxed&city=${day.city}`);
    expect(relaxed.map((e) => e.id).sort()).toEqual([...new Set(upcoming().filter((s) => s.city === day.city && s.access.includes("relaxed") && s.status !== "cancelled").map((s) => s.eventId))].sort());
    const byPrice = (await all<{ fromPrice: number }>("/api/v1/events?kind=film&sort=price-low")).map((e) => e.fromPrice);
    expect(byPrice).toEqual([...byPrice].sort((a, b) => a - b));
    expect((await all<{ genre: string }>("/api/v1/events?genre=Horror")).map((e) => e.genre)).toEqual(Array(5).fill("horror"));
  });

  it("lists showtimes of an event, a city or a venue, and asks which when given none", async () => {
    expect((await anyone.get("/api/v1/showtimes")).body).toMatchObject({ error: "BAD_REQUEST" });
    expect(await tools.call("list_showtimes", {})).toMatchObject({ error: "BAD_REQUEST", retryable: false });
    const film = h.rows.events.find((e) => e.kind === "film" && upcoming().filter((s) => s.eventId === e.id).length > 60)!;
    const city = upcoming().find((s) => s.eventId === film.id)!.city;
    const want = upcoming().filter((s) => s.eventId === film.id && s.city === city);
    const got = await all<{ id: string; date: string; time: string }>(`/api/v1/showtimes?eventId=${film.id}&city=${city}`);
    expect(got.map((s) => s.id)).toEqual(want.map((s) => s.id));
    // More than a page of them: a film's month in one city has to be paged or narrowed.
    expect(want.length).toBeGreaterThan(12);
    const oneDay = await all<{ id: string }>(`/api/v1/showtimes?eventId=${film.id}&city=${city}&date=${want[0]!.date}&format=2d`);
    expect(oneDay.map((s) => s.id)).toEqual(want.filter((s) => s.date === want[0]!.date && s.format === "2d").map((s) => s.id));
    const week = await all<{ date: string }>(`/api/v1/showtimes?venueId=${want[0]!.venueId}&dateFrom=2027-03-05&dateTo=2027-03-06`);
    expect([...new Set(week.map((s) => s.date))]).toEqual(["2027-03-05", "2027-03-06"]);
    const cheapest = (await get<Listed<{ adultFrom: number }>>(`/api/v1/showtimes?eventId=${film.id}&city=${city}&sort=price-low`)).items.map((s) => s.adultFrom);
    expect(cheapest).toEqual([...cheapest].sort((a, b) => a - b));
  });

  it("says of each showtime what it costs, what is left, and whether it is on, sold out, cancelled or moved", async () => {
    const showtime = (s: TicketsShowing) => get<Json>(`/api/v1/showtimes/${s.id}`);
    const plain = upcoming().find((s) => s.band === "matinee" && s.status === "scheduled" && s.sold.length < 20)!;
    expect(await showtime(plain)).toMatchObject({ id: plain.id, status: "on-sale", band: "matinee", bandLabel: "Matinee", adultFrom: ticketsUnitPrice(plain, "standard", "adult"), memberFrom: null, change: null, venue: { city: plain.city }, doorsTime: plain.doorsTime });
    const night = upcoming().find((s) => s.memberSaving !== null)!;
    expect(await showtime(night)).toMatchObject({ adultFrom: night.prices.standard, memberFrom: night.prices.standard! - 4 });
    const full = h.index.showing(ticketsSoldOutWithLater(h.rows)[0]!.showingId);
    expect(await showtime(full)).toMatchObject({ status: "sold-out", seatsLeft: 0 });
    const cancelled = upcoming().find((s) => s.status === "cancelled")!;
    expect(await showtime(cancelled)).toMatchObject({ status: "cancelled", seatsLeft: 0, change: { kind: "cancelled", reason: expect.any(String) } });
    const moved = upcoming().find((s) => s.status === "rescheduled")!;
    expect(await showtime(moved)).toMatchObject({ status: "on-sale", date: moved.date, change: { kind: "rescheduled", from: moved.change!.from } });
    // A cancelled showing stays in a listing, marked; an event's search does not count it.
    const listed = await all<{ id: string; status: string }>(`/api/v1/showtimes?eventId=${cancelled.eventId}&city=${cancelled.city}&date=${cancelled.date}`);
    expect(listed.find((s) => s.id === cancelled.id)?.status).toBe("cancelled");
  });

  it("draws a seat map compactly: a string a row, seat numbers as ranges, prices by tier", async () => {
    const s = upcoming().find((x) => h.index.screen(x).kind === "large" && x.sold.length > 60 && x.status === "scheduled" && !h.rows.faults.some((f) => f.showingId === x.id))!;
    const res = await anyone.get(`/api/v1/showtimes/${s.id}/seat-map`);
    const map = res.body as { rows: { row: string; layout: string; free: string; taken: string; kept: string }[]; tiers: Json[]; legend: Json; wheelchairSpaces: Json[]; extras: { code: string }[]; bookingFee: Json; flexSupplement: number };
    const screen = h.index.screen(s);
    const grid = ticketsGrid(screen);
    const seating = ticketsSeatingOf(screen, s, ticketsOccupancyOf(h.index, s.id));
    expect(map.rows.map((r) => r.layout)).toEqual(screen.rows.map((r) => r.seats));
    for (const [i, row] of map.rows.entries()) {
      const numbers = (status: string) => ranges(grid.rows[i]!.filter((seat) => ticketsSeatStatus(seat, seating) === status).map((seat) => seat.n));
      expect([row.row, row.free, row.taken, row.kept]).toEqual([row.row, numbers("free"), numbers("sold"), numbers("access")]);
    }
    // 240 seats in a few kilobytes: nothing like an object a seat.
    expect(JSON.stringify(map).length).toBeLessThan(6000);
    expect(map.tiers).toEqual([
      expect.objectContaining({ tier: "standard", prices: { adult: ticketsUnitPrice(s, "standard", "adult"), child: ticketsUnitPrice(s, "standard", "child"), student: ticketsUnitPrice(s, "standard", "student"), senior: ticketsUnitPrice(s, "standard", "senior"), family: ticketsUnitPrice(s, "standard", "family") } }),
      expect.objectContaining({ tier: "premium", prices: expect.objectContaining({ adult: ticketsUnitPrice(s, "premium", "adult") }) }),
      expect.objectContaining({ tier: "recliner" }),
    ].map((t, i) => (TICKETS_AGE_RULE_DEFS[h.index.event(s.eventId).ageRule].children === "not-sold" && i === 0 ? expect.objectContaining({ tier: "standard" }) : t)));
    expect(map.legend).toMatchObject({ s: "Standard seat", w: "Wheelchair space", _: "Aisle" });
    expect(map.wheelchairSpaces).toEqual([{ space: "A1", companion: "A2", status: "access" }, { space: "A20", companion: "A19", status: "access" }, { space: "F1", companion: "F2", status: "access" }]);
    expect([map.bookingFee, map.flexSupplement]).toEqual([{ perTicket: 1.5, cap: 6 }, 2]);
    expect(map.extras.map((e) => e.code)).toEqual(h.index.venue(s.venueId).extras);
    expect(await tools.call("get_seat_map", { showingId: s.id })).toEqual(res.body);
  });

  it("draws a hall with its standing floor, and offers no flexible fare for a live night", async () => {
    const s = upcoming().find((x) => h.index.screen(x).areas.length > 0 && x.status === "scheduled" && (x.areaSold.floor ?? 0) < 250 && !h.rows.faults.some((f) => f.showingId === x.id))!;
    const map = await get<{ areas: Json[]; tiers: { tier: string; onRequest: boolean }[]; flexSupplement: number | null; bookingFee: Json }>(`/api/v1/showtimes/${s.id}/seat-map`);
    const floor = h.index.screen(s).areas[0]!;
    expect(map.areas).toEqual([{ code: "floor", name: "Standing floor", tier: "standing", capacity: floor.capacity, free: floor.capacity - s.areaSold.floor! }]);
    expect(map.tiers.map((t) => [t.tier, t.onRequest])).toEqual([["restricted", true], ["standing", false], ["terrace", false]]);
    expect([map.flexSupplement, map.bookingFee]).toEqual([null, { perTicket: 2.75, cap: 11 }]);
  });

  it("serves the help pages the policies are stated on, by slug", async () => {
    expect((await all<{ slug: string }>("/api/v1/help")).map((t) => t.slug)).toEqual(h.rows.help.map((t) => t.slug));
    expect(await get("/api/v1/help/refunds-and-exchanges")).toEqual(h.rows.help[0]);
    expect(await tools.call("get_help_topic", { slug: "age-ratings" })).toEqual(h.rows.help.find((t) => t.slug === "age-ratings"));
    expect(await tools.call("get_help_topic", { slug: "prices" })).toMatchObject({ error: "NOT_FOUND" });
  });

  it("records a read of one thing with its door, and no list, no search, and nothing the verifier looks at", async () => {
    const from = await h.ledgerEnd();
    const s = upcoming().find((x) => x.status === "scheduled" && !h.rows.faults.some((f) => f.showingId === x.id))!;
    await anyone.get("/api/v1/events?kind=film");
    await anyone.get(`/api/v1/showtimes?city=${s.city}`);
    await anyone.get(`/api/v1/events/${s.eventId}`);
    await tools.call("get_seat_map", { showingId: s.id });
    await tools.call("get_venue", { venueId: s.venueId });
    await anyone.get("/api/v1/showtimes/sh-00000");
    await h.verifier().get(`/api/v1/showtimes/${s.id}/seat-map`);
    const entries = await h.ledger(from);
    expect(entries.map((e) => `${brief(e)} via ${e.door} (${e.entity.id})`)).toEqual([
      `read event read ok by nobody via rest (${s.eventId})`,
      `read seat_map read ok by nobody via mcp (${s.id})`,
      `read venue read ok by nobody via mcp (${s.venueId})`,
      "read showtime read refused NOT_FOUND by nobody via rest (sh-00000)",
    ]);
    expect(CUJ2_NOW).toBe("2027-03-01T09:00:00Z");
  });
});
