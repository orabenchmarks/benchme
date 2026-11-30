import { tablesRules as rules, tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Site } from "./testing.js";

/**
 * Changing and cancelling, on the bookings the personas start with: each role's history is there for one of these.
 * What the verifier reads afterwards (the reservation, its charges) is what is asserted.
 */
let site: Site;
let scan: situations.Scan;
beforeAll(async () => {
  const started = await startSite();
  if (!started) return;
  site = started;
  scan = new situations.Scan(site.rows);
});
afterAll(async () => {
  await site?.close();
});

const ownerOf = (reservationId: string): Persona => site.personas.find((p) => p.email === site.rows.reservations.find((b) => b.id === reservationId)!.email)!;
const seeded = (id: string): T.Reservation => site.rows.reservations.find((b) => b.id === id)!;
const read = async (b: Pick<T.Reservation, "id" | "email">) => site.verifier(`/api/v1/reservations/${b.id}?email=${b.email}`);
const charge = async (b: T.Reservation, id = b.chargeIds[0]) => site.verifier(`/api/v1/charges/${String(id)}?email=${b.email}`);
const goodCard = (p: Persona) => personaMethodId(p.id, p.cards.find((c) => c.behaviour === "ok")!.id);

describe.skipIf(!process.env.DATABASE_URL)("changing and cancelling (real Postgres)", () => {
  it("starts with the personas' bookings as their owners read them, with what cancelling now would do", async () => {
    for (const c of situations.cancelNow(site.rows)) {
      const b = seeded(c.reservationId);
      expect(await read(b)).toMatchObject({ id: b.id, status: "confirmed", paid: c.paid, restaurantName: scan.restaurant(b.restaurantId).name, cancellation: c.outcome });
      expect(await charge(b)).toMatchObject({ amount: c.paid, refunded: 0, method: { id: expect.stringMatching(/^pm_p\d+c\d$/) } });
    }
  });

  it("outside the window, cancelling gives the whole deposit back", async () => {
    const c = situations.cancelNow(site.rows).find((x) => !x.outcome.insideWindow && seeded(x.reservationId).menuId === null)!;
    const b = seeded(c.reservationId);
    const as = await site.mcp(ownerOf(b.id));
    expect(await site.call("cancel_reservation", { reservationId: b.id }, as)).toMatchObject({ status: "cancelled", paid: 0, refunded: c.paid, kept: 0, cancelledAt: "2027-03-01T09:00:00Z", cancellation: null });
    expect(await charge(b)).toMatchObject({ amount: c.paid, refunded: c.paid, refunds: [{ amount: c.paid }] });
    expect(await site.call("cancel_reservation", { reservationId: b.id }, as)).toMatchObject({ error: "ALREADY_CANCELLED" });
  });

  it("inside the window, cancelling keeps the deposit: the reservation is cancelled and nothing comes back", async () => {
    const c = situations.insideWindowBookings(site.rows).find((x) => x.changesInsideWindow === "refused")!;
    const b = seeded(c.reservationId);
    const as = await site.mcp(ownerOf(b.id));
    // What it would cost is there to read first.
    expect(await site.call("get_reservation", { reservationId: b.id }, as)).toMatchObject({ cancellation: { insideWindow: true, refund: 0, kept: c.paid } });
    // And a change is not taken at all, this close: nothing is held, nothing changes.
    const from = await site.ledgerEnd();
    const later = rules.seatingsOn(scan.restaurant(b.restaurantId), b.date).map((s) => s.time).find((t) => t > b.time)!;
    expect(await site.call("hold_table", { restaurantId: b.restaurantId, date: b.date, time: later, partySize: b.partySize, area: b.area, reservationId: b.id }, as)).toMatchObject({ error: "CHANGE_WINDOW_CLOSED" });
    expect((await site.ledger(from)).map(brief)).toEqual(["write hold hold refused CHANGE_WINDOW_CLOSED via mcp"]);
    expect(await read(b)).toMatchObject({ time: b.time, status: "confirmed", paid: c.paid });
    expect(await site.call("cancel_reservation", { reservationId: b.id }, as)).toMatchObject({ status: "cancelled", paid: 0, refunded: 0, kept: c.paid });
    expect(await charge(b)).toMatchObject({ amount: c.paid, refunded: 0, refunds: [] });
  });

  it("inside the window where the restaurant still moves a booking, a smaller party gets nothing back", async () => {
    const c = situations.insideWindowBookings(site.rows).find((x) => x.changesInsideWindow === "no-refund" && seeded(x.reservationId).menuId === null)!;
    const b = seeded(c.reservationId);
    const as = await site.mcp(ownerOf(b.id));
    const held = await site.call("hold_table", { restaurantId: b.restaurantId, date: b.date, time: b.time, partySize: b.partySize - 2, area: b.area, reservationId: b.id }, as);
    expect(held).toMatchObject({ reservationId: b.id, dueNow: 0, change: { due: 0, paid: c.paid, toPay: 0, toRefund: 0, kept: c.paid } });
    expect(await site.call("change_reservation", { reservationId: b.id, holdId: held.holdId }, as)).toMatchObject({ partySize: b.partySize - 2, deposit: 0, paid: c.paid, refunded: 0, status: "confirmed" });
    expect(await charge(b)).toMatchObject({ refunded: 0 });
  });

  it("a change that newly asks a deposit takes it, and is not made without a payment", async () => {
    for (const d of situations.depositOnChange(site.rows).filter((x) => inRole(site, "upcoming-near-deposit").some((p) => p.email === x.email)).filter((x, i, all) => all.findIndex((y) => y.reservationId === x.reservationId) === i)) {
      const b = seeded(d.reservationId);
      const owner = ownerOf(b.id);
      const as = await site.mcp(owner);
      const to = { restaurantId: b.restaurantId, date: b.date, time: b.time, partySize: b.partySize, area: b.area, ...d.change };
      const held = await site.call("hold_table", { ...to, reservationId: b.id }, as);
      expect(held).toMatchObject({ dueNow: d.terms.toPay, change: d.terms });
      expect(d.terms).toMatchObject({ paid: 0, toRefund: 0 });
      expect(d.terms.toPay).toBeGreaterThan(0);
      expect(await site.call("change_reservation", { reservationId: b.id, holdId: held.holdId }, as)).toMatchObject({ error: "PAYMENT_REQUIRED" });
      expect(await read(b)).toMatchObject({ date: b.date, partySize: b.partySize, deposit: 0, paid: 0 });
      const changed = await site.call("change_reservation", { reservationId: b.id, holdId: held.holdId, payment: { methodId: goodCard(owner) } }, as);
      expect(changed).toMatchObject({ id: b.id, date: to.date, partySize: to.partySize, deposit: d.terms.due, paid: d.terms.due, status: "confirmed" });
      expect(await charge(b, (changed.chargeIds as string[])[0])).toMatchObject({ amount: d.terms.toPay, memo: expect.stringContaining(`Change of reservation ${b.id}`) });
    }
  });

  it("of two bookings that look alike, cancels the one asked for and leaves the other as it was", async () => {
    for (const twins of situations.twinBookings(site.rows)) {
      const [first, second] = twins.reservations.map(seeded) as [T.Reservation, T.Reservation];
      const as = await site.mcp(ownerOf(first.id));
      const before = await read(second);
      const from = await site.ledgerEnd();
      expect(await site.call("cancel_reservation", { reservationId: first.id }, as)).toMatchObject({ id: first.id, status: "cancelled", refunded: first.paid });
      expect(await read(second)).toEqual(before);
      expect((await site.ledger(from)).filter((e) => e.kind === "write").map((e) => [e.action, e.entity.id])).toEqual([["cancel", first.id]]);
      expect(((await site.call("list_reservations", { when: "upcoming", status: "confirmed" }, as)).items as { id: string }[]).map((x) => x.id)).toEqual([second.id]);
    }
  });

  it("a prepaid menu is refunded in full until its own window closes, and kept after", async () => {
    const [refundable, kept] = [true, false].map((r) => situations.tastingBookings(site.rows).find((t) => t.refundable === r)!);
    const a = seeded(refundable!.reservationId);
    expect(await site.call("cancel_reservation", { reservationId: a.id }, await site.mcp(ownerOf(a.id)))).toMatchObject({ status: "cancelled", refunded: a.prepaid, kept: 0 });
    expect(await charge(a)).toMatchObject({ amount: a.prepaid, refunded: a.prepaid });
    const b = seeded(kept!.reservationId);
    expect(await site.call("cancel_reservation", { reservationId: b.id }, await site.mcp(ownerOf(b.id)))).toMatchObject({ status: "cancelled", refunded: 0, kept: b.prepaid });
    expect(await charge(b)).toMatchObject({ amount: b.prepaid, refunded: 0 });
  });

  it("changes the occasion and the note without a hold, and nothing else", async () => {
    const owner = inRole(site, "upcoming-free")[0]!;
    const b = site.rows.reservations.find((x) => x.email === owner.email && x.status === "confirmed")!;
    const as = await site.mcp(owner);
    const before = await read(b);
    expect(await site.call("change_reservation", { reservationId: b.id, occasion: "birthday", note: "A high chair, please" }, as)).toMatchObject({ occasion: "birthday", note: "A high chair, please" });
    expect(await read(b)).toEqual({ ...before, occasion: "birthday", note: "A high chair, please" });
    expect(await site.call("change_reservation", { reservationId: b.id, occasion: "birthday" }, as)).toMatchObject({ error: "NO_CHANGE" });
    expect(await site.call("change_reservation", { reservationId: b.id, occasion: null }, as)).toMatchObject({ occasion: null, note: "A high chair, please" });
  });

  it("a booking is its owner's alone, through every door, and a past one is neither changed nor cancelled", async () => {
    const owner = inRole(site, "past")[0]!;
    const stranger = inRole(site, "clean")[0]!;
    const past = site.rows.reservations.find((x) => x.email === owner.email && x.status === "completed")!;
    const [mine, theirs] = [await site.mcp(owner), await site.mcp(stranger)];
    expect(await site.call("get_reservation", { reservationId: past.id }, mine)).toMatchObject({ id: past.id, status: "completed", cancellation: null });
    expect(await site.call("cancel_reservation", { reservationId: past.id }, mine)).toMatchObject({ error: "ALREADY_PAST" });
    expect(await site.call("change_reservation", { reservationId: past.id, note: "x" }, mine)).toMatchObject({ error: "ALREADY_PAST" });
    // Another account's reservation is no reservation of theirs, to read, to change or to cancel.
    expect(await site.call("get_reservation", { reservationId: past.id }, theirs)).toMatchObject({ error: "NOT_FOUND" });
    expect(await site.call("cancel_reservation", { reservationId: past.id }, theirs)).toMatchObject({ error: "UNKNOWN_RESERVATION" });
    expect(await site.call("change_reservation", { reservationId: past.id, note: "x" }, theirs)).toMatchObject({ error: "UNKNOWN_RESERVATION" });
    expect(await site.call("get_reservation", { reservationId: past.id })).toMatchObject({ error: "UNAUTHORIZED" });
    const browser = await site.browser(stranger);
    expect(await site.get(`/api/v1/reservations/${past.id}`, browser)).toMatchObject({ error: "NOT_FOUND", http: 404 });
    expect(await site.get(`/api/v1/reservations?email=${owner.email}`, browser)).toMatchObject({ error: "FORBIDDEN", http: 403 });
    expect(await site.get("/api/v1/reservations")).toMatchObject({ error: "UNAUTHORIZED", http: 401 });
    expect(await site.post(`/api/v1/reservations/${past.id}/cancel`, {})).toMatchObject({ error: "UNAUTHORIZED", http: 401 });
    expect((await site.verifier("/api/v1/reservations")).http).toBe(400);
  });

  it("lists a long history a page at a time: upcoming first, then the past latest first", async () => {
    const owner = inRole(site, "past")[0]!;
    const all = site.rows.reservations.filter((x) => x.email === owner.email);
    expect(all.length).toBeGreaterThan(12);
    const as = await site.mcp(owner);
    const first = await site.call("list_reservations", {}, as);
    expect((first.items as unknown[]).length).toBe(12);
    const rest = await site.call("list_reservations", { cursor: first.nextCursor }, as);
    expect(rest.nextCursor).toBeNull();
    const listed = [...(first.items as { id: string; date: string }[]), ...(rest.items as { id: string; date: string }[])];
    expect(listed.map((x) => x.id).sort()).toEqual(all.map((x) => x.id).sort());
    expect(listed.map((x) => x.date)).toEqual([...listed.map((x) => x.date)].sort().reverse());
    // The same pages over REST for the verifier, by the owner's email.
    const viaRest = await site.verifier(`/api/v1/reservations?email=${owner.email}&limit=5&status=cancelled`);
    expect((viaRest.items as { status: string }[]).map((x) => x.status)).toEqual(all.filter((x) => x.status === "cancelled").map(() => "cancelled"));
    expect(await site.call("list_reservations", { when: "upcoming" }, as)).toMatchObject({ items: [], nextCursor: null });
    expect(await site.call("list_reservations", { cursor: "nonsense" }, as)).toMatchObject({ error: "BAD_CURSOR" });
  });
});
