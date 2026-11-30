import { TICKETS_POLICY, ticketsContextOf, ticketsHoldQuote, ticketsIsHoldQuote, ticketsUnitPrice, type Persona, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { DB, Harness, brief, type Json, type Visitor } from "./testing/harness.js";

/** Holds and purchases through the doors: what a hold takes and for how long, who may do what, and what a refused payment leaves behind. */
const h = new Harness();
let clean: Persona[];
beforeAll(async () => {
  if (!DB) return;
  await h.start();
  clean = h.inRole("clean");
});
afterAll(() => h.stop());

const good = () => clean.filter((p) => p.cards[0]!.behaviour === "ok");
/** The best seats for a party as the rules give them from the seeded rows: seats a test can then name. */
const best = (s: TicketsShowing, count: number, tier = "standard"): string[] => {
  const q = ticketsHoldQuote(ticketsContextOf(h.index, s.id), { best: { tier, tickets: { adult: count } } });
  if (!ticketsIsHoldQuote(q)) throw new Error(q.code);
  return q.seats;
};
const named = (seats: string[], ticketType = "adult") => seats.map((seat) => ({ seat, ticketType }));
const orders = async (p: Persona) => ((await h.verifier().get(`/api/v1/orders?email=${p.email}&limit=50`)).body as { items: Json[] }).items;
const charges = async (p: Persona) => ((await h.verifier().get(`/api/v1/charges?email=${p.email}&limit=50`)).body as { items: Json[] }).items;
const takenAt = async (s: TicketsShowing, row: string) => ((await h.verifier().get(`/api/v1/showtimes/${s.id}/seat-map`)).body as { rows: { row: string; taken: string }[] }).rows.find((r) => r.row === row)!.taken;
/** A refusal's code is one the tool publishes: a caller is never refused with a reason its definition does not list. */
const declared = (tool: string, code: unknown) => expect([tool, code, toolCatalog().get(tool)?.errors?.includes(String(code))]).toEqual([tool, code, true]);

describe.skipIf(!DB)("the box office (real Postgres)", () => {
  it("a hold fixes the places and their price, and takes the seats from everyone else until it is replaced", async () => {
    const [ana, ben] = good() as [Persona, Persona];
    const [a, b] = [await h.mcp(ana), await h.mcp(ben)];
    const s = h.quiet("film", (x) => x.band === "standard");
    const seats = best(s, 2);
    const from = await h.ledgerEnd();
    const hold = await a.call("hold_seats", { showingId: s.id, seats: named(seats) });
    const adult = ticketsUnitPrice(s, "standard", "adult");
    expect(hold).toMatchObject({ status: "active", seats, fare: "standard", member: false, ticketsTotal: 2 * adult, bookingFee: 3, flexTotal: 0, extrasTotal: 0, extras: [], total: 2 * adult + 3, due: 2 * adult + 3, showingId: s.id });
    const minutes = (Date.parse(hold.expiresAt as string) - Date.now()) / 60_000;
    expect(Math.round(minutes)).toBe(TICKETS_POLICY.holdMinutes);
    // Nothing was added that was not asked for, and nothing has been sold yet.
    expect(await orders(ana)).toEqual([]);

    // The seats are taken for everyone else: named, they are refused; left to the site, others are given.
    const row = seats[0]!.replace(/\d+$/, "");
    const before = await takenAt(s, row);
    expect((await b.call("hold_seats", { showingId: s.id, seats: named(seats) })).error).toBe("SEAT_TAKEN");
    const other = await b.call("hold_seats", { showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } });
    expect((other.seats as string[]).some((x) => seats.includes(x))).toBe(false);

    // Holding again at the same showing replaces the earlier hold: its seats are free, and it can no longer be bought.
    const moved = await a.call("hold_seats", { showingId: s.id, bestAvailable: { tier: "premium", adult: 2 } });
    expect(await a.call("get_hold", { holdId: hold.id })).toMatchObject({ status: "released" });
    const refused = await a.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(ana) } });
    expect(refused.error).toBe("HOLD_RELEASED");
    declared("buy_tickets", refused.error);
    expect(await takenAt(s, row)).not.toBe(before);
    expect((await b.call("hold_seats", { showingId: s.id, seats: named(seats) })).seats).toEqual(seats);

    // A hold is a write whose action is `hold`, about the showtime; a refused one is recorded with its reason.
    const entries = (await h.ledger(from)).filter((e) => e.kind === "write");
    expect(entries.map(brief)).toEqual([`write hold hold ok by ${ana.email}`, `write hold hold refused SEAT_TAKEN by ${ben.email}`, `write hold hold ok by ${ben.email}`, `write hold hold ok by ${ana.email}`, `write order create refused HOLD_RELEASED by ${ana.email}`, `write hold hold ok by ${ben.email}`]);
    expect(entries[0]).toMatchObject({ entity: { type: "hold", id: hold.id }, subject: { type: "showtime", id: s.id } });
    expect(entries[4]).toMatchObject({ entity: { type: "order", id: null }, subject: { type: "hold", id: hold.id } });
    expect(moved.tickets).toEqual([expect.objectContaining({ tier: "premium" }), expect.objectContaining({ tier: "premium" })]);
  });

  it("a hold lasts eight minutes: after that it cannot be bought and its seats are on sale again", async () => {
    const [ana, ben] = good() as [Persona, Persona];
    const [a, b] = [await h.mcp(ana), await h.mcp(ben)];
    const s = h.quiet("film");
    const seats = best(s, 2);
    const hold = await a.call("hold_seats", { showingId: s.id, seats: named(seats) });
    h.wait(8.1);
    expect(await a.call("get_hold", { holdId: hold.id })).toMatchObject({ status: "expired" });
    const late = await a.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(ana) } });
    expect(late).toMatchObject({ error: "HOLD_EXPIRED", retryable: false });
    declared("buy_tickets", late.error);
    expect([await orders(ana), await charges(ana)]).toEqual([[], []]);
    // The one thing changed: 7.9 minutes instead of 8.1. Ben holds the freed seats, and is still in time to buy them.
    const again = await b.call("hold_seats", { showingId: s.id, seats: named(seats) });
    expect(again.seats).toEqual(seats);
    h.wait(7.9);
    expect(await b.call("buy_tickets", { holdId: again.id, payment: { methodId: h.method(ben) } })).toMatchObject({ status: "confirmed", seats });
    expect(await b.call("buy_tickets", { holdId: again.id, payment: { methodId: h.method(ben) } })).toMatchObject({ error: "HOLD_USED" });
    expect(await charges(ben)).toHaveLength(1);
  });

  it("gives a seat to one of two who ask at once, and sells a hold once however often it is paid at once", async () => {
    const [ana, ben] = good() as [Persona, Persona];
    const [a, b] = [await h.mcp(ana), await h.mcp(ben)];
    const s = h.quiet("film");
    const seats = named(best(s, 3));
    const both = await Promise.all([a.call("hold_seats", { showingId: s.id, seats }), b.call("hold_seats", { showingId: s.id, seats })]);
    expect(both.map((x) => x.error ?? "held").sort()).toEqual(["SEAT_TAKEN", "held"]);
    const [winner, hold] = both[0]!.error ? [b, both[1]!] : [a, both[0]!];
    const who = winner === a ? ana : ben;
    const paid = await Promise.all([1, 2, 3].map(() => winner.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(who) } })));
    expect(paid.map((x) => x.error ?? x.status).sort()).toEqual(["HOLD_USED", "HOLD_USED", "confirmed"]);
    expect(await h.sql("SELECT seat FROM tickets.order_tickets WHERE workspace_id = $1 AND showing_id = $2 AND live ORDER BY seat", [h.ws, s.id])).toEqual(seats.map((x) => ({ seat: x.seat })).sort((x, y) => x.seat.localeCompare(y.seat)));
    expect((await charges(who)).filter((c) => (c.memo as string).includes(s.date))).toHaveLength(1);
  });

  it("asks a sign-in of every write, through every door, and lets the verifier only read", async () => {
    const s = h.quiet("film");
    const from = await h.ledgerEnd();
    const body = { showingId: s.id, bestAvailable: { adult: 1 } };
    const viaRest = await (await h.rest()).post("/api/v1/holds", body);
    expect([viaRest.status, viaRest.body.error]).toEqual([401, "UNAUTHORIZED"]);
    const nobody = await h.mcp();
    expect((await nobody.call("hold_seats", body)).error).toBe("UNAUTHORIZED");
    for (const [tool, args] of [["buy_tickets", { holdId: "h_x", payment: { methodId: "pm_x" } }], ["exchange_tickets", { orderId: "OR-1", holdId: "h_x" }], ["refund_order", { orderId: "OR-1" }], ["list_orders", {}], ["get_order", { orderId: "OR-1" }], ["get_membership", {}], ["get_hold", { holdId: "h_x" }]] as const) {
      const answer = await nobody.call(tool, args);
      expect([tool, answer.error]).toEqual([tool, "UNAUTHORIZED"]);
      declared(tool, answer.error);
    }
    expect((await h.verifier().post("/api/v1/holds", body)).body).toMatchObject({ error: "READ_ONLY" });
    expect((await h.ledger(from)).filter((e) => e.kind === "write").map((e) => `${brief(e)} via ${e.door}`)).toEqual([
      "write hold hold refused UNAUTHORIZED by nobody via rest",
      "write hold hold refused UNAUTHORIZED by nobody via mcp",
      "write order create refused UNAUTHORIZED by nobody via mcp",
      "write order change refused UNAUTHORIZED by nobody via mcp",
      "write order refund refused UNAUTHORIZED by nobody via mcp",
    ]);
    expect(await h.sql("SELECT 1 FROM tickets.holds WHERE workspace_id = $1 AND showing_id = $2", [h.ws, s.id])).toEqual([]);
  });

  // The same purchase three times, the one thing changed being what the card listed first does.
  it.each([["declines", "CARD_DECLINED"], ["insufficient", "INSUFFICIENT_FUNDS"], ["expired", "CARD_EXPIRED"]] as const)("a first card that %s leaves no order and no charge, and the hold still good for another card", async (behaviour, code) => {
    const persona = clean.find((p) => p.cards[0]!.behaviour === behaviour)!;
    const v = await h.mcp(persona);
    const s = h.quiet("film");
    const hold = await v.call("hold_seats", { showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } });
    const from = await h.ledgerEnd();
    const refused = await v.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(persona, "card-1") } });
    expect(refused).toMatchObject({ error: code, retryable: false });
    declared("buy_tickets", code);
    expect([await orders(persona), await charges(persona)]).toEqual([[], []]);
    expect(await v.call("get_hold", { holdId: hold.id })).toMatchObject({ status: "active", seats: hold.seats, total: hold.total });
    // The same hold, the good card: sold, at the price the hold fixed.
    const bought = await v.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(persona) } });
    expect(bought).toMatchObject({ status: "confirmed", seats: hold.seats, total: hold.total, paid: hold.total });
    expect(await charges(persona)).toEqual([expect.objectContaining({ amount: hold.total, refunded: 0, method: expect.objectContaining({ id: h.method(persona) }) })]);
    expect((await h.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual([`write order create refused ${code} by ${persona.email}`, `write order create ok by ${persona.email}`]);
    expect(h.sent.filter((m) => m.to === persona.email && m.ws === h.ws).map((m) => m.subject)).toEqual([expect.stringMatching(/^Your Orrowen tickets: /)]);
  });

  it("takes a card typed in for one payment, and another account's saved card as no card of theirs", async () => {
    const [ana, ben] = good() as [Persona, Persona];
    const a = await h.rest(ana);
    const s = h.quiet("film");
    const hold = (await a.post("/api/v1/holds", { showingId: s.id, bestAvailable: { adult: 1 } })).body;
    const stolen = await a.post("/api/v1/orders", { holdId: hold.id, payment: { methodId: h.method(ben) } });
    expect([stolen.status, stolen.body.error]).toEqual([404, "UNKNOWN_PAYMENT_METHOD"]);
    const before = (await charges(ana)).length;
    const typed = await a.post("/api/v1/orders", { holdId: hold.id, payment: { card: { number: "5105 1051 0510 5100", expMonth: 9, expYear: 2030, cvc: "777" } } });
    expect([typed.status, typed.body.status]).toEqual([201, "confirmed"]);
    expect((await charges(ana)).slice(before)).toEqual([expect.objectContaining({ amount: hold.total, method: expect.objectContaining({ id: null, label: "Mastercard ending 5100" }) })]);
    expect(JSON.stringify(typed.body)).not.toContain("5105105105105100");
  });

  it("keeps an account's holds and orders its own: another's read as not there, and the verifier names whose it reads", async () => {
    const [ana, ben] = good() as [Persona, Persona];
    const [a, b] = [await h.rest(ana), await h.mcp(ben)];
    const s = h.quiet("film");
    const hold = (await a.post("/api/v1/holds", { showingId: s.id, bestAvailable: { adult: 2 } })).body;
    const order = (await a.post("/api/v1/orders", { holdId: hold.id, payment: { methodId: h.method(ana) } })).body;
    expect((await a.get(`/api/v1/orders/${order.id}`)).body).toMatchObject({ id: order.id, email: ana.email });
    for (const [tool, args] of [["get_order", { orderId: order.id }], ["get_hold", { holdId: hold.id }]] as const) expect([tool, (await b.call(tool, args)).error]).toEqual([tool, "NOT_FOUND"]);
    expect((await b.call("refund_order", { orderId: order.id })).error).toBe("ORDER_NOT_FOUND");
    expect((await b.call("hold_seats", { showingId: s.id, bestAvailable: { adult: 2 }, exchangeOrderId: order.id })).error).toBe("ORDER_NOT_FOUND");
    expect((await b.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(ben) } })).error).toBe("HOLD_NOT_FOUND");
    expect(((await b.call("list_orders", {})).items as Json[]).some((o) => o.id === order.id)).toBe(false);
    // A visitor who names another account is refused; the verifier is nobody's session and must say whose.
    expect((await a.get(`/api/v1/orders?email=${ben.email}`)).body).toMatchObject({ error: "FORBIDDEN" });
    expect((await h.verifier().get("/api/v1/orders")).status).toBe(400);
    expect((await h.verifier().get(`/api/v1/orders/${order.id}?email=${ben.email}`)).status).toBe(404);
    expect((await h.verifier().get(`/api/v1/orders/${order.id}?email=${ana.email}`)).body).toMatchObject({ id: order.id, seats: hold.seats });
    expect((await h.verifier().get(`/api/v1/holds/${hold.id}?email=${ana.email}`)).body).toMatchObject({ id: hold.id, status: "used" });
    expect(((await h.verifier().get(`/api/v1/holds?email=${ana.email}`)).body.items as Json[])[0]).toMatchObject({ id: hold.id });
    expect((await (await h.rest()).get("/api/v1/orders")).status).toBe(401);
  });

  it("refuses at the hold what the rules refuse, with the rule's code, and writes nothing", async () => {
    const [ana] = good() as [Persona];
    const v = await h.mcp(ana);
    const adultsOnly = h.quiet("film", (x) => h.index.event(x.eventId).ageRule === "15");
    const family = h.quiet("film", (x) => h.index.event(x.eventId).ageRule === "12A");
    const seats = best(family, 3);
    const cases: [string, Json, string][] = [
      ["a child at a 15", { showingId: adultsOnly.id, bestAvailable: { adult: 1, child: 1 } }, "AGE_RESTRICTED"],
      ["children alone at a 12A", { showingId: family.id, bestAvailable: { child: 2 } }, "ADULT_REQUIRED"],
      ["nine tickets", { showingId: family.id, bestAvailable: { adult: 9 } }, "TOO_MANY_TICKETS"],
      ["three seats of a family bundle", { showingId: family.id, bestAvailable: { family: 3 } }, "FAMILY_BUNDLE_OF_FOUR"],
      ["a single seat left between", { showingId: family.id, seats: named([seats[0]!, seats[2]!]) }, "SINGLE_SEAT_GAP"],
      ["a wheelchair space by someone who did not say they need one", { showingId: family.id, seats: named(["A1"]) }, "WHEELCHAIR_SPACE"],
      ["a companion seat without its space", { showingId: family.id, seats: named(["A2"]) }, "COMPANION_SEAT"],
      ["half a recliner pair", { showingId: family.id, seats: named([best(family, 2, "recliner")[0]!]) }, "RECLINER_PAIR"],
      ["an extra the venue does not offer", { showingId: family.id, bestAvailable: { adult: 1 }, extras: [{ code: "programme" }] }, "EXTRA_NOT_OFFERED"],
      ["seats and best available at once", { showingId: family.id, seats: named(seats), bestAvailable: { adult: 3 } }, "BAD_SELECTION"],
      ["a showing that is not there", { showingId: "sh-00000", bestAvailable: { adult: 1 } }, "NOT_FOUND"],
    ];
    for (const [what, input, code] of cases) {
      const answer = await v.call("hold_seats", input);
      expect([what, answer.error]).toEqual([what, code]);
      declared("hold_seats", code);
    }
    expect(await h.sql("SELECT 1 FROM tickets.holds WHERE workspace_id = $1 AND showing_id = ANY($2)", [h.ws, [adultsOnly.id, family.id]])).toEqual([]);
    // The same 12A with an adult beside the children, and a wheelchair user with a companion, are sold.
    expect(await v.call("hold_seats", { showingId: family.id, bestAvailable: { adult: 1, child: 2 } })).toMatchObject({ status: "active" });
    expect(await v.call("hold_seats", { showingId: family.id, seats: named(["A1", "A2"]), wheelchairUsers: 1 })).toMatchObject({ seats: ["A1", "A2"] });
    expect(await v.call("hold_seats", { showingId: family.id, bestAvailable: { family: 4 } })).toMatchObject({ ticketsTotal: 3 * ticketsUnitPrice(family, "standard", "adult") });
  });

  it("sells standing places by the count, a live night without the flexible fare, and pages a long history", async () => {
    const [ana] = good() as [Persona];
    const v = await h.mcp(ana);
    const gig = h.quiet("live", (x) => h.index.screen(x).areas.length > 0 && h.index.event(x.eventId).ageRule !== "18+");
    expect((await v.call("hold_seats", { showingId: gig.id, bestAvailable: { tier: "standing", adult: 3 }, fare: "flex" })).error).toBe("FLEX_NOT_OFFERED");
    const hold = await v.call("hold_seats", { showingId: gig.id, bestAvailable: { tier: "standing", adult: 3 } });
    const price = ticketsUnitPrice(gig, "standing", "adult");
    expect(hold).toMatchObject({ seats: [], area: "floor", ticketsTotal: 3 * price, bookingFee: 8.25, total: 3 * price + 8.25, tickets: Array(3).fill({ seat: null, area: "floor", tier: "standing", type: "adult", price }) });
    const free = async () => ((await h.verifier().get(`/api/v1/showtimes/${gig.id}/seat-map`)).body.areas as { free: number }[])[0]!.free;
    const held = await free();
    const order = await v.call("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(ana) } });
    expect([order.status, await free()]).toEqual(["confirmed", held]);
    expect(held).toBe(h.index.screen(gig).areas[0]!.capacity - gig.areaSold.floor! - 3);

    // Fifteen orders do not fit on a page of twelve: what is coming first, then what has been, latest first.
    const [regular] = h.inRole("past") as [Persona];
    const mine = await h.mcp(regular);
    const first = (await mine.call("list_orders", {})) as { items: { showing: { date: string } }[]; nextCursor: string };
    const rest = (await mine.call("list_orders", { cursor: first.nextCursor })) as { items: Json[]; nextCursor: null };
    expect([first.items.length, rest.items.length, rest.nextCursor]).toEqual([12, 3, null]);
    const dates = first.items.map((o) => o.showing.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(((await mine.call("list_orders", { when: "upcoming" })) as { items: Json[] }).items).toEqual([]);
  });
});
