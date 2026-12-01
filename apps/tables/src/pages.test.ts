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
    expect(own("home")).toEqual([]);
    expect(own("results")).toEqual([]);
    expect(own("restaurant")).toEqual(["get_restaurant", "list_menu", "find_tables", "hold_table", "join_waitlist", "request_private_dining"]);
    expect(own("review")).toEqual(["get_reservation", "hold_table", "get_hold", "book_table", "change_reservation"]);
    expect(own("payment")).toEqual(["get_hold", "book_table"]);
    expect(own("reservation")).toEqual(["get_reservation", "hold_table", "change_reservation", "cancel_reservation"]);
    expect(own("account")).toEqual(["list_waitlist_entries", "list_private_dining_requests", "cancel_waitlist_entry"]);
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

  it("book a table that takes nothing straight from the hold, and keep the hold good through a declined card", async () => {
    // A table for two with nothing due: the hold's own page confirms it, with no payment step.
    const r = scan.ordinary()[3]!;
    const date = scan.dates(20, 40).find((d) => scan.offer(r, { date: d, time: "19:00", partySize: 2 })?.dueNow === 0)!;
    const guest = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[4] as Persona;
    const jar = await site.jar().signIn(guest);
    const free = String((await jar.post(`/restaurants/${r.id}/hold`, { date, time: "19:00", partySize: "2", children: "0", area: "dining-room" })).location);
    const review = await jar.get(free);
    expect([review.body.includes("Confirm the reservation"), review.body.includes("Nothing now")]).toEqual([true, true]);
    expect((await jar.get(`${free}/pay`)).location).toBe(free);
    const booked = await jar.post(`${free}/book`, { occasion: "anniversary", note: "By the window" });
    expect([booked.status, booked.location]).toEqual([303, expect.stringMatching(/^\/reservations\/TC-\d+\/confirmed$/)]);
    const id = /TC-\d+/.exec(String(booked.location))?.[0] as string;
    expect(await site.verifier(`/api/v1/reservations/${id}?email=${guest.email}`)).toMatchObject({ status: "confirmed", paid: 0, chargeIds: [], occasion: "anniversary", note: "By the window" });

    // A first card that declines: the page says so, nothing is booked or charged, and the same hold books on the next card.
    const declined = situations.declinedCardPersonas(site.rows, site.personas)[0]!;
    const payer = site.personas.find((p) => p.id === declined.personaId) as Persona;
    const deposit = scan.ordinary().find((x) => x.policy.deposits.some((d) => d.trigger === "party-size" && d.minParty <= 6) && x.policy.maxOnlineParty >= 6 && x.id !== r.id)!;
    const when = scan.dates(20, 40).find((d) => scan.offer(deposit, { date: d, time: "19:00", partySize: 6 }))!;
    const card = await site.jar().signIn(payer);
    const held = String((await card.post(`/restaurants/${deposit.id}/hold`, { date: when, time: "19:00", partySize: "6", children: "0", area: "dining-room" })).location);
    const refused = await card.post(`${held}/book`, { method: personaMethodId(payer.id, declined.failing.cardId) });
    expect([refused.status >= 400, refused.body.includes("The payment did not go through"), refused.body.includes("Your table is still held")]).toEqual([true, true, true]);
    expect((await site.verifier(`/api/v1/charges?email=${payer.email}`)).items).toEqual([]);
    const paid = await card.post(`${held}/book`, { method: personaMethodId(payer.id, declined.good) });
    expect([paid.status, paid.location]).toEqual([303, expect.stringMatching(/^\/reservations\/TC-\d+\/confirmed$/)]);
    // A new card with nothing typed is held back by the site, which says what is missing.
    const again = String((await card.post(`/restaurants/${deposit.id}/hold`, { date: when, time: "19:30", partySize: "6", children: "0", area: "dining-room" })).location);
    if (again.startsWith("/hold/")) expect((await card.post(`${again}/book`, { method: "new" })).body).toContain("Check the card details");
  });

  it("put a diner in line for a full time, take them out again, and send a private dining request, each a form post", async () => {
    const evening = situations.fullEvenings(site.rows)[0]!;
    const guest = inRole(site, "past")[2] as Persona;
    const jar = await site.jar().signIn(guest);
    const time = evening.times[0] as string;
    const page = await jar.get(`/restaurants/${evening.restaurantId}?date=${evening.date}&time=${time}&partySize=2`);
    expect([page.body.includes(`No table for 2 at ${time}`), page.body.includes("Join the waitlist")]).toEqual([true, true]);
    const joined = await jar.post(`/restaurants/${evening.restaurantId}/waitlist`, { date: evening.date, time, partySize: "2", children: "0" });
    expect([joined.status, joined.location]).toEqual([303, expect.stringMatching(/^\/reservations\/waitlist\?joined=WL-\d+$/)]);
    const entry = String(joined.location).split("joined=")[1] as string;
    const line = await jar.get(String(joined.location));
    expect([line.body.includes("You are on the waitlist"), line.body.includes(entry)]).toEqual([true, true]);
    expect((await jar.post(`/waitlist/${entry}/leave`)).location).toBe(`/reservations/waitlist?left=${entry}`);
    expect(await site.verifier(`/api/v1/waitlist/${entry}?email=${guest.email}`)).toMatchObject({ status: "cancelled", position: null });

    const over = situations.overLimitParties(site.rows).find((o) => o.privateDiningUpTo !== null)!;
    const house = scan.restaurant(over.restaurantId);
    const date = scan.dates(20, 40).find((d) => !tablesRules.closedOn(house, d))!;
    const seat = tablesRules.seatingsOn(house, date).at(-1)!.time;
    const box = await jar.get(`/restaurants/${over.restaurantId}?date=${date}&partySize=${over.partySize}`);
    expect(box.body).toContain(`Private dining for ${over.partySize}`);
    const sent = await jar.post(`/restaurants/${over.restaurantId}/private-dining`, { date, time: seat, partySize: String(over.partySize), occasion: "celebration", note: "A long table" });
    expect([sent.status, sent.location]).toEqual([303, expect.stringMatching(/^\/reservations\/waitlist\?requested=PD-\d+#requests$/)]);
    const request = /PD-\d+/.exec(String(sent.location))?.[0] as string;
    expect(await site.verifier(`/api/v1/private-dining-requests/${request}?email=${guest.email}`)).toMatchObject({ status: "requested", partySize: over.partySize, occasion: "celebration", note: "A long table" });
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
