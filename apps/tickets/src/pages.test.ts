import { TICKETS_AGE_RULE_DEFS, type Persona, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_KINDS, toolCatalog } from "./mcp/tools.js";
import type { SeatMapView } from "./services/views.js";
import { DB, Harness, type Jar } from "./testing/harness.js";

/**
 * The pages themselves: each kind of page registers exactly its kind's tools through WebMCP; the seat map draws every
 * seat of a screen once, in the state the seat map every door reads gives it; the seats page says a refusal in the
 * buyer's words and holds nothing; and the two reads the pages added to the catalogue are the same figures as the
 * seat map's and leave nothing in the ledger.
 */
const h = new Harness();
beforeAll(async () => {
  if (DB) await h.start();
});
afterAll(() => h.stop());

const seatMapOf = async (id: string): Promise<SeatMapView> => (await h.verifier().get(`/api/v1/showtimes/${id}/seat-map`)).body as unknown as SeatMapView;
const numbers = (ranges: string): Set<number> => new Set(ranges.split(",").filter(Boolean).flatMap((r) => {
  const [a, b] = r.split("-").map(Number) as [number, number | undefined];
  return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
}));

/** Every seat of a map with the state the page must draw it in, worked out here from the view alone. */
function expectedSeats(map: SeatMapView): Map<string, "free" | "taken" | "kept" | "blocked"> {
  const out = new Map<string, "free" | "taken" | "kept" | "blocked">();
  for (const r of map.rows) {
    const [free, taken, kept] = [numbers(r.free), numbers(r.taken), numbers(r.kept)];
    let n = 0;
    for (const code of r.layout) {
      if (code === "_") continue;
      n += 1;
      out.set(`${r.row}${n}`, code === "x" ? "blocked" : taken.has(n) ? "taken" : kept.has(n) ? "kept" : free.has(n) ? "free" : "taken");
    }
  }
  return out;
}

/** The seats a page drew: each `data-seat` with the state its class names, in the order drawn. */
function drawnSeats(html: string): { label: string; state: string; checkbox: boolean }[] {
  return [...html.matchAll(/<(label|span) class="tk-seat [^"]*\bis-(free|taken|kept|blocked)"[^>]*data-seat="([A-Z]+\d+)"[^>]*>(.*?)<\/\1>/g)].map((m) => ({ label: m[3] as string, state: m[2] as string, checkbox: (m[4] as string).includes('type="checkbox"') }));
}

const prefix = () => `/w/${h.ws}/tickets`;
const holdIdOf = (location: string | null) => /\/holds\/(h_[0-9a-f]+)$/.exec(location ?? "")?.[1] as string;

describe.skipIf(!DB)("Orrowen's pages (real Postgres)", () => {
  it("register through WebMCP exactly the tools of their kind, and the site-wide ones, on every kind of page", async () => {
    const registry = toolCatalog();
    const siteWide = registry.forPage("auth").map((t) => t.name);
    // A persona with an order that can still be exchanged: its exchange page is the order's own kind of page.
    const owners = h.personas.filter((p) => h.rows.personaRoles[p.id] === "upcoming-film" || h.rows.personaRoles[p.id] === "upcoming-flexible");
    let owner = owners[0] as Persona;
    let order = { id: "" };
    for (const p of owners) {
      const items = ((await h.verifier().get(`/api/v1/orders?email=${encodeURIComponent(p.email)}`)).body as { items: { id: string; terms: { canExchange: boolean } }[] }).items;
      const found = items.find((o) => o.terms.canExchange);
      if (found) [owner, order] = [p, found];
      if (found) break;
    }
    expect(order.id).toMatch(/^OR-6/);
    const showing = h.quiet("film");
    const jar = await h.jar().signIn(owner);
    const held = await jar.post(`/showtimes/${showing.id}/seats`, { how: "best", adult: "1" });
    expect(held.status).toBe(303);
    const holdId = holdIdOf(held.location);
    const pages: [kind: string, path: string][] = [
      ["home", "/"],
      ["listing", "/whats-on"],
      ["listing", "/whats-on?kind=live&city=Velmora"],
      ["event", `/events/${showing.eventId}`],
      ["venue", "/venues"],
      ["venue", `/venues/${showing.venueId}`],
      ["seats", `/showtimes/${showing.id}/seats`],
      ["review", `/holds/${holdId}`],
      ["payment", `/holds/${holdId}/pay`],
      ["order", `/orders/${order.id}`],
      ["order", `/orders/${order.id}/exchange`],
      ["order", `/orders/${order.id}/confirmed`],
      ["account", "/account/orders"],
      ["account", "/account/membership"],
      ["account", "/account"],
      ["account", "/account/payment-methods"],
      ["help", "/help"],
      ["help", "/help/seating"],
      ["help", "/reel-club"],
      ["help", "/no-such-page"],
      ["auth", "/login"],
    ];
    for (const [kind, path] of pages) {
      const bridge = await jar.bridge(path);
      expect([path, bridge.tools]).toEqual([path, registry.forPage(kind).map((t) => t.name)]);
      for (const name of siteWide) expect([path, name, bridge.tools.includes(name)]).toEqual([path, name, true]);
    }
    // Every kind the tools name has a page here, and the money tools are only where money is taken.
    expect([...new Set(pages.map(([k]) => k))].filter((k) => k !== "auth").sort()).toEqual([...PAGE_KINDS].sort());
    expect((await jar.bridge("/")).tools).not.toContain("buy_tickets");
    expect((await jar.bridge(`/showtimes/${showing.id}/seats`)).tools).not.toContain("buy_tickets");
    expect((await jar.bridge(`/holds/${holdId}/pay`)).tools).toEqual(expect.arrayContaining(["buy_tickets", "exchange_tickets"]));
  });

  it("send a visitor who is not signed in to sign in, and back to the page they were on", async () => {
    const jar = h.jar();
    const showing = h.quiet("film");
    const row = (await seatMapOf(showing.id)).rows.find((r) => numbers(r.free).has(5) && numbers(r.free).has(6))!;
    const [a, b] = [`${row.row}5`, `${row.row}6`];
    const posted = await jar.post(`/showtimes/${showing.id}/seats`, { how: "pick", seat: [a, b], adult: "2" });
    expect(posted.status).toBe(303);
    const login = new URL(posted.location as string, "http://x");
    expect(login.pathname).toBe(`${prefix()}/login`);
    const next = login.searchParams.get("next") as string;
    expect(next).toMatch(new RegExp(`^/showtimes/${showing.id}/seats\\?`));
    // The seats page it comes back to has the seats and the tickets chosen.
    const back = await jar.get(next);
    for (const seat of [a, b]) expect(back.text).toContain(`value="${seat}" checked`);
    expect(back.text).toMatch(/name="adult"[^>]*value="2"/);
    for (const path of ["/account/orders", "/account", "/account/membership", "/orders/OR-60001"]) expect([path, (await jar.get(path)).status]).toEqual([path, 302]);
  });

  it("draw every seat of a cinema screen once, in the state its seat map gives it, recliners in pairs and the tiers priced", async () => {
    const showing = h.quiet("film", (s) => s.format === "large");
    // Someone else holds two seats first: the page must show them taken.
    const [other] = h.inRole("clean") as [Persona];
    const hold = await (await h.rest(other)).post("/api/v1/holds", { showingId: showing.id, bestAvailable: { adult: 2 } });
    expect(hold.status).toBe(201);
    const map = await seatMapOf(showing.id);
    const page = await (await h.jar()).get(`/showtimes/${showing.id}/seats`);
    const drawn = drawnSeats(page.text);
    const expected = expectedSeats(map);
    expect(drawn.length).toBe(expected.size);
    expect(new Set(drawn.map((s) => s.label)).size).toBe(drawn.length);
    for (const s of drawn) expect([s.label, s.state, s.checkbox]).toEqual([s.label, expected.get(s.label), s.state === "free" || s.state === "kept"]);
    for (const seat of (hold.body as { seats: string[] }).seats) expect(drawn.find((s) => s.label === seat)?.state).toBe("taken");
    // The marks are all there: wheelchair spaces and companion seats kept for their users, recliners drawn as pairs.
    expect(drawn.some((s) => s.state === "kept")).toBe(true);
    const recliners = map.rows.filter((r) => r.layout.includes("r")).reduce((n, r) => n + (r.layout.match(/r/g) ?? []).length, 0);
    expect((page.text.match(/<span class="tk-pair">/g) ?? []).length).toBe(Math.floor(recliners / 2));
    // The legend prices each tier at this showing's adult price.
    for (const t of map.tiers) expect(page.text).toContain(`$${(t.prices.adult as number).toFixed(2)}`);
  });

  it("draw a live hall's standing floor with the places left, and its terrace seat by seat", async () => {
    const showing = h.quiet("live", (s) => h.index.venue(s.venueId).screens.some((x) => x.areas.length > 0));
    const map = await seatMapOf(showing.id);
    const page = await (await h.jar()).get(`/showtimes/${showing.id}/seats`);
    const area = map.areas[0] as SeatMapView["areas"][number];
    expect(page.text).toContain(`${area.free.toLocaleString("en-US")} of ${area.capacity.toLocaleString("en-US")} places left`);
    const drawn = drawnSeats(page.text);
    expect(drawn.length).toBe(expectedSeats(map).size);
    for (const s of drawn) expect([s.label, s.state]).toEqual([s.label, expectedSeats(map).get(s.label)]);
  });

  /** A buyer's selection the rules refuse: the page says why in plain words, keeps the choice, and holds nothing. */
  async function refused(jar: Jar, showing: TicketsShowing, form: Record<string, string | string[]>, title: string, words: RegExp) {
    const res = await jar.post(`/showtimes/${showing.id}/seats`, form);
    expect([res.status, res.text.includes(title), words.test(res.text)]).toEqual([422, true, true]);
    return res;
  }

  it("say why a selection is refused, in the buyer's words, and hold nothing", async () => {
    const [buyer] = h.inRole("clean").slice(-1) as [Persona];
    const jar = await h.jar().signIn(buyer);
    const from = await h.ledgerEnd();
    const cinema = h.quiet("film", (s) => s.format === "large");
    const map = await seatMapOf(cinema.id);
    const recliners = map.rows.find((r) => r.layout.startsWith("rrrr"))!;
    const freeRecliners = numbers(recliners.free);
    expect(freeRecliners.has(1) && freeRecliners.has(2)).toBe(true);
    await refused(jar, cinema, { how: "pick", seat: `${recliners.row}1`, adult: "1" }, "Recliners are sold in pairs", /half of a recliner pair, sold together with/);
    const rowA = map.rows[0]!;
    const companion = [...rowA.layout.replace(/_/g, "")].indexOf("c") + 1;
    await refused(jar, cinema, { how: "pick", seat: `${rowA.row}${companion}`, adult: "1" }, "That is a companion seat", /companion seat of wheelchair space/);
    // A seat two along from a taken one leaves the one between them alone.
    const gap = map.rows.flatMap((r) => {
      const [taken, free] = [numbers(r.taken), numbers(r.free)];
      const cells = [...r.layout];
      const pos = (n: number) => { let k = 0; return cells.findIndex((c) => c !== "_" && ++k === n); };
      return [...taken].filter((t) => free.has(t + 1) && free.has(t + 2) && pos(t + 2) - pos(t) === 2).map((t) => `${r.row}${t + 2}`);
    })[0];
    expect(gap).toBeDefined();
    await refused(jar, cinema, { how: "pick", seat: gap as string, adult: "1" }, "Please don&#39;t leave a single empty seat", /empty on its own between taken seats/);
    const adultsOnly = h.quiet("film", (s) => h.index.event(s.eventId).ageRule === "18");
    const title = h.index.event(adultsOnly.eventId).title;
    const res = await refused(jar, adultsOnly, { how: "best", adult: "1", child: "1" }, "Child tickets can&#39;t be sold for this", new RegExp(TICKETS_AGE_RULE_DEFS["18"].statement.slice(0, 30)));
    expect(res.text).toContain(title.replace(/'/g, "&#39;"));
    // The choice is kept: the adult ticket comes back as it was sent (child tickets are not offered for this film at all).
    expect(res.text).toMatch(/name="adult"[^>]*value="1"/);
    expect(res.text).not.toMatch(/name="child"/);
    const writes = (await h.ledger(from)).filter((e) => e.kind === "write" && e.actor === buyer.email);
    expect(writes.map((e) => [e.action, e.outcome])).toEqual([["hold", "refused"], ["hold", "refused"], ["hold", "refused"], ["hold", "refused"]]);
  });

  it("narrow what's on to one venue, a filter of the pages alone: no door's published input takes it", async () => {
    const venue = h.rows.venues.find((v) => v.kind === "live") as (typeof h.rows.venues)[number];
    const showtimes: { eventId: string; status: string }[] = [];
    let cursor: string | null | undefined;
    do {
      const page = (await h.verifier().get(`/api/v1/showtimes?venueId=${venue.id}&limit=50${cursor ? `&cursor=${cursor}` : ""}`)).body as { items: { eventId: string; status: string }[]; nextCursor: string | null };
      showtimes.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    const expected = [...new Set(showtimes.filter((s) => s.status !== "cancelled").map((s) => s.eventId))].sort();
    const listed = await (await h.jar()).get(`/whats-on?venue=${venue.id}`);
    expect([...listed.text.matchAll(/<article class="tk-row" data-id="([a-z0-9-]+)"/g)].map((m) => m[1]).sort()).toEqual(expected);
    // REST's search is as it was: a venue it is not told of narrows nothing.
    const all = ((await h.verifier().get("/api/v1/events?limit=50")).body as { items: { id: string }[] }).items.map((e) => e.id);
    const asked = ((await h.verifier().get(`/api/v1/events?limit=50&venueId=${venue.id}`)).body as { items: { id: string }[] }).items.map((e) => e.id);
    expect(asked).toEqual(all);
  });

  it("show a live event's nights with each area's price as the seat map gives it, and record no read of a seat map for it", async () => {
    const showing = h.quiet("live", (s) => s.memberSaving === null);
    const from = await h.ledgerEnd();
    const page = await (await h.jar()).get(`/events/${showing.eventId}`);
    expect(page.status).toBe(200);
    const map = await seatMapOf(showing.id);
    for (const t of map.tiers.filter((x) => x.free > 0)) expect(page.text).toContain(`<span>${t.name}${t.onRequest ? " (on request)" : ""}</span><strong>$${(t.prices.adult as number).toFixed(2)}</strong>`);
    // The page read the event; the price lists and the posters' events are lists, and are not recorded.
    const reads = (await h.ledger(from)).filter((e) => e.door === "page").map((e) => `${e.kind} ${e.entity.type}`);
    expect(reads).toEqual(["read event"]);
    const home = await h.ledgerEnd();
    expect((await (await h.jar()).get("/")).status).toBe(200);
    expect((await h.ledger(home)).filter((e) => e.door === "page")).toEqual([]);
  });
});
