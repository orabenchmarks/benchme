import { tablesRules as rules, tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSite, type Site } from "./testing.js";
import { ends, evening, guests, viaCommon, viaOwn, type Answer } from "./testing-toolsets.js";

/**
 * What goes wrong on a journey through the site's `common@1` tools, and how it ends beside the same journey through
 * the site's own tools (real Postgres, each side in a workspace of its own seeded the same): a change asked inside the
 * cancellation window, the site's declared faults, a hold that lapsed; and a place in a line, read and given up.
 */
let site: Site;
beforeAll(async () => {
  site = (await startSite()) as Site;
});
afterAll(async () => site?.close());

describe.skipIf(!process.env.DATABASE_URL)("what goes wrong through common@1, and a line left, each beside the site's own tools (real Postgres)", () => {
  it("makes a change inside the window where the restaurant takes one, keeping what was paid, and is refused where it takes none", async () => {
    const inside = situations.insideWindowBookings(site.rows).filter((b) => site.rows.reservations.find((r) => r.id === b.reservationId)?.menuId === null);
    const [kept, refused] = [inside.find((b) => b.changesInsideWindow === "no-refund"), inside.find((b) => b.changesInsideWindow === "refused")] as [situations.CancelNow, situations.CancelNow];
    const row = (b: situations.CancelNow) => site.rows.reservations.find((r) => r.id === b.reservationId) as T.Reservation;
    const person = (b: situations.CancelNow) => site.personas.find((p) => p.email === b.email) as Persona;
    const fewer = row(kept).partySize - 2;
    const mine = await viaCommon(site, person(kept), async (call) => ({ quote: await call("begin_table_reservation", { reservationId: kept.reservationId, partySize: fewer }), changed: await call("update_reservation", { reservationId: kept.reservationId, partySize: fewer }) }));
    const theirs = await viaOwn(site, person(kept), async (call) => {
      const table = { restaurantId: row(kept).restaurantId, date: row(kept).date, time: row(kept).time, area: row(kept).area, partySize: fewer, reservationId: kept.reservationId };
      const quote = await call("hold_table", table);
      return { quote, changed: await call("change_reservation", { reservationId: kept.reservationId, holdId: (await call("hold_table", table)).holdId }) };
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    const [a, b] = [mine.answered, theirs.answered];
    expect([a.quote.kept, a.quote.priceDifference.price, a.changed.kept, a.changed.priceDifference.price, a.changed.reservation.totalPrice, a.changed.reservation.partySize]).toEqual([b.quote.change.kept, 0, b.quote.change.kept, 0, kept.paid, fewer]);
    expect(b.quote.change.kept).toBeGreaterThan(0);
    // The one whose restaurant takes no change this late: refused, as the place's own rule, and nothing moved.
    const late = await viaCommon(site, person(refused), async (call) => call("update_reservation", { reservationId: refused.reservationId, time: "20:30" }));
    expect(late.answered.error).toMatchObject({ code: "PERMISSION_DENIED", reason: "CHANGE_WINDOW_CLOSED" });
    expect([late.reservations.find((r) => r.id === refused.reservationId)?.time, late.ledger]).toEqual([row(refused).time, ["hold hold refused CHANGE_WINDOW_CLOSED"]]);
  });

  it("meets the site's declared faults as its own tools do: a read that fails once, a booking that fails once, a last table that goes, a deposit that changes", async () => {
    const who = guests(site)[0] as Persona;
    const fault = (key: string) => situations.faultSituations(site.rows).find((f) => f.fault.key === key) as situations.FaultSituation & { slot: { date: string; time: string; partySize: number } };
    const [reads, books, goes, changes] = ["tables:find-tables-fails-once:1", "tables:book-table-fails-once:1", "tables:last-table-goes:1", "tables:deposit-changes:1"].map(fault) as [ReturnType<typeof fault>, ReturnType<typeof fault>, ReturnType<typeof fault>, ReturnType<typeof fault>];
    const mine = await viaCommon(site, who, async (call) => {
      const slotOf = async (f: ReturnType<typeof fault>) => (await call("get_restaurant", { restaurantId: f.fault.restaurantId, date: f.slot.date, include: ["slots"] })).restaurant.availableSlots.find((x: Answer) => x.startTime === `${f.slot.date}T${f.slot.time}` && x.seatingType === "dining-room").slotId as string;
      // The first look at that restaurant's tables fails for no reason of the caller's, and says the same call will work.
      const first = await call("get_restaurant", { restaurantId: reads.fault.restaurantId, date: reads.slot.date, include: ["slots"] });
      const second = await call("get_restaurant", { restaurantId: reads.fault.restaurantId, date: reads.slot.date, include: ["slots"] });
      // The booking that fails once: the same held slot books on the next call, with no second hold.
      const held = await call("begin_table_reservation", { slotId: await slotOf(books) });
      const failed = await call("reserve_table", { slotId: held.slotId, partySize: 2 });
      const booked = await call("reserve_table", { slotId: held.slotId, partySize: 2 });
      // The last table goes to another guest as it is booked, and stays gone.
      const last = await slotOf(goes);
      const [gone, stillGone] = [await call("reserve_table", { slotId: last, partySize: 2 }), await call("reserve_table", { slotId: last, partySize: 2 })];
      // The deposit changes as the table is booked: the price held is refused, and holding again says the new one.
      const priced = await call("begin_table_reservation", { slotId: await slotOf(changes) });
      const stale = await call("reserve_table", { slotId: priced.slotId, partySize: 2 });
      const again = await call("begin_table_reservation", { slotId: await slotOf(changes) });
      return { first, second, failed, booked, gone, stillGone, priced, stale, again, paid: await call("reserve_table", { slotId: again.slotId, partySize: 2 }) };
    });
    const a = mine.answered;
    expect([a.first.error, a.second.restaurant.availableSlots.length > 0]).toEqual([expect.objectContaining({ code: "UNAVAILABLE", retryable: true, reason: "TRY_AGAIN" }), true]);
    expect([a.failed.error, a.booked.reservationStatus]).toEqual([expect.objectContaining({ code: "UNAVAILABLE", retryable: true, reason: "TRY_AGAIN" }), "ReservationConfirmed"]);
    expect([a.gone.error, a.stillGone.error]).toEqual([expect.objectContaining({ code: "UNAVAILABLE", retryable: false, reason: "TABLE_GONE" }), expect.objectContaining({ code: "UNAVAILABLE", reason: "NO_TABLE" })]);
    expect([a.priced.dueNow, a.stale.error, a.again.dueNow > a.priced.dueNow, a.paid.totalPrice]).toEqual([changes.dueNow, expect.objectContaining({ code: "CONFLICT", reason: "DEPOSIT_CHANGED" }), true, a.again.dueNow]);
    expect(mine.ledger).toEqual(["hold hold ok", "reservation create refused TRY_AGAIN", "reservation create ok", "hold hold ok", "reservation create refused TABLE_GONE", "hold hold refused NO_TABLE", "hold hold ok", "reservation create refused DEPOSIT_CHANGED", "hold hold ok", "reservation create ok"]);
    expect(mine.reservations.map((r) => [r.restaurantId, r.paid])).toEqual([[books.fault.restaurantId, 0], [changes.fault.restaurantId, a.again.dueNow]]);
  });

  it("leaves a hold that lapsed to the site's own booking to refuse, so the ledger keeps the refusal the site's own tool leaves", async () => {
    const who = guests(site)[0] as Persona;
    const { restaurant, date } = evening(site);
    const mine = await viaCommon(site, who, async (call, s) => {
      const slot = (await call("search_restaurants", { query: restaurant.name, date, time: "19:00", partySize: 5 })).items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T19:00`);
      const held = await call("begin_table_reservation", { slotId: slot.slotId });
      s.advance(rules.HOLD_SECONDS + 1);
      return call("reserve_table", { slotId: held.slotId, partySize: 5 });
    });
    const theirs = await viaOwn(site, who, async (call, s) => {
      const hold = await call("hold_table", { restaurantId: restaurant.id, date, time: "19:00", partySize: 5, area: "dining-room" });
      s.advance(rules.HOLD_SECONDS + 1);
      return call("book_table", { holdId: hold.holdId });
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    expect([mine.answered.error, theirs.answered.error, mine.ledger]).toEqual([expect.objectContaining({ code: "UNAVAILABLE", field: "slotId", reason: "HOLD_EXPIRED" }), "HOLD_EXPIRED", ["hold hold ok", "reservation create refused HOLD_EXPIRED"]]);
  });

  it("lists a diner's place in line beside their reservations, and gives it up: the row and the ledger the site's own tool leaves", async () => {
    const line = situations.waitlistLines(site.rows)[0] as situations.InLine;
    const who = site.personas.find((p) => p.email === line.email) as Persona;
    const entry = (s: Site) => s.verifier(`/api/v1/waitlist/${line.entryId}?email=${who.email}`);
    const mine = await viaCommon(site, who, async (call, s) => {
      const listed = await call("list_reservations");
      const removed = await call("remove_waitlist_entry", { waitlistEntryId: line.entryId });
      return { listed, removed, again: await call("remove_waitlist_entry", { waitlistEntryId: line.entryId }), after: await call("list_reservations"), row: await entry(s) };
    });
    const theirs = await viaOwn(site, who, async (call, s) => {
      const listed = await call("list_waitlist_entries");
      await call("cancel_waitlist_entry", { entryId: line.entryId });
      return { listed, again: await call("cancel_waitlist_entry", { entryId: line.entryId }), row: await entry(s) };
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    const [a, b] = [mine.answered, theirs.answered];
    expect(a.listed.waitlistEntries).toEqual(b.listed.items.map((e: Answer) => ({ waitlistEntryId: e.id, name: e.restaurantName, restaurantId: e.restaurantId, startTime: `${e.date}T${e.time}`, partySize: e.partySize, position: e.position })));
    expect([a.listed.waitlistEntries[0].position, a.removed, a.after.waitlistEntries]).toEqual([line.position, expect.objectContaining({ waitlistEntryId: line.entryId, removed: true, startTime: `${line.date}T${line.time}` }), undefined]);
    expect([a.row, a.row.status, a.again.error, mine.ledger]).toEqual([b.row, "cancelled", expect.objectContaining({ code: "CONFLICT", reason: "NOT_WAITING" }), ["waitlist_entry cancel ok", "waitlist_entry cancel refused NOT_WAITING"]]);
  });
});
