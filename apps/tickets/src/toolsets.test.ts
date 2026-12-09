import { type Persona } from "@benchme/scenarios";
import { COMMON_TOOLS_CATALOG, catalogText, lintToolset, placementDifferences, profiles, toolCatalog } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_KINDS, toolCatalog as ownTools, toolsets } from "./mcp/tools.js";
import { DB, Harness, type Jar, type Json } from "./testing/harness.js";
import { KIT, OWN_NAME, TOOLS, standard, visits, type Answer } from "./testing/toolsets.js";
import { TICKETS_COMMON_PER_PAGE_TOOLSET, TICKETS_COMMON_PLACEMENT, TICKETS_COMMON_TOOLSET } from "./toolsets/common/index.js";
import { offerIdOf } from "./toolsets/common/offer-id.js";

/**
 * Orrowen's `common@1` and `common-per-page@1` toolsets: what each publishes and is held to, what a page registers
 * when its workspace was minted with one (real Postgres, a workspace seeded at the corpus seed), and how a call is
 * refused. The site's journeys through them are ./toolsets-journeys.test.ts.
 */
const COMMON = TICKETS_COMMON_TOOLSET;
const PER_PAGE = TICKETS_COMMON_PER_PAGE_TOOLSET;

const h = new Harness();
beforeAll(async () => {
  if (DB) await h.start();
});
afterAll(() => h.stop());
const { clean, film, browser, since, observed, orderOf, chargesOf } = visits(h);

describe("the toolsets Orrowen publishes", () => {
  const published = toolsets();
  const entries = (id: string) => toolCatalog("tickets", published.get(id)!).tools;

  it("are its own tools and the catalog's, each clean under its own profile, and the catalog files are what the code gives", () => {
    expect(published.published().toolsets.map((set) => [set.id, set.profile, set.serving, set.tools])).toEqual([
      ["native@1", "cuj-v2", "described", ownTools().list().length],
      [COMMON, "webmcp-common", "envelope", TOOLS.length],
      [PER_PAGE, "webmcp-common", "envelope", TOOLS.length],
    ]);
    for (const set of published.list()) expect([set.id, lintToolset(set as never, profiles())]).toEqual([set.id, []]);
    const common = published.get(COMMON)!;
    expect([common.basedOn, common.tools.list().map((t) => t.name)]).toEqual([COMMON_TOOLS_CATALOG, TOOLS]);
    const file = (path: string) => readFileSync(fileURLToPath(new URL(`../../../compose/specs/${path}`, import.meta.url)), "utf8");
    expect(catalogText(toolCatalog("tickets", common))).toBe(file(`toolsets/${COMMON}/tickets.json`));
    expect(catalogText(toolCatalog("tickets", published.get(PER_PAGE)!))).toBe(file(`toolsets/${PER_PAGE}/tickets.json`));
    expect(catalogText(toolCatalog("tickets", published.default))).toBe(file("tools/tickets.json"));
  });

  it("the catalog's set takes no password, card or code, names no page of its own, and none of its tools is the site's own under another description", () => {
    const common = published.get(COMMON)!.tools.list();
    const fields = common.flatMap((tool) => Object.keys(tool.input).map((name) => `${tool.name}.${name}`));
    expect(fields.filter((f) => /password|card|cvc|code$|number|email/i.test(f.split(".")[1] as string))).toEqual([]);
    expect(common.every((tool) => tool.pages?.length === 1 && tool.pages[0] === "*" && tool.examples?.length && tool.schemaOrg && tool.consequential !== undefined && tool.untrustedContent !== undefined)).toBe(true);
    // Two names are the catalog's and the site's both. Under them are the catalog's tools: an event is a showing, found by location and dates.
    const shared = common.filter((tool) => ownTools().get(tool.name) && !KIT.includes(tool.name));
    expect(shared.map((tool) => tool.name)).toEqual(["search_events", "get_event"]);
    for (const tool of shared) expect([tool.name, tool.description === ownTools().get(tool.name)!.description, JSON.stringify(entries(COMMON).find((t) => t.name === tool.name)!.outputSchema) === JSON.stringify(toolCatalog("tickets", ownTools()).tools.find((t) => t.name === tool.name)!.outputSchema)]).toEqual([tool.name, false, false]);
    expect(Object.keys(published.get(COMMON)!.tools.get("search_events")!.input)).toEqual(["query", "location", "startDate", "endDate", "category", "accessibilityFeature", "videoFormat", "quantity", "sort", "limit", "cursor"]);
  });

  it("common-per-page@1 is common@1 tool for tool: every name, word, argument, answer, hint and refusal the same, and only the pages differ", () => {
    const [every, paged] = [entries(COMMON), entries(PER_PAGE)];
    const but = (tools: typeof every) => tools.map(({ pages: _pages, ...rest }) => rest);
    expect(but(paged)).toEqual(but(every));
    const set = published.get(PER_PAGE)!;
    expect([set.from, set.basedOn, set.serving, set.profile, set.errorCodes === published.get(COMMON)!.errorCodes]).toEqual([COMMON, COMMON_TOOLS_CATALOG, "envelope", "webmcp-common", true]);
    expect(every.every((t) => t.pages.join() === "*")).toBe(true);
    expect(paged.filter((t) => t.pages.join() === "*").map((t) => t.name)).toEqual(["search_events", ...KIT]);
    expect(Object.keys(TICKETS_COMMON_PLACEMENT).sort()).toEqual(paged.filter((t) => t.pages.join() !== "*").map((t) => t.name).sort());
  });

  it("common-per-page@1 puts each tool on the pages the site's own tool for the same thing is on, and is lighter on every page than either other set", () => {
    expect(Object.keys(OWN_NAME)).toEqual(TOOLS);
    for (const tool of entries(PER_PAGE)) expect([tool.name, tool.pages]).toEqual([tool.name, ownTools().get(OWN_NAME[tool.name] as string)?.pages]);
    // The kit's own check says the same, and says where when it does not: one tool moved is one difference.
    expect(placementDifferences(published.get(PER_PAGE)!.tools, ownTools(), OWN_NAME)).toEqual([]);
    expect(placementDifferences(published.get(COMMON)!.tools, ownTools(), OWN_NAME).length).toBe(Object.keys(TICKETS_COMMON_PLACEMENT).length);
    // Written out once, so a change of either side is read here: the seats page holds, only the payment page buys or exchanges.
    expect(Object.fromEntries(entries(PER_PAGE).map((t) => [t.name, t.pages.join(" ")]))).toMatchObject({ get_event: "event", get_ticket_offers: "event seats", begin_checkout: "seats", reserve_tickets: "payment", update_reservation: "payment", list_reservations: "account", get_reservation: "order", cancel_reservation: "order" });
    const load = (id: string) => PAGE_KINDS.map((kind) => published.get(id)!.tools.forPage(kind).length);
    const [native, every, paged] = [load("native@1"), load(COMMON), load(PER_PAGE)];
    expect(every.every((n) => n === TOOLS.length)).toBe(true);
    expect(paged.every((n, i) => n < (every[i] as number) && n < (native[i] as number))).toBe(true);
    expect([Math.min(...paged), Math.max(...paged), published.get(PER_PAGE)!.tools.forPage("payment").map((t) => t.name)]).toEqual([4, 6, ["search_events", "reserve_tickets", "update_reservation", ...KIT]]);
  });
});

describe.skipIf(!DB)("a workspace minted with common@1 (real Postgres)", () => {
  it("registers the catalog's tools, the same twelve, on every kind of page; the site's own tools on none", async () => {
    const [guest] = clean() as [Persona];
    const { jar } = await browser(guest);
    const s = film();
    const paths = ["/", "/whats-on", `/events/${s.eventId}`, `/venues/${s.venueId}`, `/showtimes/${s.id}/seats`, "/account/orders", "/help"];
    for (const path of paths) expect([path, (await jar.bridge(path)).tools]).toEqual([path, TOOLS]);
    // The same pages of the same workspace as the gateway serves one minted with none: the site's own, by page.
    const native = await h.jar().signIn(guest);
    expect((await native.bridge("/")).tools).toEqual(ownTools().forPage("home").map((t) => t.name));
    expect((await native.bridge(`/showtimes/${s.id}/seats`)).tools).toEqual(ownTools().forPage("seats").map((t) => t.name));
  });

  it("serves a direct MCP client the same twelve, to read with; it has no tool to sign in with, so it changes nothing", async () => {
    expect(await h.mcpTools(COMMON)).toEqual(TOOLS);
    const { call } = await h.mcp(undefined, COMMON);
    const s = film();
    const found = (await call("search_events", { query: h.index.event(s.eventId).title, location: h.index.venue(s.venueId).name, startDate: s.date, endDate: s.date, quantity: 2 })) as Answer;
    expect(found.events.map((e: Answer) => e.eventId)).toContain(s.id);
    expect(((await call("reserve_tickets", { offerId: found.events[0].offers[0].offerId })) as Answer).error).toMatchObject({ code: "AUTH_REQUIRED", reason: "UNAUTHORIZED" });
    await expect(call("sign_in", { email: "x@inbox.example", password: "x" })).rejects.toThrow(/Tool sign_in not found/);
  });

  it("refuses nobody's call as AUTH_REQUIRED, and the site's ledger keeps the refusal as it keeps one through its own tools", async () => {
    const s = film();
    const from = await h.ledgerEnd();
    const { call } = await browser();
    const refused = await call("reserve_tickets", { offerId: standard(s) });
    expect(refused.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false, reason: "UNAUTHORIZED" });
    expect(refused.error.message).toMatch(/signs in on this site's sign-in page/);
    expect(((await (await h.jar().bridge(`/showtimes/${s.id}/seats`)).call("hold_seats", { showingId: s.id, bestAvailable: { adult: 2 } })) as Answer).error).toBe("UNAUTHORIZED");
    expect(await since(from)).toEqual(["write hold hold refused UNAUTHORIZED by nobody via webmcp", "write hold hold refused UNAUTHORIZED by nobody via webmcp"]);
    const calls: [string, Json][] = [["begin_checkout", { offerId: standard(s) }], ["reserve_tickets", { offerId: "h_none" }], ["update_reservation", { reservationId: "OR-1", offerId: standard(s) }], ["cancel_reservation", { reservationId: "OR-1" }], ["list_reservations", {}], ["get_reservation", { reservationId: "OR-1" }], ["get_account", {}], ["list_payment_methods", {}]];
    for (const [tool, args] of calls) expect([tool, (await call(tool, args)).error?.code]).toEqual([tool, "AUTH_REQUIRED"]);
    // Reading what is on asks nobody to sign in.
    expect((await call("get_ticket_offers", { eventId: s.id })).offers.length).toBeGreaterThan(0);
  });

  it("says a declined card is the person's to act on, keeps no order and no charge, and buys with another saved method when one is named", async () => {
    const [guest] = clean("declines") as [Persona];
    const s = film();
    const { call } = await browser(guest);
    const methods = (await call("list_payment_methods")).paymentMethods as Answer[];
    expect(methods.map((m) => [m.isDefault, m.cardNumberMasked, Object.keys(m).sort()])).toEqual(guest.cards.map((card, i) => [i === 0, `•••• ${card.number.slice(-4)}`, ["brand", "cardNumberMasked", "expires", "isDefault", "name", "paymentMethodId"]]));
    const from = await h.ledgerEnd();
    const declined = await call("reserve_tickets", { offerId: standard(s) });
    expect(declined.error).toMatchObject({ code: "USER_ACTION_REQUIRED", field: "paymentMethodId", reason: "CARD_DECLINED", retryable: false });
    expect([(await observed("/api/v1/orders", guest)).items, await chargesOf(guest)]).toEqual([[], []]);
    const paid = await call("reserve_tickets", { offerId: standard(s), paymentMethodId: methods[1]?.paymentMethodId });
    expect(paid.reservation.reservationStatus).toBe("ReservationConfirmed");
    expect(await chargesOf(guest)).toEqual([[paid.reservation.totalPrice, 0, methods[1]?.paymentMethodId]]);
    // Each call holds and then buys, as the site sells: the second holds the same places again, which nobody else could take meanwhile.
    expect((await since(from)).map((e) => e.replace(` by ${guest.email} via webmcp`, ""))).toEqual(["write hold hold ok", "write order create refused CARD_DECLINED", "write hold hold ok", "write order create ok"]);
  });

  it("answers what is wrong with a call in the envelope, naming the argument, and what is not there as not found", async () => {
    const guest = clean("declines")[1] as Persona;
    const { call } = await browser(guest);
    const s = film();
    const adults = h.quiet("film", (x) => h.index.event(x.eventId).ageRule === "15");
    const offerId = standard(s);
    const cases: [string, Json, Json][] = [
      ["search_events", { startDate: "next week" }, { code: "INVALID_ARGUMENT", field: "startDate", retryable: true }],
      ["get_event", { eventId: "sh-00000" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["get_ticket_offers", { eventId: "sh-00000" }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["reserve_tickets", { offerId: "of_bm90LWFuLW9mZmVy" }, { code: "NOT_FOUND", field: "offerId", reason: "UNKNOWN_OFFER" }],
      ["reserve_tickets", { offerId: "an offer I made up" }, { code: "NOT_FOUND", field: "offerId", reason: "HOLD_NOT_FOUND" }],
      ["reserve_tickets", { offerId: offerIdOf({ showingId: "sh-00000", section: "standard", quantity: 2 }) }, { code: "NOT_FOUND", reason: "NOT_FOUND" }],
      ["reserve_tickets", { offerId: offerIdOf({ showingId: s.id, section: "gods", quantity: 2 }) }, { code: "NOT_FOUND", field: "offerId", reason: "UNKNOWN_TIER" }],
      ["reserve_tickets", { offerId: standard(s, 9) }, { code: "INVALID_ARGUMENT", field: "ticketTypes", reason: "TOO_MANY_TICKETS" }],
      ["reserve_tickets", { offerId, ticketTypes: { family: 3 } }, { code: "INVALID_ARGUMENT", field: "ticketTypes", reason: "FAMILY_BUNDLE_OF_FOUR" }],
      ["reserve_tickets", { offerId: standard(adults), ticketTypes: { adult: 1, child: 2 } }, { code: "PERMISSION_DENIED", field: "ticketTypes", reason: "AGE_RESTRICTED" }],
      ["reserve_tickets", { offerId, seats: ["ZZ99", "ZZ98"] }, { code: "NOT_FOUND", field: "seats", reason: "UNKNOWN_SEAT" }],
      ["reserve_tickets", { offerId, seats: ["A3"], ticketTypes: { adult: 2 } }, { code: "INVALID_ARGUMENT", reason: "BAD_SELECTION" }],
      ["reserve_tickets", { offerId, extras: [{ extraId: "programme" }] }, { code: "INVALID_ARGUMENT", field: "extras", reason: "EXTRA_NOT_OFFERED" }],
      ["reserve_tickets", { offerId, paymentMethodId: "pm_nobodys" }, { code: "NOT_FOUND", field: "paymentMethodId", reason: "UNKNOWN_PAYMENT_METHOD" }],
      ["reserve_tickets", { offerId, card: { number: "4242424242424242" } }, { code: "INVALID_ARGUMENT", field: "card" }],
      ["get_reservation", { reservationId: "OR-00000" }, { code: "NOT_FOUND" }],
      ["cancel_reservation", { reservationId: "OR-00000" }, { code: "NOT_FOUND", field: "reservationId", reason: "ORDER_NOT_FOUND" }],
      ["update_reservation", { reservationId: "OR-00000", offerId }, { code: "NOT_FOUND", field: "reservationId", reason: "ORDER_NOT_FOUND" }],
    ];
    for (const [tool, args, error] of cases) expect([tool, JSON.stringify(args), (await call(tool, args)).error]).toEqual([tool, JSON.stringify(args), expect.objectContaining(error)]);
    // None of them bought anything.
    expect([((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).length, await chargesOf(guest)]).toEqual([0, []]);
  });
});

describe.skipIf(!DB)("a workspace minted with common-per-page@1 (real Postgres)", () => {
  const SITE_WIDE = ["search_events", ...KIT];
  const with_ = (...more: string[]) => TOOLS.filter((name) => SITE_WIDE.includes(name) || more.includes(name));
  /** A call of a tool the page at `path` registers: refused here, before the site is asked, when the page does not have it. */
  const on = async (jar: Jar, path: string, name: string, args: Json = {}): Promise<Answer> => {
    const page = await jar.bridge(path);
    expect([path, name, page.tools.includes(name)]).toEqual([path, name, true]);
    return page.call(name, args);
  };

  it("registers on each kind of page that page's tools alone, where common@1 registers all twelve; a direct MCP client, which has no pages, lists the twelve", async () => {
    const [guest] = clean() as [Persona];
    const jar = await h.jar(PER_PAGE).signIn(guest);
    const s = film();
    const pages: [string, string[]][] = [["/", []], ["/whats-on", []], [`/events/${s.eventId}`, ["get_event", "get_ticket_offers"]], [`/venues/${s.venueId}`, []], [`/showtimes/${s.id}/seats`, ["get_ticket_offers", "begin_checkout"]], ["/account/orders", ["list_reservations"]], ["/account", ["list_reservations"]], ["/help", []]];
    for (const [path, more] of pages) expect([path, (await jar.bridge(path)).tools]).toEqual([path, with_(...more)]);
    // The same page of a workspace minted with common@1: all twelve.
    expect((await (await h.jar(COMMON).signIn(guest)).bridge(`/showtimes/${s.id}/seats`)).tools).toEqual(TOOLS);
    expect(await h.mcpTools(PER_PAGE)).toEqual(TOOLS);
  });

  it("walks a purchase page by page: offers on the event's page, held on the seats page, bought on the payment page and nowhere before it, refunded on the order's own page; the rows and the ledger are what common@1 leaves", async () => {
    const guest = clean()[4] as Persona;
    const jar = await h.jar(PER_PAGE).signIn(guest);
    const s = film();
    const from = await h.ledgerEnd();
    const [eventPage, seatsPage] = [`/events/${s.eventId}`, `/showtimes/${s.id}/seats`];
    expect((await on(jar, eventPage, "get_event", { eventId: s.id })).event.name).toBe(h.index.event(s.eventId).title);
    const offers = await on(jar, eventPage, "get_ticket_offers", { eventId: s.id, quantity: 2 });
    const checkout = await on(jar, seatsPage, "begin_checkout", { offerId: offers.offers[0].offerId, fare: "flex" });
    // Neither the seats page nor the review of the hold has a tool that buys: a person pays on the payment page, which the checkout names.
    const review = `/holds/${checkout.offerId}`;
    expect([(await jar.bridge(seatsPage)).tools.includes("reserve_tickets"), (await jar.bridge(review)).tools, checkout.checkoutPath]).toEqual([false, with_(), `${review}/pay`]);
    expect((await jar.bridge(checkout.checkoutPath)).tools).toEqual(with_("reserve_tickets", "update_reservation"));
    const bought = await on(jar, checkout.checkoutPath, "reserve_tickets", { offerId: checkout.offerId });
    expect(bought.reservation).toMatchObject({ reservationStatus: "ReservationConfirmed", eventId: s.id, totalPrice: checkout.totalPrice, fare: "flex" });
    const id = bought.confirmationNumber as string;
    expect([(await jar.bridge(`/orders/${id}/confirmed`)).tools, (await jar.bridge(`/orders/${id}`)).tools]).toEqual([with_("get_reservation", "cancel_reservation"), with_("get_reservation", "cancel_reservation")]);
    expect((await on(jar, "/account/orders", "list_reservations")).reservations.map((r: Answer) => r.reservationId)).toContain(id);
    const refund = (await on(jar, `/orders/${id}`, "get_reservation", { reservationId: id })).reservation.refundIfCancelledNow;
    const cancelled = await on(jar, `/orders/${id}/refund`, "cancel_reservation", { reservationId: id });
    expect([cancelled.reservationStatus, cancelled.refund.price, (await orderOf(guest, id)).status]).toEqual(["ReservationCancelled", refund, "refunded"]);
    // One hold, one order, one refund, each through a page's tool: what the same calls leave whatever the placement.
    expect(await since(from)).toEqual(["write hold hold ok", "write order create ok", "write order refund ok"].map((line) => `${line} by ${guest.email} via webmcp`));
  });
});
