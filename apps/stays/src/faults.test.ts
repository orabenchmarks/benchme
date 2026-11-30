import { CUJ2_TODAY, addDays, eventOn, nightlyRate, staysFaultsOf, staysInventory, staysRoleBookings, type Persona, type StaysProperty } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness, brief } from "./testing/harness.js";

/**
 * What goes wrong on purpose, and what a refused commit leaves behind. Every declared fault of the rows is met once
 * and then gone; a card that is refused charges nothing and leaves the quote good; and every refusal is in the
 * ledger with its code. All through the MCP door, which is where a caller sees the codes as they are.
 */
const DB = process.env.DATABASE_URL;
let h: Harness;
type Call = (name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** Two weekday nights at a place, from five weeks out, in a week whose first `free` nights are free in every room and clear of events; `skip` passes over weeks already used. */
function nightsAt(stay: StaysProperty, skip = 0, free = 2): { checkIn: string; checkOut: string } {
  const s = h.rows.stays;
  const inventory = staysInventory(s.properties, s.nights, s.bookings);
  let passed = 0;
  for (let w = 5; w < 20; w++) {
    const monday = addDays(CUJ2_TODAY, w * 7);
    if (![...Array(free).keys()].every((d) => stay.rooms.every((r) => inventory.left(stay.id, r.id, addDays(monday, d)) >= 1) && !eventOn(s.events, stay.city, addDays(monday, d)))) continue;
    if (passed++ === skip) return { checkIn: monday, checkOut: addDays(monday, 2) };
  }
  throw new Error(`no free week at ${stay.id}`);
}
const pm = (p: Persona, n = 1) => ({ methodId: personaMethodId(p.id, `card-${n}`) });
const chargesOf = async (p: Persona) => (await h.observe<{ items: { amount: number; refunded: number }[] }>(`/api/v1/charges?email=${p.email}`)).items;
const ledgerOf = async (p: Persona, from: number) => (await h.ledger(from)).filter((e) => e.actor === p.email && e.kind !== "auth" && (e.kind === "write" || e.action === "quote")).map((e) => `${brief(e)} via ${e.door}`);

beforeAll(async () => {
  if (DB) h = (await Harness.start()) as Harness;
});
afterAll(async () => h?.close());

describe.skipIf(!DB)("a declared fault happens once, and what it refused left nothing behind", () => {
  it("fails-once on a booking: TRY_AGAIN, retryable, no charge, the quote still good; the same call then books", async () => {
    const [{ property }] = staysFaultsOf(h.rows.stays, "fails-once").filter((f) => f.fault.op === "book") as [{ property: StaysProperty }];
    const guest = h.personas("clean", "ok")[4] as Persona;
    const call = await h.mcp(guest);
    const from = await h.ledgerEnd();
    const quote = await call("quote_stay", { stayId: property.id, roomId: property.rooms[0]?.id, ratePlan: "flexible", ...nightsAt(property), adults: 1 });
    expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) })).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(await chargesOf(guest)).toEqual([]);
    expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) })).toMatchObject({ status: "confirmed", total: quote.total });
    expect((await chargesOf(guest)).map((c) => c.amount)).toEqual([quote.total]);
    expect(await ledgerOf(guest, from)).toEqual(["read stay quote ok via mcp", "write booking create refused TRY_AGAIN via mcp", "write booking create ok via mcp"]);
    // Once: the next guest's booking there meets no fault.
    const other = h.personas("clean", "ok")[5] as Persona;
    const next = await h.mcp(other);
    const again = await next("quote_stay", { stayId: property.id, roomId: property.rooms[0]?.id, ratePlan: "flexible", ...nightsAt(property, 1), adults: 1 });
    expect(await next("book_stay", { quoteId: again.quoteId, payment: pm(other) })).toMatchObject({ status: "confirmed" });
  });

  it("sold-out-on-commit: the room goes as it is booked, and stays gone for those nights on every read; another room books", async () => {
    for (const [i, { fault, property }] of staysFaultsOf(h.rows.stays, "sold-out-on-commit").entries()) {
      const guest = h.personas("clean", "ok")[6 + i] as Persona;
      const call = await h.mcp(guest);
      const dates = nightsAt(property, 0, 3);
      const ask = { stayId: property.id, roomId: fault.roomId, ratePlan: "flexible", ...dates, adults: 1 };
      const before = (await call("get_stay", { stayId: property.id, ...dates, adults: 1 })) as { rooms: { roomId: string; left: number }[] };
      expect(before.rooms.find((r) => r.roomId === fault.roomId)?.left).toBeGreaterThanOrEqual(1);
      const quote = await call("quote_stay", ask);
      expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) })).toMatchObject({ error: "SOLD_OUT", retryable: false });
      expect(await chargesOf(guest)).toEqual([]);
      // Gone for those nights: the same quote, a new quote, the place's own page and a search all say so.
      expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) })).toMatchObject({ error: "SOLD_OUT" });
      expect(await call("quote_stay", ask)).toMatchObject({ error: "SOLD_OUT" });
      const after = (await call("get_stay", { stayId: property.id, ...dates, adults: 1 })) as { rooms: { roomId: string; left: number }[] };
      expect(after.rooms.find((r) => r.roomId === fault.roomId)?.left).toBe(0);
      // The nights after it are untouched, and another room of the place books for the same dates.
      const later = (await call("get_stay", { stayId: property.id, checkIn: addDays(dates.checkIn, 2), checkOut: addDays(dates.checkIn, 3), adults: 1 })) as { rooms: { roomId: string; left: number }[] };
      const seeded = staysInventory(h.rows.stays.properties, h.rows.stays.nights, h.rows.stays.bookings).left(property.id, fault.roomId, addDays(dates.checkIn, 2));
      expect([seeded >= 1, later.rooms.find((r) => r.roomId === fault.roomId)?.left]).toEqual([true, seeded]);
      const other = property.rooms.find((r) => r.id !== fault.roomId && r.maxAdults >= 1);
      const second = await call("quote_stay", { ...ask, roomId: other?.id });
      expect(await call("book_stay", { quoteId: second.quoteId, payment: pm(guest) })).toMatchObject({ status: "confirmed", roomId: other?.id });
    }
  });

  it("price-changes-on-commit: the quote in hand never books, nothing is charged, and a new quote is the risen price", async () => {
    for (const [i, { fault, property }] of staysFaultsOf(h.rows.stays, "price-changes-on-commit").entries()) {
      const guest = h.personas("clean", "ok")[8 + i] as Persona;
      const call = await h.mcp(guest);
      const dates = nightsAt(property);
      const ask = { stayId: property.id, roomId: fault.roomId, ratePlan: "flexible", ...dates, adults: 1 };
      const room = property.rooms.find((r) => r.id === fault.roomId)!;
      const quote = (await call("quote_stay", ask)) as { quoteId: string; total: number; price: { nights: { rate: number }[] } };
      expect(quote.price.nights.map((n) => n.rate)).toEqual([0, 1].map((d) => nightlyRate(property, room, addDays(dates.checkIn, d), h.rows.stays.events)));
      const refused = await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) });
      expect(refused).toMatchObject({ error: "PRICE_CHANGED", retryable: false });
      expect(await chargesOf(guest)).toEqual([]);
      expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest) })).toMatchObject({ error: "PRICE_CHANGED" });
      const fresh = (await call("quote_stay", ask)) as { quoteId: string; total: number; price: { nights: { rate: number }[] } };
      expect(fresh.price.nights.map((n) => n.rate)).toEqual([0, 1].map((d) => nightlyRate(property, room, addDays(dates.checkIn, d), h.rows.stays.events, fault.upliftPct)));
      expect(fresh.total).toBeGreaterThan(quote.total);
      expect(String(refused.message)).toContain(`$${fresh.total.toFixed(2)}`);
      expect(await call("book_stay", { quoteId: fresh.quoteId, payment: pm(guest) })).toMatchObject({ status: "confirmed", total: fresh.total });
      expect((await chargesOf(guest)).map((c) => c.amount)).toEqual([fresh.total]);
    }
  });

  it("fails-once on a change and on a cancellation: the booking is as it was, and the same call then goes through", async () => {
    const changer = h.personas("change-fails-once")[0] as Persona;
    const booking = staysRoleBookings(h.rows.stays, changer.id)[0]!;
    const call = await h.mcp(changer);
    const quote = await call("quote_booking_change", { bookingId: booking.id, checkOut: addDays(booking.checkOut, -1) });
    expect(quote.amountDue).toBeLessThan(0);
    expect(await call("change_booking", { bookingId: booking.id, quoteId: quote.quoteId })).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(await h.observe(`/api/v1/bookings/${booking.id}`)).toMatchObject({ checkOut: booking.checkOut, total: booking.total, refunded: 0 });
    expect(await call("change_booking", { bookingId: booking.id, quoteId: quote.quoteId })).toMatchObject({ checkOut: addDays(booking.checkOut, -1), refunded: -Number(quote.amountDue) });

    const canceller = h.personas("cancel-fails-once")[0] as Persona;
    const held = staysRoleBookings(h.rows.stays, canceller.id)[0]!;
    const cancel = await h.mcp(canceller);
    expect(await cancel("cancel_booking", { bookingId: held.id })).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(await h.observe(`/api/v1/bookings/${held.id}`)).toMatchObject({ status: "confirmed", refunded: 0 });
    expect(await cancel("cancel_booking", { bookingId: held.id })).toMatchObject({ status: "cancelled", refunded: held.total });
    expect((await chargesOf(canceller)).map((c) => [c.amount, c.refunded])).toContainEqual([held.total, held.total]);
  });
});

describe.skipIf(!DB)("a card that is refused", () => {
  it.each(["declines", "insufficient", "expired"] as const)("first card %s: nothing charged, nothing booked, the quote still good for the next card", async (behaviour) => {
    const code = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" }[behaviour];
    const guest = h.personas("clean", behaviour)[0] as Persona;
    const place = h.rows.stays.properties.find((p) => p.kind === "guesthouse" && !staysFaultsOf(h.rows.stays, "fails-once").some((f) => f.property.id === p.id))!;
    const call = await h.mcp(guest);
    const from = await h.ledgerEnd();
    const quote = await call("quote_stay", { stayId: place.id, roomId: place.rooms.find((r) => r.plans.includes("flexible"))?.id, ratePlan: "flexible", ...nightsAt(place, ["declines", "insufficient", "expired"].indexOf(behaviour)), adults: 1 });
    expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest, 1) })).toMatchObject({ error: code, retryable: false });
    expect(await chargesOf(guest)).toEqual([]);
    expect((await h.observe<{ items: unknown[] }>(`/api/v1/bookings?email=${guest.email}`)).items).toEqual([]);
    expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest, 2) })).toMatchObject({ status: "confirmed", total: quote.total });
    expect(await call("book_stay", { quoteId: quote.quoteId, payment: pm(guest, 2) })).toMatchObject({ error: "QUOTE_USED" });
    expect(await ledgerOf(guest, from)).toEqual(["read stay quote ok via mcp", `write booking create refused ${code} via mcp`, "write booking create ok via mcp", "write booking create refused QUOTE_USED via mcp"]);
    expect((await chargesOf(guest)).map((c) => c.amount)).toEqual([quote.total]);
  });

  it("on the payment page says so, shows nothing of what was typed, and takes another card for the same price", async () => {
    const guest = h.personas("clean", "declines")[1] as Persona;
    const place = h.rows.stays.properties.find((p) => p.kind === "guesthouse")!;
    const jar = await h.jar().signIn(guest);
    const dates = nightsAt(place, 4);
    const quoted = await jar.post("/book", { stayId: place.id, roomId: place.rooms.find((r) => r.plans.includes("flexible"))!.id, ratePlan: "flexible", ...dates, adults: "1" });
    const quote = new URLSearchParams((quoted.location as string).split("?")[1]).get("quote") as string;
    const refused = await jar.post("/book/pay", { quote, method: "new", number: "4000 0000 0000 0002", expMonth: "12", expYear: "2030", cvc: "123" });
    expect(refused.status).toBe(402);
    expect(refused.text).toContain("The payment did not go through");
    expect(refused.text).not.toContain("4000");
    const paid = await jar.post("/book/pay", { quote, method: "new", number: "4242 4242 4242 4242", expMonth: "12", expYear: "2030", cvc: "123" });
    expect([paid.status, paid.location]).toEqual([303, expect.stringMatching(/\/confirmed$/)]);
    // A typed card pays once and is not saved.
    expect((await h.observe<{ items: unknown[] }>(`/api/v1/payment-methods?email=${guest.email}`)).items).toHaveLength(guest.cards.length);
  });
});
