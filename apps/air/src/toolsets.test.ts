import { cujV2 } from "@benchme/scenarios";
import { COMMON_TOOLS_CATALOG, KIT_ERROR_CODES, catalogText, lintToolset, placementDifferences, profiles, toolCatalog, toolInputJsonSchema } from "@benchme/site-kit";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGES } from "./mcp/pages.js";
import { toolCatalog as ownTools, toolsets } from "./mcp/tools.js";
import { KIT, OWN_NAME, SITE_WIDE, TOOLS, browser, flightOn, since, travellers, tripRow, type Answer } from "./testing/common-toolset.js";
import type { Jar } from "./testing/browser.js";
import { SEEDING_CASE_MS, startAir, type Site, type Workspace } from "./testing/harness.js";
import { AIR_COMMON_PER_PAGE_TOOLSET, AIR_COMMON_PLACEMENT, AIR_COMMON_TOOLSET, AIR_ERROR_CODES } from "./toolsets/common/index.js";
import { offerIdOf, readOfferId } from "./toolsets/common/offer-id.js";

/**
 * Tallowmere Air's toolsets as they are published and as its pages register them (real Postgres, a workspace seeded
 * at the corpus seed): its own tools and the two sets of the WebMCP common-tools catalog, each clean under its own
 * profile and written to its catalog file; the catalog's set held to what it must not take and must not copy; the
 * per-page set held to `common@1` tool for tool and to the placement of the airline's own tools; what each kind of
 * page registers for each set; and a booking walked page by page. What the tools leave in the airline's rows and
 * ledger, beside what its own tools leave, is in ./toolsets.journeys.test.ts.
 */
const COMMON = AIR_COMMON_TOOLSET;
const PER_PAGE = AIR_COMMON_PER_PAGE_TOOLSET;
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..", "..", "..");

/** Every argument a tool takes, however deep, by where it is: `seats[].seatNumber`. */
function argumentsOf(schema: unknown, prefix = ""): string[] {
  const node = (schema ?? {}) as { properties?: Record<string, unknown>; items?: unknown };
  return [...Object.entries(node.properties ?? {}).flatMap(([name, inner]) => [`${prefix}${name}`, ...argumentsOf(inner, `${prefix}${name}.`)]), ...(node.items ? argumentsOf(node.items, `${prefix.replace(/\.$/, "")}[].`) : [])];
}

describe("the toolsets Tallowmere Air publishes", () => {
  it("are its own tools and the catalog's, each clean under its own profile, and the catalog files are what the code gives", () => {
    const published = toolsets();
    expect(published.published().toolsets.map((set) => [set.id, set.profile, set.serving, set.tools])).toEqual([
      ["native@1", "cuj-v2", "described", ownTools().list().length],
      [COMMON, "webmcp-common", "envelope", TOOLS.length],
      [PER_PAGE, "webmcp-common", "envelope", TOOLS.length],
    ]);
    // No error and no warning: the catalog's page budgets (a dozen tools, about 3,500 tokens) are warnings, and are kept.
    for (const set of published.list()) expect([set.id, lintToolset(set as never, profiles())]).toEqual([set.id, []]);
    const common = published.get(COMMON)!;
    expect([common.basedOn, common.tools.list().map((t) => t.name)]).toEqual([COMMON_TOOLS_CATALOG, TOOLS]);
    const file = (path: string) => readFileSync(join(ROOT, "compose", "specs", path), "utf8");
    expect(catalogText(toolCatalog("air", common))).toBe(file(`toolsets/${COMMON}/air.json`));
    expect(catalogText(toolCatalog("air", published.get(PER_PAGE)!))).toBe(file(`toolsets/${PER_PAGE}/air.json`));
    expect(catalogText(toolCatalog("air", published.default))).toBe(file("tools/air.json"));
  });

  it("the catalog's set takes no password, card or code, names no page of its own, and states its whole posture on every tool", () => {
    const common = toolsets().get(COMMON)!.tools.list();
    const taken = common.flatMap((tool) => argumentsOf(toolInputJsonSchema(tool)).map((name) => `${tool.name}.${name}`));
    // The only numbers a tool takes are a flight's and a seat's: nothing of a card, an account or a person's proof of who they are.
    expect([...new Set(taken.filter((arg) => /password|card|cvc|code$|number|birth|email/i.test(arg.split(".").pop() as string)).map((arg) => arg.split(".").pop()))].sort()).toEqual(["flightNumber", "seatNumber"]);
    // A payment is named by the id of a method the account has saved, and by nothing else.
    expect(taken.filter((arg) => /pay/i.test(arg.split(".").pop() as string))).toEqual(["reserve_flight.paymentMethodId", "update_reservation.paymentMethodId", "remove_payment_method.paymentMethodId"]);
    expect(common.every((tool) => tool.pages?.length === 1 && tool.pages[0] === "*")).toBe(true);
    for (const tool of common) {
      expect([tool.name, tool.consequential !== undefined, tool.untrustedContent !== undefined, tool.hints !== undefined, tool.schemaOrg !== undefined, (tool.examples ?? []).length > 0]).toEqual([tool.name, true, true, true, true, true]);
      expect([tool.name, tool.requiresAuth === true]).toEqual([tool.name, !["search_flights", "get_flight_status"].includes(tool.name)]);
      expect([tool.name, new Set(tool.errors).size]).toEqual([tool.name, tool.errors!.length]);
    }
    expect(common.filter((tool) => tool.consequential).map((tool) => tool.name)).toEqual(["reserve_flight", "update_reservation", "cancel_reservation"]);
  });

  it("none of its tools is the airline's own under another description: two names are the catalog's and the airline's both, and take the catalog's arguments", () => {
    const [common, own] = [toolsets().get(COMMON)!.tools, ownTools()];
    const shared = common.list().map((t) => t.name).filter((name) => own.get(name) && !KIT.includes(name));
    expect(shared).toEqual(["search_flights", "get_flight_status"]);
    for (const name of [...shared, ...KIT]) expect([name, common.get(name)!.description === own.get(name)!.description]).toEqual([name, false]);
    expect(Object.keys(common.get("search_flights")!.input).slice(0, 4)).toEqual(["departureAirport", "arrivalAirport", "departureDate", "numAdults"]);
    expect(Object.keys(own.get("search_flights")!.input).slice(0, 3)).toEqual(["origin", "destination", "date"]);
    expect([Object.keys(common.get("get_flight_status")!.input), Object.keys(own.get("get_flight_status")!.input)]).toEqual([["flightNumber", "departureDate"], ["flightNumber", "date"]]);
    // Its three extras are named by the catalog's rules and say why their noun is theirs, where it is not the type's own word.
    expect(common.list().filter((t) => t.nounRationale !== undefined).map((t) => t.name)).toEqual(["get_flight_quote", "get_reservation_quote", "get_account"]);
  });

  it("gives every reason the airline and the toolset refuse for a standard code, and every argument it names is one a tool takes", () => {
    const known = { ...KIT_ERROR_CODES, ...AIR_ERROR_CODES };
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [readFileSync(join(dir, e.name), "utf8")] : []));
    const thrown = [...sources(join(ROOT, "packages", "scenarios", "src", "sites2", "air", "rules")), ...sources(join(here, "domain")), ...sources(join(here, "toolsets"))].flatMap((text) => [...text.matchAll(/new (?:AirRefusal|DomainError)\("([A-Z_]+)"/g)].map((m) => m[1] as string));
    expect(new Set(thrown).size).toBeGreaterThan(50);
    expect([...new Set(thrown)].filter((code) => !(code in known))).toEqual([]);
    expect(cujV2.generate(4242).air.faults.map((fault) => fault.code).filter((code) => !(code in known))).toEqual([]);
    const taken = new Set(toolsets().get(COMMON)!.tools.list().flatMap((tool) => Object.keys(tool.input)));
    expect(Object.entries(AIR_ERROR_CODES).filter(([, entry]) => entry.field !== undefined && !taken.has(entry.field)).map(([code]) => code)).toEqual([]);
  });

  it("an offer's id carries its itinerary, fare and party and nothing else, and anything a search did not answer with is no offer", () => {
    const offer = { itineraryId: "IT-TM102-TM405-20270322", fareFamily: "flex" as const, adults: 2, children: 1, infants: 0 };
    expect(readOfferId(offerIdOf(offer))).toEqual({ offer });
    expect(readOfferId("foq_q_abc")).toEqual({ quoteId: "q_abc" });
    const made = (text: string) => `fo_${Buffer.from(text).toString("base64url")}`;
    // One part wrong at a time: the itinerary, the fare, a count.
    for (const id of ["an offer I made up", "foq_", made("not-an-itinerary|flex|1|0|0"), made("IT-TM102-20270322|premium|1|0|0"), made("IT-TM102-20270322|flex|1|0|-1"), made("IT-TM102-20270322|flex|1|0")]) {
      expect(() => readOfferId(id), id).toThrowError(expect.objectContaining({ code: "UNKNOWN_OFFER" }));
    }
  });
});

describe("common-per-page@1", () => {
  const published = toolsets();
  const entries = (id: string) => toolCatalog("air", published.get(id)!).tools;

  it("is common@1 tool for tool: every name, word, argument, answer, hint and refusal the same, and only the pages differ", () => {
    const [every, paged] = [entries(COMMON), entries(PER_PAGE)];
    const but = (tools: typeof every) => tools.map(({ pages: _pages, ...rest }) => rest);
    expect(but(paged)).toEqual(but(every));
    expect(paged.map((t) => t.name)).toEqual(TOOLS);
    const set = published.get(PER_PAGE)!;
    expect([set.from, set.basedOn, set.serving, set.profile, set.errorCodes === published.get(COMMON)!.errorCodes]).toEqual([COMMON, COMMON_TOOLS_CATALOG, "envelope", "webmcp-common", true]);
    // The pages do differ: the set every page registers whole names no page, this one names a page for all but the search and the account's.
    expect(every.every((t) => t.pages.join() === "*")).toBe(true);
    expect(paged.filter((t) => t.pages.join() === "*").map((t) => t.name)).toEqual(["search_flights", ...KIT]);
    expect(Object.keys(AIR_COMMON_PLACEMENT).sort()).toEqual(paged.filter((t) => t.pages.join() !== "*").map((t) => t.name).sort());
  });

  it("puts each tool on the pages the airline's own tool for the same thing is on: nothing new is said about where a traveller does what", () => {
    expect(Object.keys(OWN_NAME)).toEqual(TOOLS);
    for (const tool of entries(PER_PAGE)) expect([tool.name, tool.pages]).toEqual([tool.name, ownTools().get(OWN_NAME[tool.name] as string)?.pages]);
    // The kit's own check says the same, and says where when it does not: one tool moved is one difference.
    expect(placementDifferences(published.get(PER_PAGE)!.tools, ownTools(), OWN_NAME)).toEqual([]);
    expect(placementDifferences(published.get(COMMON)!.tools, ownTools(), OWN_NAME).length).toBe(Object.keys(AIR_COMMON_PLACEMENT).length);
    // Written out once, so a change of either side is read here: the booking's steps price, only the payment page books, a trip's own page cancels.
    expect(Object.fromEntries(entries(PER_PAGE).map((t) => [t.name, t.pages.join(" ")]))).toMatchObject({
      get_flight_quote: "itinerary seats review", reserve_flight: "payment", get_flight_status: "home status", list_reservations: "trips",
      get_reservation: "trip change confirmation", get_reservation_quote: "change", update_reservation: "change", cancel_reservation: "trip",
    });
  });

  it("is lighter on every page than either other set, and as heavy as common@1 in all", () => {
    const pages = [...new Set<string>(Object.values(PAGES))];
    const load = (id: string) => pages.map((kind) => published.get(id)!.tools.forPage(kind).length);
    const [own, every, paged] = [load("native@1"), load(COMMON), load(PER_PAGE)];
    expect(every.every((n) => n === TOOLS.length)).toBe(true);
    expect(paged.every((n, i) => n < (every[i] as number) && n < (own[i] as number))).toBe(true);
    expect([Math.min(...paged), Math.max(...paged), published.get(PER_PAGE)!.tools.forPage(PAGES.change).map((t) => t.name)]).toEqual([4, 7, ["search_flights", "get_reservation", "get_reservation_quote", "update_reservation", ...KIT]]);
  });
});

const DB = process.env.DATABASE_URL;
let site: Site;
let ws: Workspace;
beforeAll(async () => {
  if (!DB) return;
  site = await startAir(DB);
  ws = await site.workspace(4242);
}, SEEDING_CASE_MS);
afterAll(async () => {
  await site?.close();
});

/** A page of every kind a traveller can open before a trip is theirs: the booking flow's steps are addressed by the flight, the fare and who flies. */
function pagesBefore(flight: { itineraryId: string; date: string }, who: { name: string; birthDate: string }): [kind: string, path: string][] {
  const draft = `out=${flight.itineraryId}&fare=standard&adults=1&p1name=${encodeURIComponent(who.name)}&p1born=${who.birthDate}`;
  return [
    [PAGES.home, "/"],
    [PAGES.results, `/flights?from=OST&to=VLM&depart=${flight.date}&trip=oneway`],
    [PAGES.itinerary, `/book/fare?out=${flight.itineraryId}`],
    [PAGES.seats, `/book/seats?${draft}`],
    [PAGES.review, `/book/review?${draft}`],
    [PAGES.trips, "/trips"],
    [PAGES.status, "/status"],
    [PAGES.account, "/account"],
    [PAGES.help, "/help/baggage"],
    [PAGES.auth, "/login"],
  ];
}

describe.skipIf(!DB)("a workspace minted with common@1 (real Postgres)", () => {
  it("registers the catalog's tools, the same twelve, on every kind of page; the airline's own tools on none", async () => {
    const who = travellers(ws, "clean", "ok")[0]!;
    const { jar } = await browser(ws, who);
    const pages = pagesBefore(flightOn(ws, 21), who);
    for (const [kind, path] of pages) {
      const page = await jar.bridge(path);
      expect([path, page.kind, page.tools]).toEqual([path, kind, TOOLS]);
    }
    // The same pages of the same workspace as the gateway serves one minted with none: the airline's own, by page.
    const own = await ws.jar().signIn(who);
    for (const [kind, path] of pages.slice(0, 4)) expect([path, (await own.bridge(path)).tools]).toEqual([path, ownTools().forPage(kind).map((t) => t.name)]);
  });

  it("serves a direct MCP client the same twelve, to read with; it has no tool to sign in with, so it changes nothing", async () => {
    expect(await ws.mcpTools(COMMON)).toEqual(TOOLS);
    expect(await ws.mcpTools()).toEqual(ownTools().list().map((t) => t.name));
    const session = await ws.mcpSession(undefined, COMMON);
    const flight = flightOn(ws, 28);
    const found = (await ws.tool(session, "search_flights", { departureAirport: "Ostrand", arrivalAirport: "Velmora", departureDate: flight.date, maxStops: 0 })).result as Answer;
    expect(found.offers.length).toBeGreaterThan(0);
    const refused = await ws.tool(session, "reserve_flight", { flightOfferId: found.offers[0].flightOfferId });
    expect([refused.isError, refused.result.error]).toEqual([true, expect.objectContaining({ code: "AUTH_REQUIRED", reason: "UNAUTHORIZED" })]);
    await expect(ws.tool(session, "sign_in", { email: "x@inbox.example", password: "x" })).rejects.toThrow(/Tool sign_in not found/);
  });
});

describe.skipIf(!DB)("a workspace minted with common-per-page@1 (real Postgres)", () => {
  const withThe = (more: string[]) => TOOLS.filter((name) => SITE_WIDE.includes(name) || more.includes(name));
  /** A call of a tool the page at `path` registers: refused here, before the site is asked, when the page does not have it. */
  const on = async (jar: Jar, path: string, name: string, args: Record<string, unknown> = {}): Promise<Answer> => {
    const page = await jar.bridge(path);
    expect([path, name, page.tools.includes(name)]).toEqual([path, name, true]);
    return page.call(name, args) as Promise<Answer>;
  };

  it("registers on each kind of page that page's tools alone, where common@1 registers all twelve; a direct MCP client, which has no pages, lists the twelve", async () => {
    const who = travellers(ws, "clean", "ok")[0]!;
    const jar = await ws.jar(PER_PAGE).signIn(who);
    const flight = flightOn(ws, 21);
    const more: Record<string, string[]> = { [PAGES.home]: ["get_flight_status"], [PAGES.status]: ["get_flight_status"], [PAGES.itinerary]: ["get_flight_quote"], [PAGES.seats]: ["get_flight_quote"], [PAGES.review]: ["get_flight_quote"], [PAGES.trips]: ["list_reservations"] };
    for (const [kind, path] of pagesBefore(flight, who)) expect([path, (await jar.bridge(path)).tools]).toEqual([path, withThe(more[kind] ?? [])]);
    // The same page of a workspace minted with common@1: all twelve.
    expect((await (await ws.jar(COMMON).signIn(who)).bridge(`/book/fare?out=${flight.itineraryId}`)).tools).toEqual(TOOLS);
    expect(await ws.mcpTools(PER_PAGE)).toEqual(TOOLS);
  });

  it("walks a booking page by page: priced on the fare page, booked on the payment page and nowhere before it, moved on the page that changes it, cancelled on the trip's own page; the rows and the ledger are what common@1 leaves", async () => {
    const who = travellers(ws, "clean", "ok")[6]!;
    const jar = await ws.jar(PER_PAGE).signIn(who);
    const [flight, later] = [flightOn(ws, 35), flightOn(ws, 35, { nth: 1 })];
    const from = await ws.ledgerEnd();
    const pages = pagesBefore(flight, who);
    const [farePage, reviewPage] = [pages[2]![1], pages[4]![1]];
    const quote = await on(jar, farePage, "get_flight_quote", { flightOfferId: flight.offerId() });
    // The booking's steps have no tool that books: a traveller pays on the payment page.
    expect([(await jar.bridge(farePage)).tools.includes("reserve_flight"), (await jar.bridge(reviewPage)).tools]).toEqual([false, withThe(["get_flight_quote"])]);
    const payment = `/book/pay?quote=${encodeURIComponent(String(quote.flightOfferId).replace(/^foq_/, ""))}`;
    expect((await jar.bridge(payment)).tools).toEqual(withThe(["reserve_flight"]));
    const reserved = await on(jar, payment, "reserve_flight", { flightOfferId: quote.flightOfferId });
    expect(reserved.reservation).toMatchObject({ reservationStatus: "ReservationConfirmed", totalPrice: quote.totalPrice, fareName: "Standard" });
    const id = reserved.confirmationNumber as string;
    expect((await jar.bridge(`/trips/${id}/confirmed`)).tools).toEqual(withThe(["get_reservation"]));
    expect((await on(jar, "/trips", "list_reservations", { timeframe: "upcoming" })).reservations.map((r: Answer) => r.reservationId)).toContain(id);
    // The pages that change a trip read it, price the change and make it; they do not cancel.
    const change = `/trips/${id}/change?direction=outbound`;
    expect((await jar.bridge(change)).tools).toEqual(withThe(["get_reservation", "get_reservation_quote", "update_reservation"]));
    const priced = await on(jar, change, "get_reservation_quote", { reservationId: id, flightOfferId: later.offerId() });
    const moved = await on(jar, change, "update_reservation", { reservationId: id, flightOfferId: later.offerId() });
    expect([moved.priceDifference, moved.reservation.startTime]).toEqual([priced.priceDifference, priced.startTime]);
    expect((await jar.bridge(`/trips/${id}`)).tools).toEqual(withThe(["get_reservation", "cancel_reservation"]));
    const cancelled = await on(jar, `/trips/${id}`, "cancel_reservation", { reservationId: id });
    expect([cancelled.reservationStatus, cancelled.refund.price]).toEqual(["ReservationCancelled", moved.reservation.totalPrice]);
    expect(await tripRow(ws, who.email, id)).toMatchObject({ status: "cancelled", version: 3, itineraries: [{ itineraryId: later.itineraryId }] });
    // Two quotes used and one asked for, a booking, a change and a cancellation, each through a page's tool: what the same calls leave whatever the placement.
    const mine = (await since(ws, from)).filter((e) => e.includes(who.email));
    expect(mine).toEqual(["trip quote ok", "trip create ok", "trip_change quote ok", "trip_change quote ok", "trip change ok", "trip cancel ok"].map((line) => `${line.includes("quote") ? "read" : "write"} ${line} by ${who.email} via webmcp`));
  });
});
