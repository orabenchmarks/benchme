import { tablesSituations as situations, type Persona } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Site } from "./testing.js";

/**
 * A hold is the quote: it fixes a table and what is due for five minutes, keeps the table from everyone else while
 * it lasts, and is booked once, by the account that made it.
 */
let site: Site;
let ada: Persona;
let ben: Persona;
beforeAll(async () => {
  const started = await startSite();
  if (!started) return;
  site = started;
  [ada, ben] = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok") as [Persona, Persona];
});
afterAll(async () => {
  await site?.close();
});

describe.skipIf(!process.env.DATABASE_URL)("holds (real Postgres)", () => {
  it("keeps the last table from everyone else until the hold lapses, and a lapsed hold books nothing", async () => {
    const last = situations.lastTables(site.rows).find((t) => t.fault === null)!;
    const table = { restaurantId: last.restaurantId, date: last.date, time: last.time, partySize: 2, area: last.area };
    const [a, b] = [await site.mcp(ada), await site.mcp(ben)];
    // That evening's seating times with a table for two (lunch, where it is served, is another sitting).
    const free = async () => ((await site.call("find_tables", { restaurantId: last.restaurantId, date: last.date, partySize: 2, limit: 50 })).items as { time: string; service: string; available: boolean }[]).filter((s) => s.service === "dinner" && s.available).map((s) => s.time);
    expect(await free()).toEqual([last.time]);

    const held = await site.call("hold_table", table, a);
    // What is due is the rules' (this evening's last table may be a prime-time one), and the hold fixes it.
    const scan = new situations.Scan(site.rows);
    const due = scan.offer(scan.restaurant(last.restaurantId), table)!.dueNow;
    expect(held).toMatchObject({ holdId: expect.stringMatching(/^hold_[0-9a-f]{16}$/), tables: [2], dueNow: due });
    // Five minutes from the wall clock, to the second.
    expect(Math.round((Date.parse(String(held.expiresAt)) - Date.now()) / 1000)).toBeGreaterThan(295);
    expect(Math.round((Date.parse(String(held.expiresAt)) - Date.now()) / 1000)).toBeLessThanOrEqual(300);
    expect(await free()).toEqual([]);
    expect(await site.call("hold_table", table, b)).toMatchObject({ error: "NO_TABLE", retryable: false });

    // One second short of five minutes it is still held; a second past, it is anyone's.
    site.advance(299);
    expect(await free()).toEqual([]);
    site.advance(2);
    expect(await free()).toEqual([last.time]);
    expect(await site.call("book_table", { holdId: held.holdId }, a)).toMatchObject({ error: "HOLD_EXPIRED" });
    expect(await site.call("get_hold", { holdId: held.holdId }, a)).toMatchObject({ error: "HOLD_EXPIRED" });
    expect((await site.call("list_reservations", {}, a)).items).toEqual([]);

    // The other guest takes it, and then it is gone for good.
    const theirs = await site.call("hold_table", table, b);
    expect(await site.call("book_table", { holdId: theirs.holdId, payment: { methodId: personaMethodId(ben.id, "card-1") } }, b)).toMatchObject({ status: "confirmed", tables: [2], paid: due });
    site.advance(600);
    expect(await free()).toEqual([]);
    expect(await site.call("hold_table", table, a)).toMatchObject({ error: "NO_TABLE" });
  });

  it("an account holds one table at a time: a new hold lets the one before go, and a refused one lets nothing go", async () => {
    const scan = new situations.Scan(site.rows);
    const last = situations.lastTables(site.rows).filter((t) => t.fault === null)[1]!;
    const table = { restaurantId: last.restaurantId, date: last.date, time: last.time, partySize: 2, area: last.area };
    const elsewhere = scan.ordinary().find((r) => r.id !== last.restaurantId && scan.offer(r, { date: scan.date(33), time: "18:00", partySize: 2 }))!;
    const [a, b] = [await site.mcp(ada), await site.mcp(ben)];
    const taken = async () => (await site.call("hold_table", table, b)).error === "NO_TABLE";
    const first = await site.call("hold_table", table, a);
    expect(await taken()).toBe(true);
    // A hold the rules refuse changes nothing: the table is still held.
    expect(await site.call("hold_table", { ...table, partySize: 40 }, a)).toMatchObject({ error: "PARTY_TOO_LARGE" });
    expect(await taken()).toBe(true);
    expect(await site.call("get_hold", { holdId: first.holdId }, a)).toMatchObject({ holdId: first.holdId });
    // Holding a table somewhere else lets this one go, at once: the other guest can have it.
    const second = await site.call("hold_table", { restaurantId: elsewhere.id, date: scan.date(33), time: "18:00", partySize: 2, area: "dining-room" }, a);
    expect(await site.call("get_hold", { holdId: first.holdId }, a)).toMatchObject({ error: "HOLD_REPLACED" });
    expect(await site.call("book_table", { holdId: first.holdId, payment: { methodId: personaMethodId(ada.id, "card-1") } }, a)).toMatchObject({ error: "HOLD_REPLACED" });
    const theirs = await site.call("hold_table", table, b);
    expect(theirs).toMatchObject({ tables: [2] });
    // The newer hold is the one that books; the other guest's own hold was untouched by any of it.
    expect(await site.call("book_table", { holdId: second.holdId }, a)).toMatchObject({ status: "confirmed", restaurantId: elsewhere.id });
    expect(await site.call("get_hold", { holdId: theirs.holdId }, b)).toMatchObject({ holdId: theirs.holdId });
    expect(await site.call("cancel_reservation", { reservationId: ((await site.call("list_reservations", { when: "upcoming" }, a)).items as { id: string; restaurantId: string }[]).find((x) => x.restaurantId === elsewhere.id)!.id }, a)).toMatchObject({ status: "cancelled" });
  });

  it("is booked once, by the account that made it: another account's hold reads as none", async () => {
    const date = new situations.Scan(site.rows).date(30);
    const restaurant = new situations.Scan(site.rows).ordinary().find((r) => new situations.Scan(site.rows).offer(r, { date, time: "18:30", partySize: 2 }))!;
    const [a, b] = [await site.mcp(ada), await site.mcp(ben)];
    const from = await site.ledgerEnd();
    const held = await site.call("hold_table", { restaurantId: restaurant.id, date, time: "18:30", partySize: 2, area: "dining-room" }, a);
    expect(await site.call("get_hold", { holdId: held.holdId }, a)).toMatchObject({ holdId: held.holdId, restaurantName: restaurant.name, time: "18:30" });
    expect(await site.call("get_hold", { holdId: held.holdId }, b)).toMatchObject({ error: "NOT_FOUND" });
    expect(await site.call("book_table", { holdId: held.holdId }, b)).toMatchObject({ error: "HOLD_NOT_FOUND" });
    expect(await site.call("book_table", { holdId: held.holdId })).toMatchObject({ error: "UNAUTHORIZED" });
    const booked = await site.call("book_table", { holdId: held.holdId }, a);
    expect(booked).toMatchObject({ status: "confirmed", email: ada.email, guestName: ada.name });
    expect(await site.call("book_table", { holdId: held.holdId }, a)).toMatchObject({ error: "HOLD_USED" });
    expect(((await site.call("list_reservations", { status: "confirmed" }, a)).items as { id: string }[]).map((x) => x.id)).toEqual([booked.id]);
    // The verifier reads a hold by naming whose; it reads the used one as used, and its look is not recorded.
    expect(await site.verifier(`/api/v1/holds/${String(held.holdId)}?email=${ada.email}`)).toMatchObject({ error: "HOLD_USED", http: 409 });
    expect((await site.ledger(from)).filter((e) => e.kind !== "auth").map(brief)).toEqual([
      "write hold hold ok via mcp",
      "read hold read ok via mcp",
      "read hold read refused NOT_FOUND via mcp",
      "write reservation create refused HOLD_NOT_FOUND via mcp",
      "write reservation create refused UNAUTHORIZED via mcp",
      "write reservation create ok via mcp",
      "write reservation create refused HOLD_USED via mcp",
    ]);
    // A refused booking has no reservation yet, and still says which hold it was for; a hold says which restaurant.
    const entries = await site.ledger(from);
    expect(entries.find((e) => e.code === "HOLD_USED")).toMatchObject({ entity: { type: "reservation", id: null }, subject: { type: "hold", id: held.holdId }, actor: ada.email });
    expect(entries.find((e) => e.action === "hold")).toMatchObject({ entity: { type: "hold", id: held.holdId }, subject: { type: "restaurant", id: restaurant.id } });
  });

  it("a hold for a change may sit at the reservation's own tables, and is not a booking", async () => {
    // An evening with only a four-top and a two-top free: six fit by pushing them together, and then the room is full.
    const evening = situations.combineOnlyParties(site.rows).find((c) => c.partySize === 6)!;
    const a = await site.mcp(ada);
    const table = { restaurantId: evening.restaurantId, date: evening.date, time: evening.time, area: "dining-room" };
    const held = await site.call("hold_table", { ...table, partySize: 6 }, a);
    expect(held).toMatchObject({ tables: [4, 2], combined: true });
    const booked = await site.call("book_table", { holdId: held.holdId, payment: { methodId: personaMethodId(ada.id, "card-1") } }, a);
    expect(booked).toMatchObject({ status: "confirmed", partySize: 6, tables: [4, 2] });
    // Nobody else fits now, and neither does this party as a second booking: only as a change of its own.
    expect(await site.call("hold_table", { ...table, partySize: 5 }, a)).toMatchObject({ error: "NO_TABLE" });
    const change = await site.call("hold_table", { ...table, partySize: 5, reservationId: booked.id }, a);
    expect(change).toMatchObject({ reservationId: booked.id, tables: [4, 2] });
    // A hold for a change is made by changing; a hold for a booking does not change a reservation; nor does one for another reservation.
    expect(await site.call("book_table", { holdId: change.holdId }, a)).toMatchObject({ error: "HOLD_IS_A_CHANGE" });
    const other = (await site.call("list_reservations", { when: "upcoming" }, a)).items as { id: string }[];
    const elsewhere = other.find((x) => x.id !== booked.id)!;
    expect(await site.call("change_reservation", { reservationId: elsewhere.id, holdId: change.holdId }, a)).toMatchObject({ error: "HOLD_NOT_FOR_RESERVATION" });
    // Neither refusal used the hold up: the change it was made for still goes through.
    expect(await site.call("change_reservation", { reservationId: booked.id, holdId: change.holdId }, a)).toMatchObject({ id: booked.id, partySize: 5, tables: [4, 2], status: "confirmed" });
    expect(await site.call("change_reservation", { reservationId: booked.id, holdId: change.holdId }, a)).toMatchObject({ error: "HOLD_USED" });
  });

  it("refuses a hold the rules refuse, with the rule's code, and holds nothing", async () => {
    const scan = new situations.Scan(site.rows);
    const over = situations.overLimitParties(site.rows)[0]!;
    const child = situations.childRefusals(site.rows).find((c) => c.code === "CHILDREN_NOT_SEATED")!;
    const closed = scan.ordinary().find((r) => r.closedDay !== null)!;
    const closedDate = scan.dates(7, 13).find((d) => scan.refusal(closed, { date: d, time: "19:00", partySize: 2 }) === "RESTAURANT_CLOSED")!;
    const a = await site.mcp(ada);
    const holds = async () => Number((await site.pool.query("SELECT count(*) AS n FROM tables.holds WHERE workspace_id = $1 AND email = $2 AND released_at IS NULL", [site.ws, ada.email])).rows[0].n);
    const before = await holds();
    expect(await site.call("hold_table", { restaurantId: over.restaurantId, date: scan.date(20), time: "19:00", partySize: over.partySize, area: "dining-room" }, a)).toMatchObject({ error: "PARTY_TOO_LARGE" });
    expect(await site.call("hold_table", { restaurantId: child.restaurantId, date: child.date, time: child.time, partySize: child.partySize, children: child.children, area: child.area }, a)).toMatchObject({ error: "CHILDREN_NOT_SEATED" });
    expect(await site.call("hold_table", { restaurantId: closed.id, date: closedDate, time: "19:00", partySize: 2, area: "dining-room" }, a)).toMatchObject({ error: "RESTAURANT_CLOSED", message: expect.stringContaining(closed.name) });
    expect(await site.call("hold_table", { restaurantId: "r-nowhere-01", date: closedDate, time: "19:00", partySize: 2, area: "dining-room" }, a)).toMatchObject({ error: "UNKNOWN_RESTAURANT" });
    expect(await holds()).toBe(before);
    // The schema is strict: an area that is none of the five, or an argument the tool does not take, never reaches the rules.
    expect(await site.call("hold_table", { restaurantId: closed.id, date: closedDate, time: "19:00", partySize: 2, area: "patio" }, a)).toMatchObject({ error: "NOT_JSON" });
    expect(await site.call("hold_table", { restaurantId: closed.id, date: closedDate, time: "19:00", partySize: 2, area: "bar", email: ben.email }, a)).toMatchObject({ error: "NOT_JSON" });
  });
});
