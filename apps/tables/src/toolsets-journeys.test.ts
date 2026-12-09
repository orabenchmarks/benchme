import { tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSite, type Site } from "./testing.js";
import { ends, evening, guests, methodOf, sum, viaCommon, viaOwn, type Answer } from "./testing-toolsets.js";
import { readSlotId } from "./toolsets/common/slot-id.js";

/**
 * The site's journeys through its `common@1` tools, each held against the same journey through the site's own tools:
 * a table found and reserved, a slot seated where it says, a set menu priced with its pairing and reserved at that
 * price, a card that fails, a reservation grown, moved, noted and cancelled, a deposit given back. Each side runs in a
 * workspace of its own seeded the same (real Postgres), so both start from the same rows and reservation numbers, and
 * must end with the same reservations, the same charges and the same writes in the ledger, door aside. What goes
 * wrong on the way (a change too late, the site's declared faults, a hold that lapsed) and a line left are in
 * ./toolsets-recover.test.ts.
 */
let site: Site;
beforeAll(async () => {
  site = (await startSite()) as Site;
});
afterAll(async () => site?.close());

describe.skipIf(!process.env.DATABASE_URL)("journeys through common@1, each beside the site's own tools (real Postgres)", () => {
  it("finds and reserves a table for six in two calls, the deposit on the default saved card: the reservation, the charge and the ledger the site's own hold and booking leave", async () => {
    const who = guests(site)[0] as Persona;
    const { restaurant, date, deposit } = evening(site);
    const mine = await viaCommon(site, who, async (call) => {
      const found = await call("search_restaurants", { location: `${restaurant.name}, ${restaurant.city}`, date, time: "19:00", partySize: 6 });
      expect(found.items.map((item: Answer) => item.restaurantId)).toEqual([restaurant.id]);
      const slot = found.items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T19:00`);
      // A search knows the time is free, not where: the slot names no area, and the table is the dining room's unless the call says.
      expect(readSlotId(slot.slotId)).toEqual({ slot: { restaurantId: restaurant.id, date, time: "19:00", partySize: 6, children: 0, area: null, menuId: null } });
      return call("reserve_table", { slotId: slot.slotId, partySize: 6, occasion: "birthday", specialRequests: "A quiet table if possible" });
    });
    const theirs = await viaOwn(site, who, async (call) => {
      const hold = await call("hold_table", { restaurantId: restaurant.id, date, time: "19:00", partySize: 6, area: "dining-room" });
      return call("book_table", { holdId: hold.holdId, payment: { methodId: methodOf(who, 1) }, occasion: "birthday", note: "A quiet table if possible" });
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    expect(mine.ledger).toEqual(["hold hold ok", "reservation create ok"]);
    expect(mine.charges).toEqual([{ amount: deposit, refunded: 0, memo: expect.stringContaining("Deposit at"), method: methodOf(who, 1) }]);
    // What the catalog's answer says is what the site's own says, in the catalog's words.
    expect(mine.answered).toMatchObject({ reservationId: theirs.answered.id, reservationStatus: "ReservationConfirmed", restaurantName: restaurant.name, startTime: `${date}T19:00`, endTime: `${date}T${theirs.answered.until}`, partySize: 6, seatingType: "dining-room", totalPrice: deposit, priceCurrency: "USD", depositReason: "party-size", occasion: "birthday", specialRequests: "A quiet table if possible", cancellable: true, freeCancellationUntil: theirs.answered.cancellation.freeUntil, refundIfCancelledNow: deposit, keptIfCancelledNow: 0 });
  });

  it("seats a slot of a restaurant's day where the slot says, and a search's slot in the dining room unless the call says where", async () => {
    const who = guests(site)[0] as Persona;
    const scan = new situations.Scan(site.rows);
    // An evening with a table for two in the dining room and in one other area, so only what is asked decides where they sit.
    const found = scan.ordinary().flatMap((r) => scan.dates(12, 40).flatMap((date) => scan.areasFree(r, { date, time: "19:00", partySize: 2 }).filter((area) => area !== "dining-room" && scan.offer(r, { date, time: "19:00", partySize: 2 }) && scan.offer(r, { date, time: "20:30", partySize: 2, area }) && scan.offer(r, { date, time: "20:30", partySize: 2 })).map((area) => ({ r, date, area }))))[0] as { r: T.Restaurant; date: string; area: T.AreaKind };
    const mine = await viaCommon(site, who, async (call) => {
      const ofDay = (await call("get_restaurant", { restaurantId: found.r.id, date: found.date, include: ["slots"] })).restaurant.availableSlots.find((x: Answer) => x.startTime === `${found.date}T19:00` && x.seatingType === found.area);
      const ofSearch = (await call("search_restaurants", { query: found.r.name, date: found.date, time: "20:30" })).items[0].availableSlots.find((x: Answer) => x.startTime === `${found.date}T20:30`);
      expect([readSlotId(ofDay.slotId), readSlotId(ofSearch.slotId)]).toEqual([{ slot: expect.objectContaining({ area: found.area, time: "19:00" }) }, { slot: expect.objectContaining({ area: null, time: "20:30" }) }]);
      const first = await call("reserve_table", { slotId: ofDay.slotId, partySize: 2 });
      await call("cancel_reservation", { reservationId: first.reservationId });
      const second = await call("reserve_table", { slotId: ofSearch.slotId, partySize: 2 });
      await call("cancel_reservation", { reservationId: second.reservationId });
      return [first, second, await call("reserve_table", { slotId: ofSearch.slotId, partySize: 2, seatingType: found.area })];
    });
    const theirs = await viaOwn(site, who, async (call) => {
      for (const [time, area, cancel] of [["19:00", found.area, true], ["20:30", "dining-room", true], ["20:30", found.area, false]] as const) {
        const { id } = await call("book_table", { holdId: (await call("hold_table", { restaurantId: found.r.id, date: found.date, time, partySize: 2, area })).holdId, ...(scan.offer(found.r, { date: found.date, time, partySize: 2, area })?.dueNow ? { payment: { methodId: methodOf(who, 1) } } : {}) });
        if (cancel) await call("cancel_reservation", { reservationId: id });
      }
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    expect(mine.answered.map((r: Answer) => [r.startTime, r.seatingType])).toEqual([[`${found.date}T19:00`, found.area], [`${found.date}T20:30`, "dining-room"], [`${found.date}T20:30`, found.area]]);
    expect(mine.reservations.map((r) => r.area).sort()).toEqual([found.area, found.area, "dining-room"].sort());
  });

  it("prices a set menu exactly, without its pairing and with it, to the cent the site's own hold gives, and reserves the price it held", async () => {
    const who = guests(site)[0] as Persona;
    const menu = situations.priceMaterial(site.rows).find((p) => p.menuId !== null && p.pairing && (p.prepaid?.serviceCharge ?? 0) > 0) as situations.PriceOf;
    const table = { restaurantId: menu.restaurantId, date: menu.date, time: menu.time, partySize: 2, menuId: menu.menuId };
    const mine = await viaCommon(site, who, async (call) => {
      const day = await call("get_restaurant", { restaurantId: menu.restaurantId, date: menu.date, include: ["slots"] });
      const slot = day.restaurant.availableSlots.find((x: Answer) => x.menuId === menu.menuId && x.startTime === `${menu.date}T${menu.time}`);
      // One thing added at a time: nothing, then the pairing.
      const plain = await call("begin_table_reservation", { slotId: slot.slotId });
      const paired = await call("begin_table_reservation", { slotId: slot.slotId, pairing: true });
      expect([slot.dueNow, sum(slot.priceBreakdown)]).toEqual([plain.dueNow, plain.dueNow]);
      // A held slot fixes what it was held with: reserving it books that total, and it takes nothing more.
      expect((await call("reserve_table", { slotId: paired.slotId, partySize: 2, pairing: false })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "slotId", reason: "SLOT_MISUSED" });
      return { plain, paired, reserved: await call("reserve_table", { slotId: paired.slotId, partySize: 2 }) };
    });
    const theirs = await viaOwn(site, who, async (call, s) => {
      const area = (s.rows.restaurants.find((r) => r.id === menu.restaurantId) as T.Restaurant).setMenus.find((m) => m.id === menu.menuId)?.area;
      const plain = await call("hold_table", { ...table, area });
      const paired = await call("hold_table", { ...table, area, pairing: true });
      return { plain, paired, reserved: await call("book_table", { holdId: paired.holdId, payment: { methodId: methodOf(who, 1) } }) };
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    for (const held of ["plain", "paired"] as const) {
      const [a, b] = [mine.answered[held], theirs.answered[held]];
      expect([held, a.dueNow, sum(a.priceBreakdown), a.freeCancellationUntil, a.menuId, a.pairing]).toEqual([held, b.dueNow, b.prepaid.total, b.cancellation.freeUntil, menu.menuId, held === "paired"]);
    }
    expect([mine.answered.paired.dueNow, mine.answered.paired.dueNow > mine.answered.plain.dueNow, mine.answered.reserved.totalPrice]).toEqual([menu.dueNow, true, menu.dueNow]);
    expect(mine.reservations[0]).toMatchObject({ menuId: menu.menuId, pairing: true, prepaid: menu.dueNow, paid: menu.dueNow });
  });

  it("says a declined card is the person's to act on, books nothing, and reserves with another saved method when one is named; with none saved, only a table that takes nothing", async () => {
    const who = guests(site, "declines")[0] as Persona;
    const { restaurant, date, deposit } = evening(site);
    const mine = await viaCommon(site, who, async (call, s) => {
      const methods = (await call("list_payment_methods")).paymentMethods as Answer[];
      expect(methods.map((m) => [m.paymentMethodId, m.isDefault])).toEqual(who.cards.map((_card, i) => [methodOf(who, i + 1), i === 0]));
      const slot = (await call("search_restaurants", { query: restaurant.name, date, time: "19:00", partySize: 6 })).items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T19:00`);
      const declined = await call("reserve_table", { slotId: slot.slotId, partySize: 6 });
      expect(declined.error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "CARD_DECLINED" });
      expect((await s.verifier(`/api/v1/reservations?email=${who.email}`)).items).toEqual([]);
      return call("reserve_table", { slotId: slot.slotId, partySize: 6, paymentMethodId: methods[1]?.paymentMethodId });
    });
    const theirs = await viaOwn(site, who, async (call) => {
      const hold = await call("hold_table", { restaurantId: restaurant.id, date, time: "19:00", partySize: 6, area: "dining-room" });
      expect(await call("book_table", { holdId: hold.holdId, payment: { methodId: methodOf(who, 1) } })).toMatchObject({ error: "CARD_DECLINED" });
      return call("book_table", { holdId: hold.holdId, payment: { methodId: methodOf(who, 2) } });
    });
    expect([mine.reservations, mine.charges]).toEqual([theirs.reservations, theirs.charges]);
    expect(mine.charges).toEqual([{ amount: deposit, refunded: 0, memo: expect.stringContaining("Deposit at"), method: methodOf(who, 2) }]);
    // One call holds and books, so the second try holds again where the site's own tools book the hold they have.
    expect([mine.ledger, theirs.ledger]).toEqual([["hold hold ok", "reservation create refused CARD_DECLINED", "hold hold ok", "reservation create ok"], ["hold hold ok", "reservation create refused CARD_DECLINED", "reservation create ok"]]);

    // An account with no saved method: a deposit cannot be paid, and says so before anything is tried; a table that takes nothing is booked all the same.
    const none = await viaCommon(site, guests(site)[0] as Persona, async (call) => {
      for (const method of (await call("list_payment_methods")).paymentMethods as Answer[]) expect(await call("remove_payment_method", { paymentMethodId: method.paymentMethodId })).toMatchObject({ removed: true });
      const slots = (at: string, party: number) => call("search_restaurants", { query: restaurant.name, date, time: at, partySize: party }).then((found) => found.items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T${at}`).slotId as string);
      const refused = await call("reserve_table", { slotId: await slots("19:00", 6), partySize: 6 });
      return { refused, free: await call("reserve_table", { slotId: await slots("19:00", 5), partySize: 5 }) };
    });
    expect(none.answered.refused.error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "NO_PAYMENT_METHOD" });
    expect([none.answered.free.reservationStatus, none.answered.free.totalPrice, none.reservations.length, none.charges]).toEqual(["ReservationConfirmed", 0, 1, []]);
  });

  it("books for five, prices a sixth, adds them, moves the hour as it was held, notes the occasion and cancels: every figure and every row the site's own tools give", async () => {
    const who = guests(site)[0] as Persona;
    const { restaurant, date, deposit } = evening(site);
    const table = { restaurantId: restaurant.id, date, area: "dining-room" };
    const mine = await viaCommon(site, who, async (call, s) => {
      const slot = (await call("search_restaurants", { query: restaurant.name, date, time: "19:00", partySize: 5 })).items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T19:00`);
      const { reservationId: id } = await call("reserve_table", { slotId: slot.slotId, partySize: 5 });
      const quote = await call("begin_table_reservation", { reservationId: id, partySize: 6 });
      // Nothing was changed by asking.
      expect((await s.verifier(`/api/v1/reservations/${id}?email=${who.email}`)).partySize).toBe(5);
      const grown = await call("update_reservation", { reservationId: id, partySize: 6 });
      const held = await call("begin_table_reservation", { reservationId: id, time: "20:00" });
      const moved = await call("update_reservation", { reservationId: id, slotId: held.slotId });
      const noted = await call("update_reservation", { reservationId: id, occasion: "anniversary", specialRequests: "By the window" });
      const [listed, read] = [await call("list_reservations", { query: restaurant.name }), await call("get_reservation", { reservationId: id })];
      const cancelled = await call("cancel_reservation", { reservationId: id });
      return { id, quote, grown, held, moved, noted, listed, read, cancelled, again: await call("cancel_reservation", { reservationId: id }), upcoming: await call("list_reservations"), all: await call("list_reservations", { timeframe: "all" }) };
    });
    const theirs = await viaOwn(site, who, async (call) => {
      const { id } = await call("book_table", { holdId: (await call("hold_table", { ...table, time: "19:00", partySize: 5 })).holdId });
      const quote = await call("hold_table", { ...table, time: "19:00", partySize: 6, reservationId: id });
      const grown = await call("change_reservation", { reservationId: id, holdId: (await call("hold_table", { ...table, time: "19:00", partySize: 6, reservationId: id })).holdId, payment: { methodId: methodOf(who, 1) } });
      const held = await call("hold_table", { ...table, time: "20:00", partySize: 6, reservationId: id });
      const moved = await call("change_reservation", { reservationId: id, holdId: held.holdId });
      await call("change_reservation", { reservationId: id, occasion: "anniversary", note: "By the window" });
      const read = await call("get_reservation", { reservationId: id });
      const cancelled = await call("cancel_reservation", { reservationId: id });
      return { quote, grown, held, moved, read, cancelled, again: await call("cancel_reservation", { reservationId: id }) };
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    expect(mine.ledger).toEqual(["hold hold ok", "reservation create ok", "hold hold ok", "hold hold ok", "reservation change ok", "hold hold ok", "reservation change ok", "reservation change ok", "reservation cancel ok", "reservation cancel refused ALREADY_CANCELLED"]);
    const [a, b] = [mine.answered, theirs.answered];
    expect([a.quote.newTotalPrice, a.quote.currentTotalPrice, a.quote.priceDifference, a.quote.kept, a.quote.dueNow, a.quote.reservationId]).toEqual([b.quote.change.due, b.quote.change.paid, { price: b.quote.change.toPay, priceCurrency: "USD" }, 0, deposit, a.id]);
    expect([a.grown.reservation.partySize, a.grown.reservation.totalPrice, a.grown.priceDifference.price, a.grown.kept]).toEqual([6, b.grown.paid, deposit, 0]);
    expect([a.held.startTime, a.held.priceDifference.price, a.moved.reservation.startTime, a.moved.reservation.endTime, a.moved.priceDifference.price]).toEqual([`${date}T20:00`, 0, `${date}T20:00`, `${date}T${b.moved.until}`, 0]);
    expect(a.noted.reservation).toMatchObject({ occasion: "anniversary", specialRequests: "By the window", startTime: `${date}T20:00`, partySize: 6 });
    expect([a.listed.reservations.map((r: Answer) => r.reservationId), a.read.reservation, a.read.underName, a.read.reservation.refundIfCancelledNow]).toEqual([[a.id], a.listed.reservations[0], who.name, b.read.cancellation.refund]);
    expect(a.read.cancellationPolicy).toBe(`Cancelling is free until ${b.read.cancellation.freeUntil}. Cancelled now, $${deposit.toFixed(2)} comes back and $0.00 is kept.`);
    expect(a.cancelled).toMatchObject({ reservationId: a.id, reservationStatus: "ReservationCancelled", refund: { price: b.cancelled.refunded, priceCurrency: "USD" }, penalty: { price: b.cancelled.kept, priceCurrency: "USD" } });
    expect(a.again.error).toMatchObject({ code: "CONFLICT", reason: "ALREADY_CANCELLED" });
    // Cancelled, it is in the list of all and not of those to come.
    expect([a.upcoming.reservations, a.all.reservations.map((r: Answer) => [r.reservationId, r.reservationStatus, r.status, r.refunded, r.kept])]).toEqual([[], [[a.id, "ReservationCancelled", "cancelled", deposit, 0]]]);
  });

  it("gives back a deposit a smaller party no longer owes, and a cancellation after it gives back nothing twice", async () => {
    const who = guests(site)[0] as Persona;
    const { restaurant, date, deposit } = evening(site);
    const mine = await viaCommon(site, who, async (call) => {
      const slot = (await call("search_restaurants", { query: restaurant.name, date, time: "19:00", partySize: 6 })).items[0].availableSlots.find((x: Answer) => x.startTime === `${date}T19:00`);
      const { reservationId: id } = await call("reserve_table", { slotId: slot.slotId, partySize: 6 });
      return { fewer: await call("update_reservation", { reservationId: id, partySize: 5 }), cancelled: await call("cancel_reservation", { reservationId: id }) };
    });
    const theirs = await viaOwn(site, who, async (call) => {
      const table = { restaurantId: restaurant.id, date, time: "19:00", area: "dining-room" };
      const { id } = await call("book_table", { holdId: (await call("hold_table", { ...table, partySize: 6 })).holdId, payment: { methodId: methodOf(who, 1) } });
      await call("change_reservation", { reservationId: id, holdId: (await call("hold_table", { ...table, partySize: 5, reservationId: id })).holdId });
      return call("cancel_reservation", { reservationId: id });
    });
    expect(ends(mine, "webmcp")).toEqual(ends(theirs, "mcp"));
    expect([mine.answered.fewer.priceDifference.price, mine.answered.fewer.reservation.totalPrice, mine.answered.fewer.kept]).toEqual([-deposit, 0, 0]);
    // The deposit came back with the change: the cancellation says nothing more does, though the reservation has had it all back.
    expect([mine.answered.cancelled.refund.price, mine.answered.cancelled.penalty.price, theirs.answered.refunded]).toEqual([0, 0, deposit]);
  });
});
