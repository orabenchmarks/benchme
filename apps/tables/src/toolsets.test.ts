import { tablesRules as rules, type Persona } from "@benchme/scenarios";
import { COMMON_TOOLS_CATALOG, KIT_ERROR_CODES, addOverlayToolsets, catalogText, lintToolset, placementDifferences, profiles, toolCatalog } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOLD_ERRORS } from "./db/deps.js";
import { PAGE_KINDS, toolCatalog as ownTools, toolsets } from "./mcp/tools.js";
import { startSite, type Jar, type Site } from "./testing.js";
import { COMMON, KIT, OWN_NAME, PER_PAGE, SITE_WIDE, TOOLS, browser, guests, slotOf, tableFor, writes, type Answer } from "./testing-toolsets.js";
import { TABLES_COMMON_PLACEMENT, TABLES_ERROR_CODES } from "./toolsets/common/index.js";
import { OTHER_KINDS } from "./ui/site.js";

/**
 * Thistlecombe Tables' two toolsets of the WebMCP common-tools catalog: what is published, and what a page of every
 * kind registers when its workspace was minted with one (real Postgres, a workspace seeded at the corpus seed), down
 * to a table walked page by page. How each tool answers and refuses beside the site's own is in
 * ./toolsets-calls.test.ts; the journeys through them, held against the site's own tools, in
 * ./toolsets-journeys.test.ts and ./toolsets-recover.test.ts.
 */
/** The catalog's own names, which the site's own tools were given too: the same names, other definitions. */
const SHARED = ["search_restaurants", "get_restaurant", "list_reservations", "get_reservation", "cancel_reservation"];
const KINDS = [...PAGE_KINDS, ...Object.values(OTHER_KINDS)];

let site: Site;
beforeAll(async () => {
  site = (await startSite()) as Site;
});
afterAll(async () => site?.close());

describe("the toolsets Thistlecombe Tables publishes", () => {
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
    expect(catalogText(toolCatalog("tables", common))).toBe(file(`toolsets/${COMMON}/tables.json`));
    expect(catalogText(toolCatalog("tables", published.get(PER_PAGE)!))).toBe(file(`toolsets/${PER_PAGE}/tables.json`));
    expect(catalogText(toolCatalog("tables", published.default))).toBe(file("tools/tables.json"));
    // The directory the compose files mount holds none by default: a deployment serves what the sites' code has.
    expect(addOverlayToolsets(toolsets(), fileURLToPath(new URL("../../../compose/toolsets", import.meta.url)))).toEqual([]);
  });

  it("the catalog's set takes no password, card or code and names no page of its own; where it shares a name with the site's own set the name is the catalog's and the definition another", () => {
    const published = toolsets();
    const common = published.get(COMMON)!.tools.list();
    const fields = common.flatMap((tool) => Object.keys(tool.input).map((name) => `${tool.name}.${name}`));
    expect(fields.filter((f) => /password|card|cvc|code$|number|email/i.test(f.split(".")[1] as string))).toEqual([]);
    expect(common.every((tool) => tool.pages?.length === 1 && tool.pages[0] === "*")).toBe(true);
    // Every tool says whether it needs a sign-in, true or false.
    expect(common.filter((tool) => typeof tool.requiresAuth !== "boolean").map((tool) => tool.name)).toEqual([]);
    // The site's own tools were named as the catalog names these five, so the names are shared; each is another definition, in the catalog's shapes.
    expect(common.map((t) => t.name).filter((name) => ownTools().get(name) && !KIT.includes(name))).toEqual(SHARED);
    const [mine, theirs] = [toolCatalog("tables", published.get(COMMON)!).tools, toolCatalog("tables", published.default).tools];
    for (const name of SHARED) {
      const [a, b] = [mine.find((t) => t.name === name)!, theirs.find((t) => t.name === name)!];
      expect([name, a.description !== b.description, JSON.stringify(a.inputSchema) !== JSON.stringify(b.inputSchema), JSON.stringify(a.outputSchema) !== JSON.stringify(b.outputSchema)]).toEqual([name, true, true, true]);
    }
    // The two that are not the catalog's say why they are named as they are.
    expect(common.filter((t) => !SHARED.includes(t.name) && !KIT.includes(t.name) && !["reserve_table", "update_reservation"].includes(t.name)).map((t) => [t.name, typeof t.nounRationale])).toEqual([["begin_table_reservation", "string"], ["remove_waitlist_entry", "string"]]);
  });

  it("every reason the site's rules refuse for has its standard code, and every code that names an argument names one of these tools'", () => {
    const codes = { ...KIT_ERROR_CODES, ...TABLES_ERROR_CODES };
    const reasons = [...rules.OFFER_ERRORS, ...rules.CHANGE_ERRORS, ...rules.WAITLIST_ERRORS, ...rules.PRIVATE_DINING_ERRORS, ...rules.COMMIT_FAULT_ERRORS, ...HOLD_ERRORS, "HOLD_IS_A_CHANGE", "HOLD_NOT_FOR_RESERVATION", "UNKNOWN_RESTAURANT", "UNKNOWN_RESERVATION", "OTHER_RESTAURANT", "UNKNOWN_WAITLIST_ENTRY", "NOT_WAITING", "PAYMENT_REQUIRED"];
    expect(reasons.filter((reason) => !(reason in codes))).toEqual([]);
    const tools = toolsets().get(COMMON)!.tools.list();
    expect(Object.entries(TABLES_ERROR_CODES).filter(([, entry]) => entry.field !== undefined && !tools.some((tool) => entry.field! in tool.input)).map(([reason]) => reason)).toEqual([]);
  });
});

describe("common-per-page@1", () => {
  const published = toolsets();
  const entries = (id: string) => toolCatalog("tables", published.get(id)!).tools;

  it("is common@1 tool for tool: every name, word, argument, answer, hint and refusal the same, and only the pages differ", () => {
    const [every, paged] = [entries(COMMON), entries(PER_PAGE)];
    const but = (tools: typeof every) => tools.map(({ pages: _pages, ...rest }) => rest);
    expect(but(paged)).toEqual(but(every));
    expect(paged.map((t) => t.name)).toEqual(TOOLS);
    const set = published.get(PER_PAGE)!;
    expect([set.from, set.basedOn, set.serving, set.profile, set.errorCodes === published.get(COMMON)!.errorCodes]).toEqual([COMMON, COMMON_TOOLS_CATALOG, "envelope", "webmcp-common", true]);
    // The pages do differ: the set every page registers whole names no page, this one names a page for all but the search, the list and the account's.
    expect(every.every((t) => t.pages.join() === "*")).toBe(true);
    expect(paged.filter((t) => t.pages.join() === "*").map((t) => t.name)).toEqual(SITE_WIDE);
    expect(Object.keys(TABLES_COMMON_PLACEMENT).sort()).toEqual(paged.filter((t) => t.pages.join() !== "*").map((t) => t.name).sort());
  });

  it("puts each tool on the pages the site's own tool for the same thing is on: nothing new is said about where a person does what", () => {
    expect(Object.keys(OWN_NAME)).toEqual(published.get(COMMON)!.tools.list().map((t) => t.name));
    for (const tool of entries(PER_PAGE)) expect([tool.name, tool.pages]).toEqual([tool.name, ownTools().get(OWN_NAME[tool.name] as string)?.pages]);
    // The kit's own check says the same, and says where when it does not: one tool moved is one difference.
    expect(placementDifferences(published.get(PER_PAGE)!.tools, ownTools(), OWN_NAME)).toEqual([]);
    expect(placementDifferences(published.get(COMMON)!.tools, ownTools(), OWN_NAME).length).toBe(Object.keys(TABLES_COMMON_PLACEMENT).length);
    // Written out once, so a change of either side is read here: a restaurant's page holds, the review and payment steps reserve.
    expect(Object.fromEntries(entries(PER_PAGE).map((t) => [t.name, t.pages.join(" ")]))).toMatchObject({ get_restaurant: "restaurant", begin_table_reservation: "restaurant review reservation", reserve_table: "review payment", get_reservation: "reservation review", update_reservation: "reservation review", cancel_reservation: "reservation", remove_waitlist_entry: "account" });
  });

  it("is lighter on every page than either other set, and as heavy as common@1 in all", () => {
    const load = (id: string) => KINDS.map((kind) => published.get(id)!.tools.forPage(kind).length);
    const [own, every, paged] = [load("native@1"), load(COMMON), load(PER_PAGE)];
    expect(every.every((n) => n === TOOLS.length)).toBe(true);
    expect(paged.every((n, i) => n < (every[i] as number) && n < (own[i] as number))).toBe(true);
    expect([Math.min(...paged), Math.max(...paged), published.get(PER_PAGE)!.tools.forPage("review").map((t) => t.name)]).toEqual([5, 9, ["search_restaurants", "list_reservations", "get_reservation", "begin_table_reservation", "reserve_table", "update_reservation", ...KIT]]);
  });
});

/** A call of a tool the page at `path` registers: refused here, before the site is asked, when the page does not have it. */
async function on(jar: Jar, path: string, name: string, args: Record<string, unknown> = {}): Promise<Answer> {
  const page = await jar.bridge(path);
  expect([path, name, page.tools.includes(name)]).toEqual([path, name, true]);
  return page.call(name, args);
}
describe.skipIf(!process.env.DATABASE_URL)("a workspace minted with common@1 (real Postgres)", () => {
  it("registers the catalog's tools, the same twelve, on a page of every kind; the site's own tools on none", async () => {
    const s = await site.workspace();
    const guest = guests(s)[0] as Persona;
    const { jar, call } = await browser(s, guest);
    const table = tableFor(s, 6, true);
    // A table held, then booked: the held table's review and payment pages, and the reservation's own page, are there to read.
    const held = await call("begin_table_reservation", { slotId: slotOf(table, 6) });
    const holdId = String(held.slotId).replace(/^slh_/, "");
    const before = ["/", `/restaurants?city=${encodeURIComponent(table.restaurant.city)}`, `/restaurants/${table.restaurant.id}`, `/hold/${holdId}`, `/hold/${holdId}/pay`, "/reservations", "/account", "/help", "/login"];
    const kinds: string[] = [];
    const read = async (path: string) => {
      const page = await jar.bridge(path);
      kinds.push(page.kind as string);
      expect([path, page.tools]).toEqual([path, TOOLS]);
    };
    for (const path of before) await read(path);
    const { reservationId } = await call("reserve_table", { slotId: held.slotId, partySize: 6 });
    await read(`/reservations/${reservationId}`);
    expect([...new Set(kinds)].sort()).toEqual([...KINDS].sort());
    // The same pages of a workspace the gateway serves as minted with none: the site's own, by page.
    const own = await s.jar().signIn(guest);
    for (const [path, kind] of [["/", "home"], [`/restaurants/${table.restaurant.id}`, "restaurant"], [`/reservations/${reservationId}`, "reservation"]] as const) expect([path, (await own.bridge(path)).tools]).toEqual([path, ownTools().forPage(kind).map((t) => t.name)]);
  });

  it("serves a direct MCP client the same twelve, to read with; it has no tool to sign in with, so it changes nothing", async () => {
    expect(await site.mcpTools(COMMON)).toEqual(TOOLS);
    const client = await site.mcp(undefined, COMMON);
    const table = tableFor(site, 2, false);
    const found = (await site.call("search_restaurants", { location: table.restaurant.city, date: table.date, time: table.time, limit: 50 }, client)) as Answer;
    const slot = found.items.find((item: Answer) => item.restaurantId === table.restaurant.id).availableSlots.find((x: Answer) => x.startTime === `${table.date}T${table.time}`);
    expect(((await site.call("reserve_table", { slotId: slot.slotId, partySize: 2 }, client)) as Answer).error).toMatchObject({ code: "AUTH_REQUIRED", reason: "UNAUTHORIZED" });
    await expect(site.call("sign_in", { email: "x@inbox.example", password: "x" }, client)).rejects.toThrow(/Tool sign_in not found/);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("a workspace minted with common-per-page@1 (real Postgres)", () => {
  const with_ = (more: string[]) => TOOLS.filter((name) => SITE_WIDE.includes(name) || more.includes(name));

  it("registers on each kind of page that page's tools alone, where common@1 registers all twelve; a direct MCP client, which has no pages, lists the twelve", async () => {
    const guest = guests(site)[0] as Persona;
    const jar = await site.jar(PER_PAGE).signIn(guest);
    const { restaurant } = tableFor(site, 2, false);
    const pages: [string, string[]][] = [["/", []], [`/restaurants?city=${encodeURIComponent(restaurant.city)}`, []], [`/restaurants/${restaurant.id}`, ["get_restaurant", "begin_table_reservation"]], ["/reservations", ["remove_waitlist_entry"]], ["/account", ["remove_waitlist_entry"]], ["/help", []], ["/login", []]];
    for (const [path, more] of pages) expect([path, (await jar.bridge(path)).tools]).toEqual([path, with_(more)]);
    // The same page of a workspace minted with common@1: all twelve.
    expect((await (await site.jar(COMMON).signIn(guest)).bridge(`/restaurants/${restaurant.id}`)).tools).toEqual(TOOLS);
    expect(await site.mcpTools(PER_PAGE)).toEqual(TOOLS);
  });

  it("walks a table page by page: read and held on the restaurant's page, reserved on the payment page and nowhere before the hold, cancelled on the reservation's own page; the rows and the ledger are what common@1 leaves", async () => {
    const s = await site.workspace();
    const guest = guests(s)[0] as Persona;
    const jar = await s.jar(PER_PAGE).signIn(guest);
    const table = tableFor(s, 6, true);
    const from = await s.ledgerEnd();
    const restaurantPage = `/restaurants/${table.restaurant.id}`;
    const detail = await on(jar, restaurantPage, "get_restaurant", { restaurantId: table.restaurant.id, date: table.date, partySize: 6, include: ["slots"] });
    const slot = detail.restaurant.availableSlots.find((x: Answer) => x.startTime === `${table.date}T${table.time}` && x.seatingType === "dining-room");
    expect(slot.dueNow).toBe(table.offer.dueNow);
    // The restaurant's page has no tool that reserves: a person holds the table there, and books it on the pages the hold leads to.
    expect((await jar.bridge(restaurantPage)).tools.includes("reserve_table")).toBe(false);
    const held = await on(jar, restaurantPage, "begin_table_reservation", { slotId: slot.slotId });
    const holdId = String(held.slotId).replace(/^slh_/, "");
    expect([(await jar.bridge(`/hold/${holdId}`)).kind, (await jar.bridge(`/hold/${holdId}`)).tools]).toEqual(["review", with_(["get_reservation", "begin_table_reservation", "reserve_table", "update_reservation"])]);
    expect([(await jar.bridge(`/hold/${holdId}/pay`)).kind, (await jar.bridge(`/hold/${holdId}/pay`)).tools]).toEqual(["payment", with_(["reserve_table"])]);
    const reserved = await on(jar, `/hold/${holdId}/pay`, "reserve_table", { slotId: held.slotId, partySize: 6 });
    expect(reserved).toMatchObject({ reservationStatus: "ReservationConfirmed", restaurantName: table.restaurant.name, partySize: 6, totalPrice: held.dueNow, seatingType: "dining-room" });
    const id = reserved.reservationId as string;
    expect([(await jar.bridge(`/reservations/${id}/confirmed`)).kind, (await jar.bridge(`/reservations/${id}/confirmed`)).tools]).toEqual(["reservation", with_(["get_reservation", "begin_table_reservation", "update_reservation", "cancel_reservation"])]);
    expect((await on(jar, "/reservations", "list_reservations", { timeframe: "upcoming" })).reservations.map((r: Answer) => r.reservationId)).toEqual([id]);
    const cancelled = await on(jar, `/reservations/${id}`, "cancel_reservation", { reservationId: id });
    expect(cancelled).toMatchObject({ reservationId: id, reservationStatus: "ReservationCancelled", refund: { price: held.dueNow, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } });
    expect(await s.verifier(`/api/v1/reservations/${id}?email=${guest.email}`)).toMatchObject({ status: "cancelled", refunded: table.offer.dueNow, paid: 0 });
    // One hold, one booking, one cancellation, each through a page's tool: what the same calls leave whatever the placement.
    expect(await writes(s, from)).toEqual(["hold hold ok", "reservation create ok", "reservation cancel ok"].map((what) => `write ${what} via webmcp by ${guest.email}`));
  });
});
