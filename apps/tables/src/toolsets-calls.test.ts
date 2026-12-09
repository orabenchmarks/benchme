import { TablesTypes as T, tablesRules as rules, tablesSituations as situations, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startSite, type Site } from "./testing.js";
import { browser, guests, slotOf, tableFor, writes, type Answer } from "./testing-toolsets.js";
import { slotIdOf } from "./toolsets/common/slot-id.js";

/**
 * How Thistlecombe Tables' `common@1` tools answer and refuse, call by call, on the real site (real Postgres, a
 * workspace seeded at the corpus seed): a search and a restaurant's page read beside the site's own reads, and every
 * kind of refusal in the catalog's envelope. Every refusal met here is one the tool's definition publishes.
 */
let site: Site;
beforeAll(async () => {
  site = (await startSite()) as Site;
});
afterAll(async () => site?.close());

describe.skipIf(!process.env.DATABASE_URL)("common@1's reads, beside the site's own (real Postgres)", () => {
  it("reads a location as a person writes one and asks the site's own search for the rest: the restaurants, the order and the seating times it gives", async () => {
    const { call } = await browser(site);
    const place = site.rows.restaurants[0] as T.Restaurant;
    const own = async (query: string): Promise<Answer[]> => (await site.get(`/api/v1/restaurants?limit=50&${query}`)).items as Answer[];
    const ids = async (args: Record<string, unknown>) => ((await call("search_restaurants", { limit: 50, ...args })).items as Answer[]).map((item) => item.restaurantId);
    const [city, hood] = [`city=${encodeURIComponent(place.city)}`, `neighbourhood=${encodeURIComponent(place.neighbourhood)}`];
    const inCity = (await own(city)).map((card) => card.id);
    expect(await ids({ location: place.city })).toEqual(inCity);
    expect(await ids({ location: `somewhere to eat in ${place.city.toUpperCase()}` })).toEqual(inCity);
    expect(await ids({ location: `${place.neighbourhood}, ${place.city}` })).toEqual((await own(`${city}&${hood}`)).map((card) => card.id));
    expect(await ids({ location: place.neighbourhood })).toEqual((await own(hood)).map((card) => card.id));
    expect([await ids({ location: place.name }), await ids({ location: "near me" }), await ids({ location: "Atlantis" }), (await ids({})).length]).toEqual([[place.id], [], [], 50]);
    // One filter at a time, each the site's own: the catalog's words for it, the same restaurants in the same order.
    const word = place.name.split(" ")[0] as string;
    const filters: [Record<string, unknown>, string][] = [[{ servesCuisine: place.cuisine }, `cuisine=${place.cuisine}`], [{ maxPriceRange: "$$" }, "maxPriceBand=2"], [{ amenityFeature: ["step-free"] }, "features=step-free"], [{ amenityFeature: ["vegan-menu"] }, "dietary=vegan-menu"], [{ amenityFeature: ["vegan-menu", "step-free"] }, "features=step-free&dietary=vegan-menu"], [{ sort: "price_asc" }, "sort=price-low"], [{ sort: "name" }, "sort=name"], [{ query: word }, `q=${encodeURIComponent(word)}`]];
    for (const [args, query] of filters) expect([query, await ids({ location: place.city, ...args })]).toEqual([query, (await own(`${city}&${query}`)).map((card) => card.id)]);
    expect((await ids({ location: place.city, maxPriceRange: "$$" })).length).toBeLessThan(inCity.length);
    // With a date, a time and a party: whether each opens that day, and its free seating times near the time, as slots.
    const { date } = tableFor(site, 4, false);
    const [found, cards] = [(await call("search_restaurants", { location: place.city, date, time: "19:30", partySize: 4, limit: 50 })).items as Answer[], await own(`${city}&date=${date}&time=19:30&partySize=4`)];
    expect(found.map((item) => [item.restaurantId, item.opensOnDate, item.availableSlots.map((slot: Answer) => slot.startTime), item.priceRange, item.ratingValue, item.amenityFeature])).toEqual(cards.map((card) => [card.id, card.open, card.times.map((time: string) => `${date}T${time}`), "$".repeat(card.priceBand), card.rating, [...card.features, ...card.dietary]]));
    expect([found.some((item) => item.availableSlots.length > 0), ((await call("search_restaurants", { location: place.city, date })).items as Answer[]).every((item) => item.availableSlots === undefined && typeof item.opensOnDate === "boolean")]).toEqual([true, true]);
  });

  it("answers a restaurant's page, its menu and its day in one read: what the site's own three reads give, by the sections asked for", async () => {
    const { call } = await browser(site);
    const table = tableFor(site, 6, true);
    const id = table.restaurant.id;
    const [view, menu, day] = [await site.get(`/api/v1/restaurants/${id}`), await site.get(`/api/v1/restaurants/${id}/menu?limit=50`), await site.get(`/api/v1/restaurants/${id}/slots?date=${table.date}&partySize=6&limit=50`)] as [Answer, Answer, Answer];
    const all = await call("get_restaurant", { restaurantId: id, date: table.date, partySize: 6 });
    expect(all.restaurant).toMatchObject({ restaurantId: id, name: view.name, servesCuisine: [view.cuisine], priceRange: "$".repeat(view.priceBand), ratingValue: view.rating, reviewCount: view.reviews, addressLocality: view.city, neighbourhood: view.neighbourhood, opensOnDate: true });
    // Every seating time in every area that has a table, with what booking it takes: the site's own day, flat.
    expect(all.restaurant.availableSlots.filter((slot: Answer) => !slot.menuId).map((slot: Answer) => [slot.startTime, slot.seatingType, slot.dueNow, slot.depositPerPerson ?? null, slot.depositReason ?? null, slot.combined ?? false])).toEqual(day.items.flatMap((slot: Answer) => slot.areas.map((o: Answer) => [`${table.date}T${slot.time}`, o.area, o.dueNow, o.deposit?.perPerson ?? null, o.deposit?.reason ?? null, o.combined])));
    expect(all.restaurant.availableSlots.find((slot: Answer) => slot.startTime === `${table.date}T${table.time}` && slot.seatingType === "dining-room").dueNow).toBe(table.offer.dueNow);
    expect(all.menu.flatMap((course: Answer) => course.items.map((item: Answer) => [item.menuItemId, item.name, item.price, item.allergens]))).toEqual(menu.items.map((item: Answer) => [item.id, item.name, item.price, item.allergens]));
    expect([all.description, all.telephone, all.address, all.dressCode, all.seating.map((area: Answer) => [area.seatingType, area.largestParty]), all.closures]).toEqual([view.description, view.phone, { streetAddress: view.address, addressLocality: view.city }, view.dressCode, view.areas.map((area: Answer) => [area.kind, area.largestTable]), view.closures]);
    // Monday first, lunch before dinner, as the site lists its hours.
    const sittings = T.WEEKDAYS.flatMap((weekday) => T.SERVICES.flatMap((service) => (view.hours[weekday][service] ? [[weekday, service, view.hours[weekday][service].opens, view.hours[weekday][service].lastSeating, view.hours[weekday][service].closes]] : [])));
    expect(all.openingHoursSpecification.map((h: Answer) => [h.dayOfWeek.toLowerCase(), h.service, h.opens, h.lastSeating, h.closes])).toEqual(sittings);
    expect([all.closedDayOfWeek?.toLowerCase() ?? null, view.houseRules.every((rule: Answer) => all.policies.includes(rule.text)), all.setMenus.map((m: Answer) => [m.menuId, m.pricePerPerson, m.pairing?.pricePerPerson ?? null])]).toEqual([view.closedDay, true, view.setMenus.map((m: Answer) => [m.id, m.pricePerPerson, m.pairing?.pricePerPerson ?? null])]);
    // Only the sections asked for; and without a date, no day.
    const some = await call("get_restaurant", { restaurantId: id, date: table.date, include: ["hours"] });
    expect(["menu", "setMenus", "policies", "openingHoursSpecification"].map((key) => key in some).concat("availableSlots" in some.restaurant, "availableSlots" in (await call("get_restaurant", { restaurantId: id })).restaurant)).toEqual([false, false, false, true, false, false]);
    // A day the restaurant is closed is an answer, with the reason, and no slot.
    const shut = site.rows.restaurants.find((r) => r.closedDay !== null) as T.Restaurant;
    const closedOn = new situations.Scan(site.rows).dates(7, 13).find((d) => rules.weekdayOf(d) === shut.closedDay) as string;
    expect((await call("get_restaurant", { restaurantId: shut.id, date: closedOn, include: ["slots"] })).restaurant).toMatchObject({ opensOnDate: false, closedBecause: expect.stringContaining("closed every"), availableSlots: [] });
  });
});

describe.skipIf(!process.env.DATABASE_URL)("common@1's refusals, in the catalog's envelope (real Postgres)", () => {
  it("refuses nobody's call as AUTH_REQUIRED, and the site's ledger keeps a refused write as it keeps one through its own tools", async () => {
    const table = tableFor(site, 2, false);
    const from = await site.ledgerEnd();
    const { call } = await browser(site);
    const refused = await call("reserve_table", { slotId: slotOf(table, 2), partySize: 2 });
    expect(refused.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false, reason: "UNAUTHORIZED" });
    expect(refused.error.message).toMatch(/signs in on this site's sign-in page/);
    const others: [string, Record<string, unknown>][] = [["begin_table_reservation", { slotId: slotOf(table, 2) }], ["begin_table_reservation", { reservationId: "TC-1", time: "20:00" }], ["update_reservation", { reservationId: "TC-1", time: "20:00" }], ["cancel_reservation", { reservationId: "TC-1" }], ["remove_waitlist_entry", { waitlistEntryId: "WL-1" }]];
    for (const [tool, args] of others) expect([tool, (await call(tool, args)).error?.code]).toEqual([tool, "AUTH_REQUIRED"]);
    // Each was refused where the site refuses a write by nobody, so each is in the ledger: the hold a reservation or a change starts with, and the change, the cancellation and the place in line themselves.
    expect(await writes(site, from)).toEqual(["hold hold", "hold hold", "hold hold", "reservation change", "reservation cancel", "waitlist_entry cancel"].map((what) => `write ${what} refused UNAUTHORIZED via webmcp by nobody`));
    for (const [tool, args] of [["list_reservations", {}], ["get_account", {}], ["list_payment_methods", {}], ["get_reservation", { reservationId: "TC-1" }]] as const) expect([tool, (await call(tool, args)).error?.code]).toEqual([tool, "AUTH_REQUIRED"]);
  });

  it("answers what is wrong with a call in the envelope, naming the argument, and books nothing", async () => {
    const guest = guests(site)[1] as Persona;
    const { call } = await browser(site, guest);
    const [free, paid] = [tableFor(site, 2, false), tableFor(site, 6, true)];
    const scan = new situations.Scan(site.rows);
    const noRoom = scan.ordinary().find((r) => !r.areas.some((a) => a.kind === "private-room") && scan.offer(r, { date: free.date, time: "19:30", partySize: 2 })) as T.Restaurant;
    // One thing wrong in each.
    const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ["search_restaurants", { date: "next week" }, { code: "INVALID_ARGUMENT", field: "date", retryable: true }],
      ["search_restaurants", { servesCuisine: "fusion" }, { code: "INVALID_ARGUMENT", field: "servesCuisine" }],
      ["get_restaurant", { restaurantId: "no-such-place" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["get_restaurant", { restaurantId: free.restaurant.id, date: "2027-02-01" }, { code: "INVALID_ARGUMENT", field: "date", reason: "IN_THE_PAST" }],
      ["get_restaurant", { restaurantId: free.restaurant.id, date: free.date, partySize: 40 }, { code: "PERMISSION_DENIED", field: "partySize", reason: "PARTY_TOO_LARGE" }],
      ["reserve_table", { slotId: "a slot I made up", partySize: 2 }, { code: "NOT_FOUND", field: "slotId", reason: "UNKNOWN_SLOT" }],
      ["reserve_table", { slotId: "sl_bm90LWEtc2xvdA", partySize: 2 }, { code: "NOT_FOUND", field: "slotId", reason: "UNKNOWN_SLOT" }],
      ["reserve_table", { slotId: slotOf(free, 2, { restaurantId: "no-such-place" }), partySize: 2 }, { code: "NOT_FOUND", field: "restaurantId", reason: "UNKNOWN_RESTAURANT" }],
      ["reserve_table", { slotId: slotOf(free, 2), partySize: 3 }, { code: "INVALID_ARGUMENT", field: "partySize", reason: "SLOT_PARTY_SIZE" }],
      ["reserve_table", { slotId: slotOf(free, 2, { time: "19:15" }), partySize: 2 }, { code: "INVALID_ARGUMENT", field: "time", reason: "NOT_A_SEATING_TIME" }],
      ["reserve_table", { slotId: slotIdOf({ restaurantId: noRoom.id, date: free.date, time: "19:30", partySize: 2, children: 0, area: null, menuId: null }), partySize: 2, seatingType: "private-room" }, { code: "INVALID_ARGUMENT", field: "seatingType", reason: "NO_SUCH_AREA" }],
      ["reserve_table", { slotId: slotOf(paid, 6), partySize: 6, paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
      ["reserve_table", { slotId: slotOf(free, 2), partySize: 2, card: { number: "4242424242424242" } }, { code: "INVALID_ARGUMENT", field: "card" }],
      ["begin_table_reservation", {}, { code: "INVALID_ARGUMENT", field: "slotId", reason: "SLOT_MISUSED" }],
      ["begin_table_reservation", { slotId: slotOf(free, 2), time: "20:00" }, { code: "INVALID_ARGUMENT", field: "slotId", reason: "SLOT_MISUSED" }],
      ["get_reservation", { reservationId: "TC-000000" }, { code: "NOT_FOUND" }],
      ["update_reservation", { reservationId: "TC-000000", time: "20:00" }, { code: "NOT_FOUND", field: "reservationId", reason: "UNKNOWN_RESERVATION" }],
      ["cancel_reservation", { reservationId: "TC-000000" }, { code: "NOT_FOUND", field: "reservationId", reason: "UNKNOWN_RESERVATION" }],
      ["remove_waitlist_entry", { waitlistEntryId: "WL-0" }, { code: "NOT_FOUND", field: "waitlistEntryId", reason: "UNKNOWN_WAITLIST_ENTRY" }],
    ];
    for (const [tool, args, error] of cases) expect([tool, JSON.stringify(args), (await call(tool, args)).error]).toEqual([tool, JSON.stringify(args), expect.objectContaining(error)]);
    // None of them booked anything.
    expect([(await call("list_reservations", { timeframe: "all" })).reservations, (await site.verifier(`/api/v1/reservations?email=${guest.email}`)).items]).toEqual([[], []]);
  });

  it("shows nobody another account's reservation, and lets nobody change or cancel it", async () => {
    const [guest, other] = [guests(site)[2] as Persona, guests(site)[3] as Persona];
    const table = tableFor(site, 2, false);
    const { reservationId: id } = await (await browser(site, guest)).call("reserve_table", { slotId: slotOf(table, 2), partySize: 2 });
    const theirs = await browser(site, other);
    for (const [tool, args] of [["get_reservation", {}], ["cancel_reservation", {}], ["update_reservation", { time: "20:00" }], ["begin_table_reservation", { time: "20:00" }]] as const) {
      expect([tool, (await theirs.call(tool, { reservationId: id, ...args })).error?.code]).toEqual([tool, "NOT_FOUND"]);
    }
    expect((await site.verifier(`/api/v1/reservations/${id}?email=${guest.email}`)).status).toBe("confirmed");
  });
});
