import { tablesRules, tablesSituations as situations, type Persona } from "@benchme/scenarios";
import { KIT_TOOLS, personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGE_KINDS, toolCatalog } from "./mcp/tools.js";
import { brief, inRole, startSite, type Site } from "./testing.js";

/**
 * The pages as a browser meets them: each registers through WebMCP exactly the tools of its kind and the site-wide
 * ones; each read and write a page makes is the rules' own, recorded with door `page`; a write by nobody is sent to
 * sign in and comes back; and a page that is none of the tools' seven kinds registers only the site-wide tools.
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

const rulesTime = (time: string, by: number): string => tablesRules.clockOf(tablesRules.minutesOf(time) + by);
const registry = toolCatalog();
const names = (kind: string) => registry.forPage(kind).map((t) => t.name);
const SITE_WIDE = registry.list().filter((t) => t.pages?.includes("*")).map((t) => t.name);

describe.skipIf(!process.env.DATABASE_URL)("the pages (real Postgres)", () => {
  it("register exactly the tools of their kind, and the site-wide ones, on every page of the site", async () => {
    const guest = inRole(site, "upcoming-deposit")[0] as Persona;
    const own = site.rows.reservations.find((r) => r.email === guest.email && r.status === "confirmed")!;
    // A restaurant whose table for six asks a deposit: its hold has a payment step.
    const r = scan.ordinary().find((x) => x.policy.deposits.some((d) => d.trigger === "party-size" && d.minParty <= 6) && x.policy.maxOnlineParty >= 6)!;
    const date = scan.dates(20, 40).find((d) => scan.offer(r, { date: d, time: "19:00", partySize: 6 }))!;
    const jar = await site.jar().signIn(guest);
    // The guest's own reservation, moved a little: a table held for a change, shown on a review page.
    const moves = [{ partySize: own.partySize + 1 }, { partySize: own.partySize - 1 }, { time: rulesTime(own.time, 30) }, { time: rulesTime(own.time, -30) }];
    let change = "";
    for (const move of moves) {
      const tried = await jar.post(`/reservations/${own.id}/change/hold`, { date: own.date, time: own.time, partySize: String(own.partySize), children: String(own.children), area: own.area, ...Object.fromEntries(Object.entries(move).map(([k, v]) => [k, String(v)])) });
      if (tried.location?.includes("/change/review?hold=")) {
        change = tried.location;
        break;
      }
    }
    expect(change).toMatch(/\/change\/review\?hold=hold_/);
    const check = async (kind: string, path: string) => {
      const bridge = await jar.bridge(path);
      expect([path, bridge.kind, bridge.tools]).toEqual([path, kind, names(kind)]);
      for (const tool of SITE_WIDE) expect([path, tool, bridge.tools.includes(tool)]).toEqual([path, tool, true]);
    };
    await check("review", change);
    // Then a table held for a booking (an account holds one table at a time, so the change's hold goes).
    const held = String((await jar.post(`/restaurants/${r.id}/hold`, { date, time: "19:00", partySize: "6", children: "0", area: "dining-room" })).location);
    expect(held).toMatch(/^\/hold\/hold_/);
    const pages: [kind: string, path: string][] = [
      ["home", "/"],
      ["results", `/restaurants?city=${r.city}`],
      ["results", `/restaurants?city=${r.city}&date=${date}&time=19:00&partySize=2`],
      ["results", "/collections/tasting-menus"],
      ["restaurant", `/restaurants/${r.id}`],
      ["restaurant", `/restaurants/${r.id}?date=${date}&time=19:00&partySize=2`],
      ["reservation", `/reservations/${own.id}`],
      ["reservation", `/reservations/${own.id}/change`],
      ["reservation", `/reservations/${own.id}/cancel`],
      ["reservation", `/reservations/${own.id}/confirmed`],
      ["review", held],
      ["payment", `${held}/pay`],
      ["account", "/reservations"],
      ["account", "/reservations?show=past"],
      ["account", "/reservations/waitlist"],
      ["account", "/account"],
      ["account", "/account/payment-methods"],
      ["help", "/help"],
      ["help", "/help/deposits"],
      ["help", "/no-such-page"],
      ["auth", "/login"],
    ];
    expect([...new Set(pages.map(([kind]) => kind))].sort()).toEqual([...PAGE_KINDS, "help", "auth"].sort());
    for (const [kind, path] of pages) await check(kind, path);
  });

  it("keep the tools that book, change and undo on the pages that are about them, and off the rest", async () => {
    const own = (kind: string) => names(kind).filter((n) => !SITE_WIDE.includes(n));
    expect(SITE_WIDE).toEqual(["search_restaurants", "list_reservations", ...KIT_TOOLS]);
    expect(names("help")).toEqual(SITE_WIDE);
    expect(names("auth")).toEqual(SITE_WIDE);
    expect(own("home")).toEqual(["find_tables"]);
    expect(own("results")).toEqual(["get_restaurant", "find_tables"]);
    expect(own("review")).toEqual(["get_hold", "book_table", "change_reservation"]);
    expect(own("account")).toEqual(["get_reservation", "list_waitlist_entries", "list_private_dining_requests", "cancel_waitlist_entry"]);
    for (const tool of ["book_table", "cancel_reservation", "change_reservation", "hold_table"]) expect([tool, names("home").includes(tool), names("results").includes(tool), names("help").includes(tool)]).toEqual([tool, false, false, false]);
  });

  it("read and write through the rules, recorded with door page; the rows behind the pages' own views are never recorded", async () => {
    const r = scan.ordinary()[1]!;
    const guest = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[1] as Persona;
    const jar = await site.jar().signIn(guest);
    const from = await site.ledgerEnd();
    // Home, a search and a collection: lists and the rows behind them, nothing recorded.
    for (const path of ["/", `/restaurants?city=${r.city}`, "/collections/groups", "/help/children"]) expect([path, (await jar.get(path)).status]).toEqual([path, 200]);
    expect((await site.ledger(from)).filter((e) => e.kind !== "auth")).toEqual([]);
    // A restaurant's page reads the restaurant and its menu; with a date, its day.
    const date = scan.dates(20, 40).find((d) => scan.offer(r, { date: d, time: "19:00", partySize: 2 }))!;
    await jar.get(`/restaurants/${r.id}`);
    await jar.get(`/restaurants/${r.id}?date=${date}&partySize=2`);
    expect((await site.ledger(from)).map(brief)).toEqual(["read restaurant read ok via page", "read menu read ok via page", "read restaurant read ok via page", "read slots read ok via page", "read menu read ok via page"]);
    // A hold through the page is the rules' hold, and so is a refusal of one.
    const end = await site.ledgerEnd();
    expect((await jar.post(`/restaurants/${r.id}/hold`, { date, time: "19:00", partySize: "2", children: "0", area: "dining-room" })).location).toMatch(/^\/hold\/hold_/);
    expect((await jar.post(`/restaurants/${r.id}/hold`, { date: "2027-02-01", time: "19:00", partySize: "2", children: "0", area: "dining-room" })).status).toBe(422);
    const entries = await site.ledger(end);
    expect(entries.filter((e) => e.kind === "write").map(brief)).toEqual(["write hold hold ok via page", "write hold hold refused IN_THE_PAST via page"]);
    expect(entries.every((e) => e.door === "page" && e.actor === guest.email)).toBe(true);
  });

  it("send a visitor who is not signed in to sign in, and back to where they were; nothing is written by nobody", async () => {
    const r = scan.ordinary()[2]!;
    const date = scan.dates(20, 40).find((d) => scan.offer(r, { date: d, time: "19:00", partySize: 2 }))!;
    const jar = site.jar();
    const from = await site.ledgerEnd();
    const held = await jar.post(`/restaurants/${r.id}/hold`, { date, time: "19:00", partySize: "2", children: "0", area: "dining-room" });
    expect([held.status, held.location]).toEqual([303, `/login?next=${encodeURIComponent(`/restaurants/${r.id}?date=${date}&time=19%3A00&partySize=2&area=dining-room#book`)}`]);
    for (const path of ["/reservations", "/reservations/TC-700001", "/account", "/hold/hold_0000"]) expect([path, (await jar.get(path)).status, (await jar.get(path)).location?.startsWith("/login?next=")]).toEqual([path, 302, true]);
    expect((await site.ledger(from)).filter((e) => e.kind === "write")).toEqual([]);
    // Signed in on the page it was sent to, the visitor comes back to the restaurant's box as they left it.
    const guest = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[2] as Persona;
    const signed = await jar.post("/login", { email: guest.email, password: guest.password, next: decodeURIComponent(String(held.location).split("next=")[1]) });
    expect([signed.status, signed.location]).toEqual([303, `/restaurants/${r.id}?date=${date}&time=19%3A00&partySize=2&area=dining-room#book`]);
  });

  it("are another account's to nobody: a reservation, a hold or a place in line of someone else's is not there", async () => {
    const owner = inRole(site, "upcoming-deposit")[1] as Persona;
    const theirs = site.rows.reservations.find((r) => r.email === owner.email && r.status === "confirmed")!;
    const stranger = await site.jar().signIn(inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[3] as Persona);
    for (const path of [`/reservations/${theirs.id}`, `/reservations/${theirs.id}/change`, `/reservations/${theirs.id}/cancel`, `/reservations/${theirs.id}/confirmed`]) expect([path, (await stranger.get(path)).status]).toEqual([path, 404]);
    const cancelled = await stranger.post(`/reservations/${theirs.id}/cancel`);
    expect(cancelled.status).toBe(404);
    expect(await site.verifier(`/api/v1/reservations/${theirs.id}?email=${owner.email}`)).toMatchObject({ status: "confirmed" });
    // The card a page offers is the account's own.
    const payment = await stranger.get("/account/payment-methods");
    expect(payment.body).not.toContain(personaMethodId(owner.id, "card-1"));
  });
});
