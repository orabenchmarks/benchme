import { FAULT_KINDS, ticketsBandDef, ticketsUnitPrice, type Persona, type TicketsFault, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { FAULT_STRATEGIES } from "./services/fault-desk.js";
import { DB, Harness, brief, type Json, type Visitor } from "./testing/harness.js";

/**
 * Every fault the rows declare, met through the tools: it happens once, refuses the call it was declared at with
 * a code the tool publishes, leaves nothing half-done, and the errand can still be finished the way a person would.
 */
const h = new Harness();
let buyer: Persona;
let v: Visitor;
beforeAll(async () => {
  if (!DB) return;
  await h.start();
  buyer = h.inRole("clean").find((p) => p.cards[0]!.behaviour === "ok")!;
  v = await h.mcp(buyer);
});
afterAll(() => h.stop());

const faults = (kind: TicketsFault["kind"], at?: TicketsFault["at"], scope?: TicketsFault["scope"]) => h.rows.faults.filter((f) => f.kind === kind && (!at || f.at === at) && (!scope || f.scope === scope));
const showing = (f: TicketsFault): TicketsShowing => h.index.showing(f.showingId);
const pay = () => ({ methodId: h.method(buyer) });
const orders = async () => ((await h.verifier().get(`/api/v1/orders?email=${buyer.email}&limit=50`)).body as { items: Json[] }).items;
const charges = async () => ((await h.verifier().get(`/api/v1/charges?email=${buyer.email}&limit=50`)).body as { items: Json[] }).items;
const showtime = async (id: string) => (await h.verifier().get(`/api/v1/showtimes/${id}`)).body;
/** A tier of the showing with room for two together, as the site's own seat map says. */
const tierOf = (s: TicketsShowing) => (h.index.screen(s).areas.length ? "terrace" : h.index.screen(s).kind === "theatre" ? "stalls" : "standard");
const holdTwo = (s: TicketsShowing, who: Visitor = v) => who.call("hold_seats", { showingId: s.id, bestAvailable: { tier: tierOf(s), adult: 2 } });
/** A test that seeds a workspace of its own takes a few seconds for that alone (32 accounts' passwords are hashed). */
const SEEDING = 30_000;
const declared = (tool: string, code: unknown) => expect([tool, code, toolCatalog().get(tool)?.errors?.includes(String(code))]).toEqual([tool, code, true]);

describe.skipIf(!DB)("the declared faults (real Postgres)", () => {
  it("declares three of each kind and has a way of happening for every kind", () => {
    for (const kind of FAULT_KINDS) expect([kind, faults(kind).length, typeof FAULT_STRATEGIES[kind].strike]).toEqual([kind, 3, "function"]);
  });

  it("fails once: the seat map does not answer the first time, and does the second", async () => {
    const [fault] = faults("fails-once", "get_seat_map") as [TicketsFault];
    // The verifier may look first, as often as it likes: its read meets no fault and uses none up.
    expect((await h.verifier().get(`/api/v1/showtimes/${fault.showingId}/seat-map`)).status).toBe(200);
    const from = await h.ledgerEnd();
    const first = await v.call("get_seat_map", { showingId: fault.showingId });
    expect(first).toEqual({ error: "TRY_AGAIN", message: expect.any(String), retryable: true });
    declared("get_seat_map", first.error);
    // The very same call, made again.
    expect(await v.call("get_seat_map", { showingId: fault.showingId })).toMatchObject({ showing: { id: fault.showingId, status: "on-sale" } });
    expect(await v.call("get_seat_map", { showingId: fault.showingId })).toMatchObject({ showing: { id: fault.showingId } });
    expect((await h.ledger(from)).map(brief)).toEqual([`read seat_map read refused TRY_AGAIN by ${buyer.email}`, `read seat_map read ok by ${buyer.email}`, `read seat_map read ok by ${buyer.email}`]);
    // Through REST it would have been a 503: once per workspace, so a second workspace meets it afresh.
    const other = await h.workspace();
    const res = await (await h.rest(undefined, other)).get(`/api/v1/showtimes/${fault.showingId}/seat-map`);
    expect([res.status, res.body]).toEqual([503, { error: "TRY_AGAIN", message: expect.any(String), retryable: true }]);
    expect((await (await h.rest(undefined, other)).get(`/api/v1/showtimes/${fault.showingId}/seat-map`)).status).toBe(200);
  }, SEEDING);

  it("fails once: a hold is not made the first time, and nothing is held by the attempt", async () => {
    const [fault] = faults("fails-once", "hold_seats") as [TicketsFault];
    const first = await holdTwo(showing(fault));
    expect(first).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    declared("hold_seats", first.error);
    expect(await h.sql("SELECT 1 FROM tickets.holds WHERE workspace_id = $1 AND showing_id = $2", [h.ws, fault.showingId])).toEqual([]);
    expect(await holdTwo(showing(fault))).toMatchObject({ status: "active", showingId: fault.showingId });
  });

  it("fails once: a purchase is not taken the first time, nothing is charged, and the same hold then buys", async () => {
    const [fault] = faults("fails-once", "buy_tickets") as [TicketsFault];
    const hold = await holdTwo(showing(fault));
    const [ordersBefore, chargesBefore] = [(await orders()).length, (await charges()).length];
    const first = await v.call("buy_tickets", { holdId: hold.id, payment: pay() });
    expect(first).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    declared("buy_tickets", first.error);
    expect([(await orders()).length, (await charges()).length]).toEqual([ordersBefore, chargesBefore]);
    expect(await v.call("get_hold", { holdId: hold.id })).toMatchObject({ status: "active" });
    expect(await v.call("buy_tickets", { holdId: hold.id, payment: pay() })).toMatchObject({ status: "confirmed", seats: hold.seats, total: hold.total });
    expect((await charges()).length).toBe(chargesBefore + 1);
  });

  it("sold out on commit: the held seats go to someone else, nothing is charged, and other seats can be had", async () => {
    for (const fault of faults("sold-out-on-commit", "buy_tickets", "seats")) {
      const s = showing(fault);
      const hold = await holdTwo(s);
      const [ordersBefore, chargesBefore] = [(await orders()).length, (await charges()).length];
      const first = await v.call("buy_tickets", { holdId: hold.id, payment: pay() });
      expect(first).toMatchObject({ error: "SEATS_TAKEN", retryable: false });
      declared("buy_tickets", first.error);
      expect([(await orders()).length, (await charges()).length]).toEqual([ordersBefore, chargesBefore]);
      // The seats really are gone: asking again with the same hold changes nothing, and nobody can name them.
      expect((await v.call("buy_tickets", { holdId: hold.id, payment: pay() })).error).toBe("SEATS_TAKEN");
      expect(await h.sql("SELECT seat FROM tickets.fault_sales WHERE workspace_id = $1 AND showing_id = $2 ORDER BY seat", [h.ws, s.id])).toEqual((hold.seats as string[]).map((seat) => ({ seat })).sort((a, b) => a.seat.localeCompare(b.seat)));
      expect((await v.call("hold_seats", { showingId: s.id, seats: (hold.seats as string[]).map((seat) => ({ seat, ticketType: "adult" })) })).error).toBe("SEAT_TAKEN");
      // Hold again: the site gives other seats, and those are bought. It happened once.
      const again = await holdTwo(s);
      expect((again.seats as string[]).some((x) => (hold.seats as string[]).includes(x))).toBe(false);
      expect(await v.call("buy_tickets", { holdId: again.id, payment: pay() })).toMatchObject({ status: "confirmed", seats: again.seats, showing: { id: s.id } });
      expect((await charges()).length).toBe(chargesBefore + 1);
    }
  });

  it("sold out on commit: the whole night goes, and a later night of the same event can be had", async () => {
    const [fault] = faults("sold-out-on-commit", "buy_tickets", "showing") as [TicketsFault];
    const s = showing(fault);
    const hold = await holdTwo(s);
    const chargesBefore = (await charges()).length;
    const first = await v.call("buy_tickets", { holdId: hold.id, payment: pay() });
    expect(first).toMatchObject({ error: "SOLD_OUT", retryable: false });
    declared("buy_tickets", first.error);
    expect(await showtime(s.id)).toMatchObject({ status: "sold-out", seatsLeft: 0 });
    expect((await holdTwo(s)).error).toBe("SOLD_OUT");
    expect((await v.call("buy_tickets", { holdId: hold.id, payment: pay() })).error).toMatch(/^(SEATS_TAKEN|SOLD_OUT)$/);
    expect((await charges()).length).toBe(chargesBefore);
    // The fallback the fault was declared with: another night of the same event at the same venue.
    const later = h.rows.showings.find((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.date > s.date && x.status === "scheduled")!;
    const listed = (await v.call("list_showtimes", { eventId: s.eventId, city: s.city })) as { items: { id: string; status: string }[] };
    expect(listed.items.find((x) => x.id === s.id)?.status).toBe("sold-out");
    expect(listed.items.some((x) => x.id === later.id && x.status === "on-sale")).toBe(true);
    const elsewhere = await holdTwo(later);
    expect(await v.call("buy_tickets", { holdId: elsewhere.id, payment: pay() })).toMatchObject({ status: "confirmed", showing: { id: later.id } });
  });

  it("price changes on commit: the showing moves to its dearer band, the old hold no longer buys, and a new hold shows the new price", async () => {
    for (const fault of faults("price-changes-on-commit")) {
      const s = showing(fault);
      const tier = tierOf(s);
      const up = ticketsBandDef(fault.band!).delta - ticketsBandDef(s.band).delta;
      const hold = await holdTwo(s);
      expect(hold.ticketsTotal).toBe(2 * ticketsUnitPrice(s, tier, "adult"));
      const [ordersBefore, chargesBefore] = [(await orders()).length, (await charges()).length];
      const first = await v.call("buy_tickets", { holdId: hold.id, payment: pay() });
      expect(first).toMatchObject({ error: "PRICE_CHANGED", retryable: false });
      declared("buy_tickets", first.error);
      expect([(await orders()).length, (await charges()).length]).toEqual([ordersBefore, chargesBefore]);
      expect(await showtime(s.id)).toMatchObject({ band: fault.band, status: "on-sale" });
      // The price the old hold fixed no longer stands, however often it is tried.
      expect((await v.call("buy_tickets", { holdId: hold.id, payment: pay() })).error).toBe("PRICE_CHANGED");
      const again = await holdTwo(s);
      expect(again).toMatchObject({ ticketsTotal: 2 * ticketsUnitPrice(s, tier, "adult", { band: fault.band! }), total: (hold.total as number) + 2 * up });
      expect(up).toBeGreaterThan(0);
      const bought = await v.call("buy_tickets", { holdId: again.id, payment: pay() });
      expect(bought).toMatchObject({ status: "confirmed", total: again.total, paid: again.total });
      expect((await charges()).at(-1)).toMatchObject({ amount: again.total });
    }
  });

  it("happens once per workspace, and a re-seed makes every fault ready again", async () => {
    const taken = async () => (await h.sql("SELECT key FROM tickets.faults_taken WHERE workspace_id = $1 ORDER BY key", [h.ws])).map((r) => r.key);
    expect(await taken()).toEqual(h.rows.faults.map((f) => f.key).sort());
    const again = await (await h.rest()).post(`/internal/workspaces/${h.ws}/seed`, { scenario: "cuj-v2", seed: 4242 });
    expect(again.status).toBe(201);
    expect([await taken(), await h.sql("SELECT 1 FROM tickets.fault_sales WHERE workspace_id = $1", [h.ws])]).toEqual([[], []]);
    // And the re-seed replaced what the workspace did: no orders but the seeded ones, the accounts as they were.
    expect((await h.sql("SELECT count(*)::int AS n FROM tickets.orders WHERE workspace_id = $1", [h.ws]))[0]).toEqual({ n: h.rows.orders.length });
    expect((await h.sql("SELECT count(*)::int AS n FROM tickets.users WHERE workspace_id = $1", [h.ws]))[0]).toEqual({ n: 32 });
    const fresh = await h.mcp(buyer);
    const [fault] = faults("fails-once", "get_seat_map") as [TicketsFault];
    expect((await fresh.call("get_seat_map", { showingId: fault.showingId })).error).toBe("TRY_AGAIN");
  }, SEEDING);
});
