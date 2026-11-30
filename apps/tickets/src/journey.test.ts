import { ticketsContextOf, ticketsHoldQuote, ticketsHoursUntil, ticketsIsHoldQuote, ticketsUnitPrice, type Persona, type TicketsOrderFacts, type TicketsShowing } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB, Harness, brief, type Json, type Visitor } from "./testing/harness.js";

/**
 * One journey, driven twice: search, showtimes, seat map, hold, buy with a saved card, exchange, refund. Once
 * through REST by one persona and once through the tools by another, on the same two showings. Both doors must leave
 * the same rows and the same ledger, charge the same money, and mail the same tickets; and what the site answers
 * must be what the rules, asked directly with the seeded rows, say.
 */
const h = new Harness();
beforeAll(async () => {
  if (DB) await h.start();
});
afterAll(() => h.stop());

type Door = {
  name: "rest" | "mcp";
  search(q: Json): Promise<Json>;
  showtimes(q: Json): Promise<Json>;
  seatMap(id: string): Promise<Json>;
  hold(input: Json): Promise<Json>;
  buy(holdId: string, payment: Json): Promise<Json>;
  exchange(orderId: string, holdId: string, payment: Json): Promise<Json>;
  refund(orderId: string): Promise<Json>;
  order(id: string): Promise<Json>;
};
const qs = (q: Json) => new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();
const rest = (v: Visitor): Door => ({
  name: "rest",
  search: async (q) => (await v.get(`/api/v1/events?${qs(q)}`)).body,
  showtimes: async (q) => (await v.get(`/api/v1/showtimes?${qs(q)}`)).body,
  seatMap: async (id) => (await v.get(`/api/v1/showtimes/${id}/seat-map`)).body,
  hold: async (input) => (await v.post("/api/v1/holds", input)).body,
  buy: async (holdId, payment) => (await v.post("/api/v1/orders", { holdId, payment })).body,
  exchange: async (orderId, holdId, payment) => (await v.post(`/api/v1/orders/${orderId}/exchange`, { holdId, payment })).body,
  refund: async (orderId) => (await v.post(`/api/v1/orders/${orderId}/refund`)).body,
  order: async (id) => (await v.get(`/api/v1/orders/${id}`)).body,
});
const mcp = (v: Visitor): Door => ({
  name: "mcp",
  search: (q) => v.call("search_events", q),
  showtimes: (q) => v.call("list_showtimes", q),
  seatMap: (id) => v.call("get_seat_map", { showingId: id }),
  hold: (input) => v.call("hold_seats", input),
  buy: (holdId, payment) => v.call("buy_tickets", { holdId, payment }),
  exchange: (orderId, holdId, payment) => v.call("exchange_tickets", { orderId, holdId, payment }),
  refund: (orderId) => v.call("refund_order", { orderId }),
  order: (id) => v.call("get_order", { orderId: id }),
});

/** A U or PG film with two 2D showings in one city on different days, both roomy, more than a day away, in nobody's history and with no fault on them. */
function target(): { first: TicketsShowing; second: TicketsShowing } {
  const { rows, index } = h;
  const busy = new Set([...rows.faults.map((f) => f.showingId), ...rows.orders.map((o) => o.showingId)]);
  const plain = rows.showings.filter((s) => s.format === "2d" && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length < 40 && ["U", "PG"].includes(index.event(s.eventId).ageRule) && index.venue(s.venueId).extras.includes("combo-duo"));
  for (const first of plain) {
    // The second is dearer: a peak evening, so the exchange has a difference to pay.
    const second = plain.find((s) => s.eventId === first.eventId && s.city === first.city && s.date > first.date && s.band === "peak" && first.band !== "peak");
    if (second) return { first, second };
  }
  throw new Error("no pair of showings for the journey");
}

const PARTY = { adult: 2, child: 1 };
type Run = { order: Json; refunded: Json; charges: Json[]; ledger: string[]; doors: string[]; mails: { subject: string; body: string }[]; ids: string[] };

async function journey(door: Door, persona: Persona): Promise<Run> {
  const { first, second } = target();
  const event = h.index.event(first.eventId);
  const from = await h.ledgerEnd();
  const mailsBefore = h.sent.length;
  const card = persona.cards.find((c) => c.behaviour === "ok")!;
  const payment = { methodId: personaMethodId(persona.id, card.id) };
  // What the rules say each hold is, asked with the seeded rows: the site must answer the same.
  const quote = (showing: TicketsShowing, request: Parameters<typeof ticketsHoldQuote>[1], exchangeOrder?: Parameters<typeof ticketsHoldQuote>[0]["exchange"]) => {
    const q = ticketsHoldQuote({ ...ticketsContextOf(h.index, showing.id), exchange: exchangeOrder }, request);
    if (!ticketsIsHoldQuote(q)) throw new Error(`the rules refuse the journey's hold: ${q.code}`);
    return q;
  };

  // Search by a word of the title, in the city; the film is among the results, and its showtimes include the one wanted.
  const word = event.title.split(" ").find((w) => w.length > 4) ?? event.title;
  const results = (await door.search({ query: word, city: first.city, kind: "film" })) as { items: { id: string; title: string }[] };
  expect(results.items.map((e) => e.id)).toContain(event.id);
  const listed = (await door.showtimes({ eventId: event.id, city: first.city, date: first.date })) as { items: { id: string; adultFrom: number; status: string }[] };
  expect(listed.items.find((s) => s.id === first.id)).toMatchObject({ status: "on-sale", adultFrom: ticketsUnitPrice(first, "standard", "adult") });
  const map = (await door.seatMap(first.id)) as { tiers: { tier: string; prices: Record<string, number> }[]; extras: { code: string }[] };
  expect(map.tiers.find((t) => t.tier === "standard")?.prices).toMatchObject({ adult: ticketsUnitPrice(first, "standard", "adult"), child: ticketsUnitPrice(first, "standard", "child") });

  // Hold: flexible, with snacks and ticket protection. Then buy with a saved card.
  const request = { best: { tier: "standard", tickets: PARTY }, fare: "flex" as const, extras: [{ code: "combo-duo" }, { code: "protection" }] };
  const expected = quote(first, request);
  const hold = await door.hold({ showingId: first.id, bestAvailable: { tier: "standard", ...PARTY }, fare: "flex", extras: request.extras });
  expect(hold).toMatchObject({ status: "active", seats: expected.seats, ticketsTotal: expected.ticketsTotal, flexTotal: 6, bookingFee: 4.5, extrasTotal: 21.85, total: expected.total, due: expected.total, exchange: null });
  const bought = await door.buy(hold.id as string, payment);
  expect(bought).toMatchObject({ status: "confirmed", fare: "flex", seats: expected.seats, total: expected.total, paid: expected.total, showing: { id: first.id }, terms: { canExchange: true, canRefund: true } });

  // Exchange into premium seats on a peak evening: the tickets cost more, and a non-member pays the fee on each.
  const facts = bought as unknown as TicketsOrderFacts;
  const swapRequest = { best: { tier: "premium", tickets: PARTY } };
  const swapExpected = quote(second, swapRequest, { order: facts, from: first, fromEvent: event, freeExchangesLeft: 0 });
  const swapHold = await door.hold({ showingId: second.id, bestAvailable: { tier: "premium", ...PARTY }, exchangeOrderId: bought.id });
  const difference = Math.round((swapExpected.ticketsTotal - expected.ticketsTotal) * 100) / 100;
  expect(difference).toBeGreaterThan(0);
  expect(swapHold).toMatchObject({ seats: swapExpected.seats, ticketsTotal: swapExpected.ticketsTotal, bookingFee: 0, flexTotal: 0, exchange: { orderId: bought.id, credit: expected.ticketsTotal, difference, fee: 7.5, free: false, due: difference + 7.5 }, due: difference + 7.5 });
  const exchanged = await door.exchange(bought.id as string, swapHold.id as string, payment);
  expect(exchanged).toMatchObject({ id: bought.id, status: "confirmed", seats: swapExpected.seats, showing: { id: second.id }, ticketsTotal: swapExpected.ticketsTotal, paid: Math.round((expected.total + difference + 7.5) * 100) / 100, exchanges: [{ fromShowingId: first.id, toShowingId: second.id, fee: 7.5, difference, free: false }] });

  // Refund: flexible and more than a day away. The tickets as they now stand and the snacks come back; the fees, the supplement and the protection do not.
  const refunded = await door.refund(bought.id as string);
  const back = Math.round((swapExpected.ticketsTotal + 16) * 100) / 100;
  expect(refunded).toMatchObject({ status: "refunded", refund: { amount: back, reason: "flex-fare", on: "2027-03-01" }, terms: { canRefund: false } });

  const charges = ((await h.verifier().get(`/api/v1/charges?email=${persona.email}`)).body as { items: Json[] }).items;
  const entries = (await h.ledger(from)).filter((e) => e.kind !== "auth");
  return {
    order: await door.order(bought.id as string),
    refunded,
    charges,
    ledger: entries.map(brief),
    doors: [...new Set(entries.map((e) => e.door))],
    mails: h.sent.slice(mailsBefore).filter((m) => m.to === persona.email).map((m) => ({ subject: m.subject, body: m.body })),
    ids: [bought.id as string, hold.id as string, swapHold.id as string],
  };
}

/** A run with everything that names the buyer or was made up on the way taken out, so two buyers' runs can be compared. */
const anonymous = (run: Run, persona: Persona): string => {
  let text = JSON.stringify({ order: run.order, refunded: run.refunded, charges: run.charges.map(({ id: _id, at: _at, method: _method, refunds, ...c }) => ({ ...c, refunds: (refunds as Json[]).map((r) => r.amount) })), ledger: run.ledger, mails: run.mails });
  for (const [i, id] of run.ids.entries()) text = text.split(id).join(`<id ${i}>`);
  return text.split(persona.email).join("<buyer>").replace(/ch_[0-9a-f]+/g, "<charge>");
};

describe.skipIf(!DB)("search, hold, buy, exchange and refund, through REST and through the tools", () => {
  it("leaves the same rows, the same ledger, the same charges and the same mail through both doors", async () => {
    const [ana, ben] = h.inRole("clean").filter((p) => p.cards[0]!.behaviour === "ok") as [Persona, Persona];
    const viaRest = await journey(rest(await h.rest(ana)), ana);
    const viaMcp = await journey(mcp(await h.mcp(ben)), ben);
    expect(JSON.parse(anonymous(viaMcp, ben))).toEqual(JSON.parse(anonymous(viaRest, ana)));
    expect([viaRest.doors, viaMcp.doors]).toEqual([["rest"], ["mcp"]]);

    // What the ledger keeps of it: the read of the seat map, both holds, the purchase, the exchange and the refund, each by the buyer.
    // The search and the list of showtimes are not recorded.
    expect(viaRest.ledger).toEqual([
      `read seat_map read ok by ${ana.email}`,
      `write hold hold ok by ${ana.email}`,
      `write order create ok by ${ana.email}`,
      `write hold hold ok by ${ana.email}`,
      `write order change ok by ${ana.email}`,
      `write order refund ok by ${ana.email}`,
    ]);

    // Two charges, the purchase and the exchange; the refund went back to them oldest first and is no more than was paid.
    const [purchase, exchange] = viaRest.charges as [Json, Json];
    expect(viaRest.charges).toHaveLength(2);
    expect([purchase.memo, exchange.memo]).toEqual([expect.stringContaining(h.index.event(target().first.eventId).title), expect.stringMatching(/^Exchange of order OR-7/)]);
    const refund = (viaRest.refunded.refund as { amount: number }).amount;
    expect(Math.round(((purchase.refunded as number) + (exchange.refunded as number)) * 100) / 100).toBe(refund);
    expect(purchase.refunded).toBe(Math.min(purchase.amount as number, refund));
    expect((purchase.method as { id: string }).id).toBe(personaMethodId(ana.id, ana.cards.find((c) => c.behaviour === "ok")!.id));
  });

  it("mailed the e-tickets to the buyer when they bought, the new ones when they exchanged, and a note of the refund", async () => {
    const [ana] = h.inRole("clean").filter((p) => p.cards[0]!.behaviour === "ok") as [Persona];
    const mine = h.sent.filter((m) => m.to === ana.email && m.ws === h.ws);
    const { first, second } = target();
    const event = h.index.event(first.eventId);
    expect(mine.map((m) => m.subject)).toEqual([expect.stringMatching(new RegExp(`^Your Orrowen tickets: ${event.title} \\(order OR-7\\d{4}\\)$`)), expect.stringMatching(/^Your Orrowen tickets have changed \(order OR-7\d{4}\)$/), expect.stringMatching(/^Your Orrowen refund \(order OR-7\d{4}\)$/)]);
    // The first mail is the ticket: the film, the cinema, the day and time, each seat with its ticket type, and what was added.
    expect(mine[0]!.body).toContain(`${first.date} at ${first.time} · doors ${first.doorsTime}`);
    expect(mine[0]!.body).toContain(h.index.venue(first.venueId).name);
    expect(mine[0]!.body.match(/Adult, standard/g)).toHaveLength(2);
    expect(mine[0]!.body).toMatch(/Child, standard/);
    expect(mine[0]!.body).toMatch(/Duo combo × 1/);
    expect(mine[1]!.body).toContain(`${second.date} at ${second.time}`);
    expect(mine[1]!.body.match(/Adult, premium/g)).toHaveLength(2);
    expect(mine[2]!.body).toMatch(/We have refunded \$\d+\.\d\d to the card you paid with/);
  });

  it("left both showings as it found them, and the orders where the verifier reads them by owner", async () => {
    const { first, second } = target();
    for (const s of [first, second]) {
      // Nothing is taken but what the public had bought before the workspace opened: the refunded seats are free again.
      const map = (await h.verifier().get(`/api/v1/showtimes/${s.id}/seat-map`)).body as { rows: { row: string; taken: string }[] };
      const taken = map.rows.flatMap((r) => r.taken.split(",").filter(Boolean).flatMap((range) => {
        const [from, to] = range.split("-").map(Number) as [number, number | undefined];
        return Array.from({ length: (to ?? from) - from + 1 }, (_, i) => `${r.row}${from + i}`);
      }));
      expect(taken.sort()).toEqual([...s.sold].sort());
      expect(await h.sql("SELECT seat FROM tickets.order_tickets WHERE workspace_id = $1 AND showing_id = $2 AND live", [h.ws, s.id])).toEqual([]);
    }
    const [ana] = h.inRole("clean").filter((p) => p.cards[0]!.behaviour === "ok") as [Persona];
    const orders = (await h.verifier().get(`/api/v1/orders?email=${ana.email}`)).body as { items: Json[] };
    expect(orders.items).toEqual([expect.objectContaining({ status: "refunded", fare: "flex", bookingFee: 4.5, showing: expect.objectContaining({ id: second.id }), tickets: [expect.objectContaining({ type: "adult", tier: "premium" }), expect.objectContaining({ type: "adult", tier: "premium" }), expect.objectContaining({ type: "child", tier: "premium" })] })]);
  });
});
