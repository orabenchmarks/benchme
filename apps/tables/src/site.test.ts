import { CUJ2_SITE_VERTICAL, tablesRules as rules, tablesSituations as situations, type Persona } from "@benchme/scenarios";
import { KIT_TOOLS, catalogProblems, catalogText, missingToolMetadata, toolCatalog as catalogOf } from "@benchme/site-kit";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_KINDS, tablesTools, toolCatalog } from "./mcp/tools.js";
import { brief, inRole, startSite, type Site } from "./testing.js";

/** The site as a whole: what it is seeded with, what its reads answer, its waitlist and private dining, and its tools. */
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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("the site's tools", () => {
  const registry = toolCatalog();

  it("are the contract's ten, the site's own six, and the kit's nine, each with its full metadata", () => {
    const contract = ["search_restaurants", "get_restaurant", "find_tables", "hold_table", "book_table", "list_reservations", "get_reservation", "change_reservation", "cancel_reservation", "join_waitlist"];
    const own = tablesTools().list().map((t) => t.name);
    expect(contract.filter((name) => !own.includes(name))).toEqual([]);
    expect(own.filter((name) => !contract.includes(name)).sort()).toEqual(["cancel_waitlist_entry", "get_hold", "list_menu", "list_private_dining_requests", "list_waitlist_entries", "request_private_dining"]);
    expect(registry.list().map((t) => t.name)).toEqual([...own, ...KIT_TOOLS]);
    expect(catalogProblems(registry)).toEqual([]);
    for (const tool of registry.list()) {
      expect([tool.name, missingToolMetadata(tool), tool.vertical, tool.output !== undefined]).toEqual([tool.name, [], CUJ2_SITE_VERTICAL.tables, true]);
      // A page kind is one the site has, or every page.
      expect([tool.name, (tool.pages ?? []).filter((kind) => kind !== "*" && !(PAGE_KINDS as readonly string[]).includes(kind))]).toEqual([tool.name, []]);
    }
  });

  it("take no price, and no email or name as who is asking; a write says it may be refused for want of a sign-in", () => {
    const takes = (name: string) => Object.keys(registry.get(name)!.input);
    expect(registry.list().filter((t) => takes(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    // Nothing that holds, books, changes or undoes is told what it costs or whose it is: a search may still filter by price band.
    expect(registry.list().filter((t) => t.effect !== "read").flatMap((t) => takes(t.name)).filter((arg) => /price|amount|total|deposit|guestName/i.test(arg))).toEqual([]);
    for (const tool of tablesTools().list().filter((t) => t.effect !== "read")) expect([tool.name, tool.errors?.includes("UNAUTHORIZED"), tool.hints?.readOnly]).toEqual([tool.name, true, false]);
    for (const tool of tablesTools().list().filter((t) => t.effect === "read")) expect([tool.name, tool.hints]).toEqual([tool.name, { readOnly: true, destructive: false, idempotent: true }]);
    expect(tablesTools().list().filter((t) => t.hints?.destructive).map((t) => t.name)).toEqual(["cancel_reservation", "cancel_waitlist_entry"]);
  });

  it("state no policy in a description: no amount, no number of hours, no party limit", () => {
    for (const tool of tablesTools().list()) expect([tool.name, /\$\d|\d+ ?hours?|\bup to \d|\d+ guests|\bunder-12|12\+/i.test(tool.description)]).toEqual([tool.name, false]);
  });

  it("are what compose/specs/tools/tables.json lists, byte for byte", () => {
    expect(readFileSync(join(ROOT, "compose", "specs", "tools", "tables.json"), "utf8")).toBe(catalogText(catalogOf("tables", registry)));
  });

  it("register on a page the site-wide tools and the ones of its kind", () => {
    const names = (kind: string) => registry.forPage(kind).map((t) => t.name);
    const siteWide = ["search_restaurants", "list_reservations", ...KIT_TOOLS];
    expect(names("home")).toEqual(["search_restaurants", "find_tables", "list_reservations", ...KIT_TOOLS]);
    expect(names("payment").filter((n) => !siteWide.includes(n))).toEqual(["get_hold", "book_table", "change_reservation"]);
    expect(names("restaurant").filter((n) => !siteWide.includes(n))).toEqual(["get_restaurant", "list_menu", "find_tables", "hold_table", "join_waitlist", "request_private_dining"]);
    expect(names("reservation").filter((n) => !siteWide.includes(n))).toEqual(["find_tables", "get_reservation", "hold_table", "change_reservation", "cancel_reservation"]);
    for (const kind of PAGE_KINDS) expect([kind, siteWide.filter((n) => !names(kind).includes(n))]).toEqual([kind, []]);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("the site (real Postgres)", () => {
  it("is seeded with the scenario's rows: restaurants, menus, and the personas with an account, their cards and the deposits they have paid", async () => {
    const counts = async (table: string) => Number((await site.pool.query(`SELECT count(*) AS n FROM tables.${table} WHERE workspace_id = $1`, [site.ws])).rows[0].n);
    expect([await counts("restaurants"), await counts("menu_items"), await counts("blocks"), await counts("reservations"), await counts("waitlist"), await counts("declared_faults")]).toEqual([60, site.rows.menuItems.length, site.rows.blocks.length, site.rows.reservations.length, site.rows.waitlist.length, 9]);
    expect([await counts("users"), await counts("profiles"), await counts("charges")]).toEqual([32, 32, site.rows.charges.length]);
    expect(await counts("payment_methods")).toBe(inRole(site, "no-account").length === 16 ? site.personas.filter((p) => p.accounts.includes("tables")).reduce((n, p) => n + p.cards.length, 0) : -1);
    // Someone with an account signs in with their own password and reads their own profile; someone without has none to sign in to.
    const member = inRole(site, "upcoming-deposit")[0]!;
    expect(await site.call("get_account", {}, await site.mcp(member))).toMatchObject({ email: member.email, name: member.name, phone: member.phone, address: member.address });
    const stranger = inRole(site, "no-account")[0]!;
    expect(await site.call("sign_in", { email: stranger.email, password: stranger.password }, await site.mcp())).toMatchObject({ error: "BAD_CREDENTIALS" });
  });

  it("can be seeded again and is the same: nothing doubled, nothing a visitor did left over", async () => {
    const other = await site.workspace();
    const member = inRole(other, "clean")[0]!;
    const snapshot = async () => JSON.stringify([(await other.pool.query("SELECT id, doc FROM tables.reservations WHERE workspace_id = $1 ORDER BY id", [other.ws])).rows, (await other.pool.query("SELECT id, email, amount_cents, refunded_cents FROM tables.charges WHERE workspace_id = $1 ORDER BY id", [other.ws])).rows, (await other.pool.query("SELECT id, email FROM tables.payment_methods WHERE workspace_id = $1 ORDER BY id", [other.ws])).rows]);
    const before = await snapshot();
    const as = await other.mcp(member);
    const r = new situations.Scan(other.rows).ordinary()[0]!;
    const date = new situations.Scan(other.rows).dates(20, 40).find((d) => new situations.Scan(other.rows).offer(r, { date: d, time: "18:00", partySize: 2 }))!;
    const held = await other.call("hold_table", { restaurantId: r.id, date, time: "18:00", partySize: 2, area: "dining-room" }, as);
    expect(await other.call("book_table", { holdId: held.holdId, payment: { methodId: `pm_${member.id.replace("-", "")}c${member.cards.findIndex((c) => c.behaviour === "ok") + 1}` } }, as)).toMatchObject({ status: "confirmed" });
    expect(await snapshot()).not.toBe(before);
    expect((await other.post(`/internal/workspaces/${other.ws}/seed`, { scenario: "cuj-v2", seed: 4242 })).http).toBe(201);
    expect(await snapshot()).toBe(before);
    // A scenario that has no rows for the site leaves it empty, and says so.
    expect(await other.post(`/internal/workspaces/${other.ws}/seed`, { scenario: "nowhere-v1", seed: 1 })).toMatchObject({ http: 422, error: "UNKNOWN_SCENARIO" });
  });

  it("searches restaurants a page at a time, through REST and through the tool alike", async () => {
    const city = "Velmora";
    const expected = rules.searchRestaurants(site.rows.restaurants, { city }, (r, date) => scan.day(r.id, date));
    expect(expected.length).toBeGreaterThan(12);
    const first = await site.get(`/api/v1/restaurants?city=${city}`);
    expect((first.items as { id: string }[]).map((c) => c.id)).toEqual(expected.slice(0, 12).map((c) => c.id));
    const second = await site.call("search_restaurants", { city, cursor: first.nextCursor });
    expect([(second.items as { id: string }[]).map((c) => c.id), second.nextCursor]).toEqual([expected.slice(12).map((c) => c.id), null]);
    // Filters are the rules': the same query, the same cards, through either door.
    const q = { city: "Tessalind", maxPriceBand: 2, features: ["step-free"], dietary: ["vegetarian-menu"], date: scan.date(11), time: "19:30", partySize: 4, sort: "price-low" as const };
    const cards = rules.searchRestaurants(site.rows.restaurants, q, (r, date) => scan.day(r.id, date));
    expect(cards.length).toBeGreaterThan(0);
    expect((await site.call("search_restaurants", { ...q, limit: 50 })).items).toEqual(cards);
    expect((await site.get(`/api/v1/restaurants?city=Tessalind&maxPriceBand=2&features=step-free&dietary=vegetarian-menu&date=${q.date}&time=19:30&partySize=4&sort=price-low&limit=50`)).items).toEqual(cards);
    expect((await site.call("search_restaurants", { ...q, limit: 50, availableOnly: true })).items).toEqual(cards.filter((c) => (c.times ?? []).length > 0));
    expect(await site.get("/api/v1/restaurants?cuisine=martian")).toMatchObject({ http: 400, error: "BAD_REQUEST" });
  });

  it("reads a restaurant as its page shows it: its facts as fields, its policy in its own words", async () => {
    const r = scan.ordinary().find((x) => x.policy.deposits.length > 0 && x.setMenus.length > 0)!;
    const viaTool = await site.call("get_restaurant", { restaurantId: r.id });
    const { http: _toolStatus, ...shown } = viaTool;
    const { http: _restStatus, ...viaRest } = await site.get(`/api/v1/restaurants/${r.id}`);
    expect(shown).toEqual(rules.restaurantView(r));
    expect(viaRest).toEqual(shown);
    expect(shown).toMatchObject({ name: r.name, hours: r.hours, closedDay: r.closedDay, dietary: r.dietary, features: r.features, dressCode: r.dressCode, houseRules: r.houseRules, setMenus: r.setMenus });
    // What decides a booking is stated in the house rules, not handed over as numbers.
    for (const hidden of ["policy", "turnTimes", "serviceCharge", "corkage"]) expect([hidden, hidden in shown]).toEqual([hidden, false]);
    expect((shown.houseRules as { topic: string }[]).map((h) => h.topic)).toEqual(expect.arrayContaining(["deposits", "cancellation", "changes", "large-parties", "children", "time-limit", "corkage", "dress-code"]));
    expect(await site.call("get_restaurant", { restaurantId: "r-nowhere-01" })).toMatchObject({ error: "NOT_FOUND" });
    // Its menu, a page at a time, and by course and diet.
    const menu = site.rows.menuItems.filter((m) => m.restaurantId === r.id);
    const page = await site.call("list_menu", { restaurantId: r.id });
    expect([(page.items as unknown[]).length, page.nextCursor]).toEqual([12, "o12"]);
    expect((await site.get(`/api/v1/restaurants/${r.id}/menu?limit=50`)).items).toEqual(menu);
    expect((await site.call("list_menu", { restaurantId: r.id, course: "main", suits: "vegan", limit: 50 })).items).toEqual(menu.filter((m) => m.course === "main" && m.suits.includes("vegan")));
  });

  it("answers a day with the rules' own slots, through REST and through the tool, and records the look", async () => {
    const r = scan.ordinary().find((x) => x.setMenus.some((m) => m.kind === "tasting"))!;
    const date = scan.dates(10, 30).find((d) => (scan.slots(r, d, 2)?.setMenus.length ?? 0) > 0)!;
    const expected = scan.slots(r, date, 2)!;
    const from = await site.ledgerEnd();
    const viaTool = await site.call("find_tables", { restaurantId: r.id, date, partySize: 2, limit: 50 });
    expect(viaTool).toMatchObject({ open: true, closed: null, setMenus: expected.setMenus, items: expected.slots, nextCursor: null });
    const viaRest = await site.get(`/api/v1/restaurants/${r.id}/slots?date=${date}&partySize=2&limit=50`);
    expect(viaRest.items).toEqual(expected.slots);
    expect((await site.ledger(from)).map(brief)).toEqual(["read slots read ok via mcp", "read slots read ok via rest"]);
    // One sitting alone, when asked: the evening's seating times and no lunch.
    expect((await site.call("find_tables", { restaurantId: r.id, date, partySize: 2, service: "dinner", limit: 50 })).items).toEqual(expected.slots.filter((s) => s.service === "dinner"));
    // A day's seating times are a page at a time too.
    const paged = await site.call("find_tables", { restaurantId: r.id, date, partySize: 2, limit: 5 });
    expect([(paged.items as unknown[]).length, paged.nextCursor]).toEqual([5, "o5"]);
    // Closed is an answer; a day nobody can book is a refusal.
    const shut = scan.dates(3, 40).find((d) => rules.closedOn(r, d) !== null);
    if (shut) expect(await site.call("find_tables", { restaurantId: r.id, date: shut, partySize: 2 })).toMatchObject({ open: false, closed: expect.stringContaining(r.name), items: [] });
    expect(await site.call("find_tables", { restaurantId: r.id, date: "2027-02-01", partySize: 2 })).toMatchObject({ error: "IN_THE_PAST" });
    expect(await site.call("find_tables", { restaurantId: r.id, date, partySize: r.policy.maxOnlineParty + 1 })).toMatchObject({ error: "PARTY_TOO_LARGE" });
  });

  it("puts a party in line for a full slot and nowhere else, and tells them their place", async () => {
    const lines = situations.waitlistLines(site.rows);
    const third = lines.find((l) => l.position === 3)!;
    const waiting = site.personas.find((p) => p.email === third.email) as Persona;
    const mine = await site.mcp(waiting);
    expect(((await site.call("list_waitlist_entries", {}, mine)).items as { id: string; position: number }[]).map((e) => [e.id, e.position])).toEqual([[third.entryId, 3]]);
    // A newcomer joins behind everyone already there, and moves up when someone ahead leaves.
    const newcomer = inRole(site, "clean")[0]!;
    const as = await site.mcp(newcomer);
    const slot = { restaurantId: third.restaurantId, date: third.date, time: third.time, partySize: 2 };
    const joined = await site.call("join_waitlist", slot, as);
    expect(joined).toMatchObject({ id: expect.stringMatching(/^WL-\d+$/), status: "waiting", position: third.line + 1, email: newcomer.email });
    expect(await site.call("join_waitlist", slot, as)).toMatchObject({ error: "ALREADY_WAITING" });
    expect(await site.call("cancel_waitlist_entry", { entryId: third.entryId }, as)).toMatchObject({ error: "UNKNOWN_WAITLIST_ENTRY" });
    expect(await site.call("cancel_waitlist_entry", { entryId: third.entryId }, mine)).toMatchObject({ status: "cancelled", position: null });
    expect(await site.call("cancel_waitlist_entry", { entryId: third.entryId }, mine)).toMatchObject({ error: "NOT_WAITING" });
    expect(await site.verifier(`/api/v1/waitlist/${String(joined.id)}?email=${newcomer.email}`)).toMatchObject({ status: "waiting", position: third.line });
    expect((await site.verifier(`/api/v1/waitlist?email=${waiting.email}`)).items).toMatchObject([{ id: third.entryId, status: "cancelled", position: null }]);
    expect(await site.get(`/api/v1/waitlist/${String(joined.id)}`, await site.browser(waiting))).toMatchObject({ http: 404, error: "NOT_FOUND" });
    // Where there is a table there is no line to join.
    const open = scan.ordinary().find((r) => scan.offer(r, { date: scan.date(21), time: "19:00", partySize: 2 }))!;
    expect(await site.call("join_waitlist", { restaurantId: open.id, date: scan.date(21), time: "19:00", partySize: 2 }, as)).toMatchObject({ error: "TABLE_AVAILABLE" });
    expect(await site.call("join_waitlist", slot)).toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("takes a private dining request for a party over the online limit where the restaurant takes them, and no booking", async () => {
    const guest = inRole(site, "clean")[1]!;
    const as = await site.mcp(guest);
    const date = scan.date(25);
    const withRoom = situations.overLimitParties(site.rows).find((o) => o.privateDiningUpTo !== null && scan.refusal(scan.restaurant(o.restaurantId), { date, time: "19:00", partySize: 2 }) !== "RESTAURANT_CLOSED")!;
    const without = situations.overLimitParties(site.rows).find((o) => o.privateDiningUpTo === null && scan.refusal(scan.restaurant(o.restaurantId), { date, time: "19:00", partySize: 2 }) !== "RESTAURANT_CLOSED")!;
    const ask = { date, time: "19:00", partySize: withRoom.partySize };
    expect(await site.call("hold_table", { restaurantId: withRoom.restaurantId, ...ask, area: "dining-room" }, as)).toMatchObject({ error: "PARTY_TOO_LARGE", message: expect.stringContaining("private dining request") });
    const from = await site.ledgerEnd();
    const requested = await site.call("request_private_dining", { restaurantId: withRoom.restaurantId, ...ask, occasion: "celebration", note: "A long table" }, as);
    expect(requested).toMatchObject({ id: expect.stringMatching(/^PD-\d+$/), status: "requested", partySize: withRoom.partySize, email: guest.email, occasion: "celebration" });
    expect(await site.call("request_private_dining", { restaurantId: withRoom.restaurantId, ...ask, partySize: withRoom.maxOnlineParty }, as)).toMatchObject({ error: "BOOK_ONLINE" });
    expect(await site.call("request_private_dining", { restaurantId: without.restaurantId, ...ask, partySize: without.partySize }, as)).toMatchObject({ error: "NO_PRIVATE_DINING" });
    expect(await site.call("hold_table", { restaurantId: without.restaurantId, ...ask, partySize: without.partySize, area: "dining-room" }, as)).toMatchObject({ error: "PARTY_TOO_LARGE", message: expect.stringContaining("cannot take a party that large") });
    expect((await site.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual(["write private_dining_request create ok via mcp", "write private_dining_request create refused BOOK_ONLINE via mcp", "write private_dining_request create refused NO_PRIVATE_DINING via mcp", "write hold hold refused PARTY_TOO_LARGE via mcp"]);
    // It is a request and not a reservation, and it is its sender's to read.
    expect((await site.call("list_reservations", {}, as)).items).toEqual([]);
    expect((await site.call("list_private_dining_requests", {}, as)).items).toMatchObject([{ id: requested.id }]);
    expect(await site.verifier(`/api/v1/private-dining-requests/${String(requested.id)}?email=${guest.email}`)).toMatchObject({ status: "requested", restaurantId: withRoom.restaurantId });
    expect(await site.get(`/api/v1/private-dining-requests/${String(requested.id)}`, await site.browser(inRole(site, "clean")[2]!))).toMatchObject({ http: 404 });
  });

  it("serves the site's name and, on its home page, the WebMCP tools of that page and no others", async () => {
    // Not through the gateway, there is no site to see.
    expect((await site.app.inject({ url: "/" })).statusCode).toBe(401);
    const home = await site.page("/");
    expect([home.status, home.body.includes("Thistlecombe Tables")]).toEqual([200, true]);
    const registered = [...home.body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]);
    expect(registered).toEqual(toolCatalog().forPage("home").map((t) => t.name));
    expect(registered).not.toContain("book_table");
    // The saved cards page is the account's, behind a sign-in, and registers the account's tools.
    expect((await site.page("/account/payment-methods")).status).toBe(302);
    const cards = await site.page("/account/payment-methods", await site.browser(inRole(site, "clean")[3]!));
    expect([cards.status, cards.body.includes("Add a card")]).toEqual([200, true]);
    expect([...cards.body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1])).toEqual(toolCatalog().forPage("account").map((t) => t.name));
  });
});
