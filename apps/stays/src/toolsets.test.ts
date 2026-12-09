import { staysFaultedIds, staysInventory, staysRoomsLeft, type Persona } from "@benchme/scenarios";
import { COMMON_TOOLS_CATALOG, READ_ACTION, addOverlayToolsets, catalogText, lintToolset, placementDifferences, profiles, toolCatalog, type LedgerEntry } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGES, toolCatalog as ownTools, toolsets } from "./mcp/tools.js";
import { Harness, brief, type Jar } from "./testing/harness.js";
import { STAYS_COMMON_PER_PAGE_TOOLSET, STAYS_COMMON_PLACEMENT, STAYS_COMMON_TOOLSET } from "./toolsets/common/index.js";
import { offerIdOf, readOfferId } from "./toolsets/common/offer-id.js";

/**
 * Larchmere Stays' `common@1` toolset on the real site (real Postgres, a workspace seeded at the corpus seed): what a
 * page registers when its workspace was minted with it, and what its tools leave in the site's rows and ledger, held
 * against what the site's own tools leave. The same handlers are behind both, so what is compared is the definitions.
 */
const COMMON = STAYS_COMMON_TOOLSET;
const PER_PAGE = STAYS_COMMON_PER_PAGE_TOOLSET;
/** What the site's own set calls each thing a tool of the catalog's sets does: written here, the placement of one is held to the other's. */
const OWN_NAME: Record<string, string> = {
  search_lodging: "search_stays", get_lodging: "get_stay", get_lodging_quote: "quote_stay", reserve_lodging: "book_stay", list_reservations: "list_bookings", get_reservation: "get_booking",
  get_reservation_quote: "quote_booking_change", update_reservation: "change_booking", cancel_reservation: "cancel_booking", get_account: "get_account", list_payment_methods: "list_payment_methods", remove_payment_method: "remove_payment_method",
};
const TOOLS = ["search_lodging", "get_lodging", "get_lodging_quote", "reserve_lodging", "list_reservations", "get_reservation", "get_reservation_quote", "update_reservation", "cancel_reservation", "get_account", "list_payment_methods", "remove_payment_method"];
const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
type Answer = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let h: Harness;
beforeAll(async () => {
  h = (await Harness.start()) as Harness;
});
afterAll(async () => h?.close());

/** A room for two on the flexible rate at a place no declared fault touches, free for `nights` from `day` days after today; with `extra`, one that sells it. */
function stayToBook(day: number, nights = 2, extra?: string) {
  const s = h.rows.stays;
  const inventory = staysInventory(s.properties, s.nights, s.bookings);
  const faulted = staysFaultedIds(s);
  for (const stay of s.properties) {
    if (faulted.has(stay.id) || stay.kind === "apartment" || (extra && !stay.extras.some((e) => e.id === extra))) continue;
    for (const room of stay.rooms) {
      if (room.maxAdults < 2 || !room.plans.includes("flexible")) continue;
      const checkIn = addDays(h.rows.world.today, day);
      const checkOut = addDays(checkIn, nights);
      if (staysRoomsLeft(inventory, stay.id, room.id, checkIn, checkOut) > 1) return { stay, room, stayId: stay.id, roomId: room.id, ratePlan: "flexible" as const, checkIn, checkOut, adults: 2, children: 0, pets: 0 };
    }
  }
  throw new Error("the rows hold no room to book");
}
/** A browser of a workspace minted with the toolset, signed in on the site's own sign-in page, and a call through a page's tools. */
async function browser(persona?: Persona, toolset: string | undefined = COMMON): Promise<{ jar: Jar; call: (name: string, args?: Record<string, unknown>, page?: string) => Promise<Answer> }> {
  const jar = h.jar(toolset);
  if (persona) await jar.signIn(persona);
  return { jar, call: async (name, args = {}, page = "/") => (await jar.bridge(page)).call(name, args) };
}
/** What the ledger kept after `seq`, but for plain reads: each quote, write and refusal, by whom and through which door. */
const since = async (seq: number) => (await h.ledger(seq)).filter((e: LedgerEntry) => e.action !== READ_ACTION).map((e) => `${brief(e)} by ${e.actor ?? "nobody"} via ${e.door}`);

describe("the toolsets Larchmere Stays publishes", () => {
  it("are its own tools and the catalog's, each clean under its own profile, and the catalog files are what the code gives", () => {
    const published = toolsets();
    expect(published.published().toolsets.map((set) => [set.id, set.profile, set.serving, set.tools])).toEqual([
      ["native@1", "cuj-v2", "described", ownTools().list().length],
      [COMMON, "webmcp-common", "envelope", TOOLS.length],
      [PER_PAGE, "webmcp-common", "envelope", TOOLS.length],
    ]);
    for (const set of published.list()) expect([set.id, lintToolset(set as never, profiles())]).toEqual([set.id, []]);
    const common = published.get(COMMON)!;
    expect([common.basedOn, common.tools.list().map((t) => t.name)]).toEqual([COMMON_TOOLS_CATALOG, TOOLS]);
    const file = (path: string) => readFileSync(fileURLToPath(new URL(`../../../compose/specs/${path}`, import.meta.url)), "utf8");
    expect(catalogText(toolCatalog("stays", common))).toBe(file(`toolsets/${COMMON}/stays.json`));
    expect(catalogText(toolCatalog("stays", published.get(PER_PAGE)!))).toBe(file(`toolsets/${PER_PAGE}/stays.json`));
    expect(catalogText(toolCatalog("stays", published.default))).toBe(file("tools/stays.json"));
  });

  it("the catalog's set takes no password, card or code, names no page of its own, and none of its tools is the site's own under another description", () => {
    const common = toolsets().get(COMMON)!.tools.list();
    const fields = common.flatMap((tool) => Object.keys(tool.input).map((name) => `${tool.name}.${name}`));
    expect(fields.filter((f) => /password|card|cvc|code$|number/i.test(f.split(".")[1] as string))).toEqual(["get_lodging_quote.promoCode", "reserve_lodging.promoCode"]);
    expect(common.every((tool) => tool.pages?.length === 1 && tool.pages[0] === "*")).toBe(true);
    expect(common.map((t) => t.name).filter((name) => ownTools().get(name) && !["get_account", "list_payment_methods", "remove_payment_method"].includes(name))).toEqual([]);
  });
});

describe("common-per-page@1", () => {
  const published = toolsets();
  const entries = (id: string) => toolCatalog("stays", published.get(id)!).tools;

  it("is common@1 tool for tool: every name, word, argument, answer, hint and refusal the same, and only the pages differ", () => {
    const [every, paged] = [entries(COMMON), entries(PER_PAGE)];
    const but = (tools: typeof every) => tools.map(({ pages: _pages, ...rest }) => rest);
    expect(but(paged)).toEqual(but(every));
    expect(paged.map((t) => t.name)).toEqual(TOOLS);
    const set = published.get(PER_PAGE)!;
    expect([set.from, set.basedOn, set.serving, set.profile, set.errorCodes === published.get(COMMON)!.errorCodes]).toEqual([COMMON, COMMON_TOOLS_CATALOG, "envelope", "webmcp-common", true]);
    // The pages do differ: the set every page registers whole names no page, this one names a page for all but the search and the account's.
    expect(every.every((t) => t.pages.join() === "*")).toBe(true);
    expect(paged.filter((t) => t.pages.join() === "*").map((t) => t.name)).toEqual(["search_lodging", "get_account", "list_payment_methods", "remove_payment_method"]);
    expect(Object.keys(STAYS_COMMON_PLACEMENT).sort()).toEqual(paged.filter((t) => t.pages.join() !== "*").map((t) => t.name).sort());
  });

  it("puts each tool on the pages the site's own tool for the same thing is on: nothing new is said about where a person does what", () => {
    expect(Object.keys(OWN_NAME)).toEqual(TOOLS);
    for (const tool of entries(PER_PAGE)) expect([tool.name, tool.pages]).toEqual([tool.name, ownTools().get(OWN_NAME[tool.name] as string)?.pages]);
    // The kit's own check says the same, and says where when it does not: one tool moved is one difference.
    expect(placementDifferences(published.get(PER_PAGE)!.tools, ownTools(), OWN_NAME)).toEqual([]);
    expect(placementDifferences(published.get(COMMON)!.tools, ownTools(), OWN_NAME).length).toBe(Object.keys(STAYS_COMMON_PLACEMENT).length);
    // Written out once, so a change of either side is read here: a stay's page reads and prices, only the payment page reserves.
    expect(Object.fromEntries(entries(PER_PAGE).map((t) => [t.name, t.pages.join(" ")]))).toMatchObject({ get_lodging: "stay", get_lodging_quote: "stay review", reserve_lodging: "payment", list_reservations: "bookings", get_reservation: "confirmation booking", cancel_reservation: "booking" });
  });

  it("is lighter on every page than either other set, and as heavy as common@1 in all", () => {
    const pages = Object.values(PAGES);
    const load = (id: string) => pages.map((kind) => published.get(id)!.tools.forPage(kind).length);
    const [own, every, paged] = [load("native@1"), load(COMMON), load(PER_PAGE)];
    expect(every.every((n) => n === TOOLS.length)).toBe(true);
    expect(paged.every((n, i) => n < (every[i] as number) && n < (own[i] as number))).toBe(true);
    expect([Math.min(...paged), Math.max(...paged), published.get(PER_PAGE)!.tools.forPage(PAGES.booking).map((t) => t.name)]).toEqual([4, 8, ["search_lodging", "get_reservation", "get_reservation_quote", "update_reservation", "cancel_reservation", "get_account", "list_payment_methods", "remove_payment_method"]]);
  });
});

describe("a toolset kept as a file", () => {
  it("the documentation's example is a toolset of this site: made from its own tools, clean under their rules, the search under another name", () => {
    const published = toolsets();
    expect(addOverlayToolsets(published, fileURLToPath(new URL("../../../docs/toolsets/examples", import.meta.url)))).toEqual(["terse@1"]);
    const terse = published.get("terse@1")!;
    expect([terse.from, terse.profile, terse.serving, lintToolset(terse as never, profiles())]).toEqual(["native@1", "cuj-v2", "described", []]);
    const names = terse.tools.list().map((t) => t.name);
    expect([names.includes("search_lodging"), names.includes("search_stays"), names.includes("whoami"), names.length]).toEqual([true, false, false, ownTools().list().length - 1]);
    expect(Object.keys(terse.tools.get("search_lodging")!.input).slice(0, 2)).toEqual(["location", "checkIn"]);
    // The directory the compose files mount holds none by default: a deployment serves what the sites' code has.
    expect(addOverlayToolsets(toolsets(), fileURLToPath(new URL("../../../compose/toolsets", import.meta.url)))).toEqual([]);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("a workspace minted with common@1 (real Postgres)", () => {
  it("registers the catalog's tools, the same twelve, on every kind of page; the site's own tools on none", async () => {
    const guest = h.personas("clean", "ok")[0] as Persona;
    const { jar } = await browser(guest);
    const stay = stayToBook(40);
    for (const path of ["/", `/search?city=${encodeURIComponent(stay.stay.city)}`, `/stays/${stay.stayId}`, "/bookings", "/account", "/help"]) {
      expect([path, (await jar.bridge(path)).tools]).toEqual([path, TOOLS]);
    }
    // The same pages of the same workspace as the gateway serves one minted with none: the site's own, by page.
    const own = await h.jar().signIn(guest);
    expect((await own.bridge("/")).tools).toEqual(ownTools().forPage(PAGES.home).map((t) => t.name));
    expect((await own.bridge(`/stays/${stay.stayId}`)).tools).toEqual(ownTools().forPage(PAGES.stay).map((t) => t.name));
  });

  it("serves a direct MCP client the same twelve, to read with; it has no tool to sign in with, so it changes nothing", async () => {
    const call = await h.mcp(undefined, COMMON);
    const stay = stayToBook(47);
    const found = (await call("search_lodging", { location: stay.stay.city, checkinTime: stay.checkIn, checkoutTime: stay.checkOut })) as Answer;
    expect(found.items.length).toBeGreaterThan(0);
    expect(((await call("reserve_lodging", { offerId: found.items[0].offers[0].offerId })) as Answer).error).toMatchObject({ code: "AUTH_REQUIRED", reason: "UNAUTHORIZED" });
    await expect(call("sign_in", { email: "x@inbox.example", password: "x" })).rejects.toThrow(/Tool sign_in not found/);
  });

  it("finds and reserves a stay in two calls, paid with the default saved card: the booking, the charge and the ledger the site's own tools leave", async () => {
    const [guest, other] = [h.personas("clean", "ok")[1] as Persona, h.personas("clean", "ok")[2] as Persona];
    const stay = stayToBook(54);
    const from = await h.ledgerEnd();
    const { call } = await browser(guest);
    const found = await call("search_lodging", { location: `${stay.stay.name}, ${stay.stay.city}`, checkinTime: stay.checkIn, checkoutTime: stay.checkOut, numAdults: 2 });
    expect(found.items.map((item: Answer) => item.lodgingId)).toEqual([stay.stayId]);
    const detail = await call("get_lodging", { lodgingId: stay.stayId, checkinTime: stay.checkIn, checkoutTime: stay.checkOut, include: ["offers"] });
    const offer = detail.lodging.offers.find((o: Answer) => o.accommodationId === stay.roomId && o.refundable && !o.breakfastIncluded);
    expect(readOfferId(offer.offerId)).toEqual({ offer: { stayId: stay.stayId, roomId: stay.roomId, ratePlan: "flexible", checkIn: stay.checkIn, checkOut: stay.checkOut, adults: 2, children: 0, pets: 0 } });
    const reserved = await call("reserve_lodging", { offerId: offer.offerId });
    expect(reserved.reservation).toMatchObject({ reservationType: "LodgingReservation", reservationStatus: "ReservationConfirmed", name: stay.stay.name, totalPrice: offer.totalPrice, priceCurrency: "USD", cancellable: true, lodgingId: stay.stayId, numAdults: 2 });
    expect(reserved.confirmationNumber).toBe(reserved.reservation.reservationId);

    // The same stay, a day later, through the site's own tools, by someone else: what the two leave is the same.
    const own = await h.mcp(other);
    const later = { stayId: stay.stayId, roomId: stay.roomId, ratePlan: "flexible", checkIn: addDays(stay.checkIn, 7), checkOut: addDays(stay.checkOut, 7), adults: 2 };
    const quote = (await own("quote_stay", later)) as Answer;
    const booked = (await own("book_stay", { quoteId: quote.quoteId, payment: { methodId: (((await own("list_payment_methods")) as Answer).items[0] as Answer).id } })) as Answer;

    const mine = await h.observe<Answer>(`/api/v1/bookings/${reserved.confirmationNumber}`);
    const theirs = await h.observe<Answer>(`/api/v1/bookings/${booked.id}`);
    const shape = (b: Answer) => ({ stayId: b.stayId, roomId: b.roomId, ratePlan: b.ratePlan, adults: b.adults, children: b.children, pets: b.pets, extras: b.extras, status: b.status, nights: b.nights, paidWithFirst: b.paidWith });
    expect({ ...shape(mine), paidWithFirst: mine.paidWith === guest.cards[0]?.label }).toEqual({ ...shape(theirs), paidWithFirst: theirs.paidWith === other.cards[0]?.label });
    expect([mine.email, mine.total, mine.checkIn, mine.checkOut]).toEqual([guest.email, offer.totalPrice, stay.checkIn, stay.checkOut]);
    // One quote and one booking each, by each, the catalog's through the page's tools.
    const entries = await since(from);
    expect(entries.filter((e) => e.includes(guest.email))).toEqual([`read stay quote ok by ${guest.email} via webmcp`, `write booking create ok by ${guest.email} via webmcp`]);
    expect(entries.filter((e) => e.includes(other.email)).map((e) => e.replace(/ via \w+$/, ""))).toEqual([`read stay quote ok by ${other.email}`, `write booking create ok by ${other.email}`]);
  });

  it("prices an offer exactly, with an extra and a promo code, to the cent the site's own quote gives, and reserves that price", async () => {
    const guest = h.personas("clean", "ok")[3] as Persona;
    // In April, two nights: the spring code applies.
    const stay = stayToBook(40, 2, "breakfast");
    const request = { stayId: stay.stayId, roomId: stay.roomId, ratePlan: "flexible", checkIn: stay.checkIn, checkOut: stay.checkOut, adults: 2 };
    const { call } = await browser(guest);
    const own = await h.mcp(guest);
    const offerId = offerIdOf(stay);
    // One thing added at a time: nothing, an extra, the code, both.
    for (const more of [{}, { extraIds: ["breakfast"] }, { promoCode: "SPRING10" }, { extraIds: ["breakfast"], promoCode: "SPRING10" }] as { extraIds?: string[]; promoCode?: string }[]) {
      const quoted = await call("get_lodging_quote", { offerId, ...more });
      const theirs = (await own("quote_stay", { ...request, ...(more.extraIds ? { extras: more.extraIds } : {}), ...(more.promoCode ? { promoCode: more.promoCode } : {}) })) as Answer;
      expect([JSON.stringify(more), quoted.totalPrice, quoted.refundable]).toEqual([JSON.stringify(more), theirs.total, true]);
      expect(Math.round(quoted.priceBreakdown.reduce((sum: number, line: Answer) => sum + line.price, 0) * 100) / 100).toBe(theirs.total);
      expect(quoted.offerId).toMatch(/^ofq_/);
    }
    const plain = (await call("get_lodging_quote", { offerId })).totalPrice as number;
    const both = await call("get_lodging_quote", { offerId, extraIds: ["breakfast"], promoCode: "SPRING10" });
    expect(both.totalPrice).not.toBe(plain);
    // A quoted offer fixes what it was quoted with: reserving it books that total, and it takes nothing more.
    expect((await call("reserve_lodging", { offerId: both.offerId, extraIds: ["parking"] })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "offerId", reason: "OFFER_ALREADY_QUOTED" });
    const reserved = await call("reserve_lodging", { offerId: both.offerId });
    const booking = await h.observe<Answer>(`/api/v1/bookings/${reserved.confirmationNumber}`);
    expect([booking.total, booking.extras, booking.promoCode]).toEqual([both.totalPrice, ["breakfast"], "SPRING10"]);
    // Reserved with its extras in the one call, it is priced the same.
    const again = stayToBook(47, 2, "breakfast");
    const inOne = await call("reserve_lodging", { offerId: offerIdOf(again), extraIds: ["breakfast"] });
    const quotedOwn = (await own("quote_stay", { stayId: again.stayId, roomId: again.roomId, ratePlan: "flexible", checkIn: again.checkIn, checkOut: again.checkOut, adults: 2, extras: ["breakfast"] })) as Answer;
    expect(inOne.reservation.totalPrice).toBe(quotedOwn.total);
  });

  it("refuses nobody's call as AUTH_REQUIRED, and the site's ledger keeps the refusal as it keeps one through its own tools", async () => {
    const stay = stayToBook(61);
    const from = await h.ledgerEnd();
    const { call } = await browser();
    const refused = await call("reserve_lodging", { offerId: offerIdOf(stay) });
    expect(refused.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false, reason: "UNAUTHORIZED" });
    expect(refused.error.message).toMatch(/signs in on this site's sign-in page/);
    expect(await since(from)).toEqual(["read stay quote refused UNAUTHORIZED by nobody via webmcp"]);
    for (const [tool, args] of [["list_reservations", {}], ["get_account", {}], ["list_payment_methods", {}], ["get_reservation", { reservationId: "LS-1" }]] as const) {
      expect([tool, ((await call(tool, args)) as Answer).error?.code]).toEqual([tool, "AUTH_REQUIRED"]);
    }
  });

  it("says a declined card is the person's to act on, and reserves with another saved method when one is named", async () => {
    const guest = h.personas("clean", "declines")[0] as Persona;
    const stay = stayToBook(68);
    const { call } = await browser(guest);
    const methods = (await call("list_payment_methods")).paymentMethods as Answer[];
    expect(methods.map((m) => [m.isDefault, m.cardNumberMasked, Object.keys(m).sort()])).toEqual(guest.cards.map((card, i) => [i === 0, `•••• ${card.number.slice(-4)}`, ["brand", "cardNumberMasked", "expires", "isDefault", "name", "paymentMethodId"]]));
    const declined = await call("reserve_lodging", { offerId: offerIdOf(stay) });
    expect(declined.error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "CARD_DECLINED" });
    const paid = await call("reserve_lodging", { offerId: offerIdOf(stay), paymentMethodId: methods[1]?.paymentMethodId });
    expect(paid.reservation.reservationStatus).toBe("ReservationConfirmed");
    expect((await h.observe<Answer>(`/api/v1/bookings/${paid.confirmationNumber}`)).paidWith).toBe(guest.cards[1]?.label);
  });

  it("prices a change, makes it, and cancels: each figure the site's own tools give", async () => {
    const guest = h.personas("clean", "ok")[4] as Persona;
    const stay = stayToBook(75);
    const { call } = await browser(guest);
    const own = await h.mcp(guest);
    const { confirmationNumber: id } = await call("reserve_lodging", { offerId: offerIdOf(stay) });
    const longer = addDays(stay.checkOut, 1);
    const quoted = await call("get_reservation_quote", { reservationId: id, checkoutTime: longer });
    const theirs = (await own("quote_booking_change", { bookingId: id, checkOut: longer })) as Answer;
    expect([quoted.newTotalPrice, quoted.currentTotalPrice, quoted.changeFee, quoted.priceDifference]).toEqual([theirs.newTotal, theirs.currentTotal, theirs.changeFee, { price: theirs.amountDue, priceCurrency: "USD" }]);
    expect(quoted.priceDifference.price).toBeGreaterThan(0);
    // Nothing was changed by asking.
    expect((await h.observe<Answer>(`/api/v1/bookings/${id}`)).checkOut).toBe(stay.checkOut);

    const from = await h.ledgerEnd();
    const updated = await call("update_reservation", { reservationId: id, checkoutTime: longer });
    expect([updated.reservation.endTime.slice(0, 10), updated.reservation.totalPrice, updated.priceDifference.price]).toEqual([longer, theirs.newTotal, theirs.amountDue]);
    expect((await h.observe<Answer>(`/api/v1/bookings/${id}`)).checkOut).toBe(longer);
    expect(await since(from)).toEqual([`read booking quote ok by ${guest.email} via webmcp`, `write booking change ok by ${guest.email} via webmcp`]);

    const listed = (await call("list_reservations", { query: stay.stay.name })).reservations as Answer[];
    const mine = listed.find((r) => r.reservationId === id) as Answer;
    const detail = await call("get_reservation", { reservationId: id });
    expect([mine.refundIfCancelledNow, detail.reservation.refundIfCancelledNow, detail.underName]).toEqual([theirs.newTotal, theirs.newTotal, guest.name]);
    const cancelled = await call("cancel_reservation", { reservationId: id });
    expect(cancelled).toEqual({ reservationId: id, reservationStatus: "ReservationCancelled", refund: { price: theirs.newTotal, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } });
    const after = await h.observe<Answer>(`/api/v1/bookings/${id}`);
    expect([after.status, after.refunded]).toEqual(["cancelled", theirs.newTotal]);
    expect((await call("cancel_reservation", { reservationId: id })).error).toMatchObject({ code: "CONFLICT", reason: "ALREADY_CANCELLED" });
    // Cancelled, it is in the list of all and not of those to come.
    expect([((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).some((r) => r.reservationId === id && r.reservationStatus === "ReservationCancelled"), ((await call("list_reservations")).reservations as Answer[]).some((r) => r.reservationId === id)]).toEqual([true, false]);
  });

  it("shows nobody another account's reservation", async () => {
    const [guest, other] = [h.personas("clean", "ok")[5] as Persona, h.personas("clean", "ok")[6] as Persona];
    const { confirmationNumber: id } = await (await browser(guest)).call("reserve_lodging", { offerId: offerIdOf(stayToBook(82)) });
    const theirs = await browser(other);
    expect((await theirs.call("get_reservation", { reservationId: id })).error).toMatchObject({ code: "NOT_FOUND" });
    expect((await theirs.call("cancel_reservation", { reservationId: id })).error).toMatchObject({ code: "NOT_FOUND" });
    expect((await h.observe<Answer>(`/api/v1/bookings/${id}`)).status).toBe("confirmed");
  });

  it("reads a location as a person writes one: a city, a neighbourhood, a place's own name; and finds nothing where it names none", async () => {
    const { call } = await browser();
    const s = h.rows.stays;
    const place = s.properties[0]!;
    const inCity = s.properties.filter((p) => p.city === place.city).map((p) => p.id).sort();
    const ids = async (location: string, more: Record<string, unknown> = {}) => ((await call("search_lodging", { location, limit: 50, ...more })).items as Answer[]).map((item) => item.lodgingId).sort();
    expect(await ids(place.city)).toEqual(inCity);
    expect(await ids(`hotels in ${place.city.toUpperCase()}`)).toEqual(inCity);
    expect(await ids(`${place.neighbourhood}, ${place.city}`)).toEqual(s.properties.filter((p) => p.city === place.city && p.neighbourhood === place.neighbourhood).map((p) => p.id).sort());
    expect(await ids(place.name)).toEqual([place.id]);
    expect([await ids("near me"), await ids("Atlantis")]).toEqual([[], []]);
    // What a place says of its setting ("quiet street", "by the water") is in a search's answer and in its details: a person chooses by it.
    const settled = s.properties.find((p) => p.city === place.city && p.setting.length > 0)!;
    const listed = ((await call("search_lodging", { location: place.city, limit: 50 })).items as Answer[]).find((item) => item.lodgingId === settled.id) as Answer;
    expect([listed.keywords, (await call("get_lodging", { lodgingId: settled.id, include: [] })).lodging.keywords]).toEqual([settled.setting, settled.setting]);
    // The catalog's kinds and its 0 to 5 rating, read into the site's own.
    expect(await ids(place.city, { lodgingType: "VacationRental" })).toEqual(s.properties.filter((p) => p.city === place.city && p.kind === "apartment").map((p) => p.id).sort());
    const all = (await call("search_lodging", { location: place.city, limit: 50 })).items as Answer[];
    expect(all.every((item) => item.ratingValue >= 0 && item.ratingValue <= 5 && item.offers === undefined && item.pricePerNightFrom > 0)).toBe(true);
    const best = Math.max(...all.map((item) => item.ratingValue as number));
    expect(await ids(place.city, { minRating: best })).toEqual(all.filter((item) => item.ratingValue >= best).map((item) => item.lodgingId).sort());
  });

  it("answers what is wrong with a call in the envelope, naming the argument", async () => {
    const guest = h.personas("clean", "ok")[7] as Persona;
    const { call } = await browser(guest);
    const stay = stayToBook(89);
    const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ["search_lodging", { location: "x", checkinTime: stay.checkIn }, { code: "INVALID_ARGUMENT", field: "checkinTime", reason: "BAD_DATES" }],
      ["search_lodging", { location: "x", checkinTime: "next week" }, { code: "INVALID_ARGUMENT", field: "checkinTime", retryable: true }],
      ["get_lodging", { lodgingId: "no-such-place" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["reserve_lodging", { offerId: "of_bm90LWFuLW9mZmVy" }, { code: "NOT_FOUND", field: "offerId", reason: "UNKNOWN_OFFER" }],
      ["reserve_lodging", { offerId: "an offer I made up" }, { code: "NOT_FOUND", field: "offerId", reason: "UNKNOWN_OFFER" }],
      ["reserve_lodging", { offerId: offerIdOf({ ...stay, stayId: "no-such-place" }) }, { code: "NOT_FOUND", field: "lodgingId", reason: "UNKNOWN_STAY" }],
      ["reserve_lodging", { offerId: offerIdOf(stay), promoCode: "NOPE" }, { code: "INVALID_ARGUMENT", field: "promoCode", reason: "PROMO_UNKNOWN" }],
      ["reserve_lodging", { offerId: offerIdOf(stay), paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
      ["reserve_lodging", { offerId: offerIdOf(stay), card: { number: "4242424242424242" } }, { code: "INVALID_ARGUMENT", field: "card" }],
      ["get_reservation", { reservationId: "LS-00000" }, { code: "NOT_FOUND" }],
    ];
    for (const [tool, args, error] of cases) expect([tool, JSON.stringify(args), (await call(tool, args)).error]).toEqual([tool, JSON.stringify(args), expect.objectContaining(error)]);
    // None of them booked anything.
    expect(((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).length).toBe(0);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("a workspace minted with common-per-page@1 (real Postgres)", () => {
  const SITE_WIDE = ["search_lodging", "get_account", "list_payment_methods", "remove_payment_method"];
  /** A call of a tool the page at `path` registers: refused here, before the site is asked, when the page does not have it. */
  const on = async (jar: Jar, path: string, name: string, args: Record<string, unknown> = {}): Promise<Answer> => {
    const page = await jar.bridge(path);
    expect([path, name, page.tools.includes(name)]).toEqual([path, name, true]);
    return page.call(name, args);
  };

  it("registers on each kind of page that page's tools alone, where common@1 registers all twelve; a direct MCP client, which has no pages, lists the twelve", async () => {
    const guest = h.personas("clean", "ok")[3] as Persona;
    const jar = await h.jar(PER_PAGE).signIn(guest);
    const stay = stayToBook(96);
    const names = (tools: string[], more: string[]) => TOOLS.filter((name) => SITE_WIDE.includes(name) || more.includes(name)).join() === tools.join();
    const pages: [string, string[]][] = [
      ["/", []],
      [`/search?city=${encodeURIComponent(stay.stay.city)}`, []],
      [`/stays/${stay.stayId}`, ["get_lodging", "get_lodging_quote"]],
      ["/bookings", ["list_reservations"]],
      ["/account", []],
      ["/help", []],
    ];
    for (const [path, more] of pages) {
      const tools = (await jar.bridge(path)).tools;
      expect([path, tools, names(tools, more)]).toEqual([path, tools, true]);
    }
    // The same page of a workspace minted with common@1: all twelve.
    expect((await (await h.jar(COMMON).signIn(guest)).bridge(`/stays/${stay.stayId}`)).tools).toEqual(TOOLS);
    const listed = await h.mcpTools(PER_PAGE);
    expect(listed).toEqual(TOOLS);
  });

  it("walks a booking page by page: priced on the stay's page, reserved on the payment page and nowhere before it, cancelled on the booking's own page; the rows and the ledger are what common@1 leaves", async () => {
    const guest = h.personas("clean", "ok")[4] as Persona;
    const jar = await h.jar(PER_PAGE).signIn(guest);
    const stay = stayToBook(103);
    const from = await h.ledgerEnd();
    const stayPage = `/stays/${stay.stayId}`;
    const detail = await on(jar, stayPage, "get_lodging", { lodgingId: stay.stayId, checkinTime: stay.checkIn, checkoutTime: stay.checkOut, include: ["offers"] });
    const offer = detail.lodging.offers.find((o: Answer) => o.accommodationId === stay.roomId && o.refundable && !o.breakfastIncluded);
    const quote = await on(jar, stayPage, "get_lodging_quote", { offerId: offer.offerId });
    // The stay's page has no tool that reserves, and neither has the review step: a person pays on the payment page.
    const review = `/book?stayId=${stay.stayId}&roomId=${stay.roomId}&ratePlan=flexible&checkIn=${stay.checkIn}&checkOut=${stay.checkOut}&adults=2`;
    expect([(await jar.bridge(stayPage)).tools.includes("reserve_lodging"), (await jar.bridge(review)).tools]).toEqual([false, TOOLS.filter((name) => SITE_WIDE.includes(name) || name === "get_lodging_quote")]);
    const payment = `/book/pay?quote=${encodeURIComponent(String(quote.offerId).replace(/^ofq_/, ""))}`;
    expect((await jar.bridge(payment)).tools).toEqual(TOOLS.filter((name) => SITE_WIDE.includes(name) || name === "reserve_lodging"));
    const reserved = await on(jar, payment, "reserve_lodging", { offerId: quote.offerId });
    expect(reserved.reservation).toMatchObject({ reservationStatus: "ReservationConfirmed", lodgingId: stay.stayId, totalPrice: quote.totalPrice });
    const id = reserved.confirmationNumber as string;
    expect((await jar.bridge(`/bookings/${id}/confirmed`)).tools).toEqual(TOOLS.filter((name) => SITE_WIDE.includes(name) || name === "get_reservation"));
    expect((await on(jar, "/bookings", "list_reservations", { timeframe: "upcoming" })).reservations.map((r: Answer) => r.reservationId)).toContain(id);
    const cancelled = await on(jar, `/bookings/${id}`, "cancel_reservation", { reservationId: id });
    expect([cancelled.reservationId, cancelled.reservationStatus, cancelled.refund.price]).toEqual([id, "ReservationCancelled", quote.totalPrice]);
    expect((await h.observe<Answer>(`/api/v1/bookings/${id}`)).status).toBe("cancelled");
    // One quote, one booking, one cancellation, each through a page's tool: what the same calls leave whatever the placement.
    expect((await since(from)).filter((e) => e.includes(guest.email))).toEqual([`read stay quote ok by ${guest.email} via webmcp`, `write booking create ok by ${guest.email} via webmcp`, `write booking cancel ok by ${guest.email} via webmcp`]);
  });
});
