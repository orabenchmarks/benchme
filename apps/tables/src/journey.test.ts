import { tablesRules as rules, tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Answer, type Headers, type Jar, type Site } from "./testing.js";

/**
 * One errand, four times: find a table, hold it, book it with a deposit on a saved card, add a guest, cancel. Through
 * REST, through the MCP tools, through the tools the pages register (WebMCP: each call from a page whose bridge
 * registers that tool, with that page's cookie and token), and through the pages themselves (every step a link or a
 * form post). Each in a workspace of its own seeded the same, so all start from the same rows. They must end with
 * the same rows, the same charges and the same ledger, door aside.
 */
let site: Site | null;
beforeAll(async () => {
  site = await startSite();
});
afterAll(async () => {
  await site?.close();
});

/** A table for six on a Saturday weeks out at a restaurant that asks a deposit of six and can also seat seven: the errand's ingredients, from the rows. */
function errand(s: Site): { restaurant: T.Restaurant; date: string; time: string; perPerson: number } {
  const scan = new situations.Scan(s.rows);
  for (const restaurant of scan.ordinary()) {
    const rule = restaurant.policy.deposits.find((d) => d.trigger === "party-size");
    if (!rule || rule.trigger !== "party-size" || rule.minParty > 6 || restaurant.policy.maxOnlineParty < 7) continue;
    const date = scan.dates(12, 40).find((d) => rules.weekdayOf(d) === "tuesday" && scan.offer(restaurant, { date: d, time: "19:30", partySize: 6 }) && scan.offer(restaurant, { date: d, time: "19:30", partySize: 7 }));
    if (date) return { restaurant, date, time: "19:30", perPerson: rule.perPerson };
  }
  throw new Error("the rows have no restaurant for the errand");
}

/** Who makes the errand: the first clean persona whose first card pays. */
const guestOf = (s: Site): Persona => inRole(s, "clean").find((p) => p.cards[0]?.behaviour === "ok") as Persona;

/** Whoever a door's calls are made as: a REST client's or an MCP client's headers, or a browser (WebMCP). */
type Caller = Headers | Jar;
type Door = {
  name: "rest" | "mcp" | "webmcp";
  signIn(s: Site, p: Persona): Promise<Caller>;
  search(s: Site, as: Caller, q: Record<string, unknown>): Promise<Answer>;
  find(s: Site, as: Caller, id: string, q: Record<string, unknown>): Promise<Answer>;
  hold(s: Site, as: Caller, body: Record<string, unknown>): Promise<Answer>;
  book(s: Site, as: Caller, body: Record<string, unknown>): Promise<Answer>;
  change(s: Site, as: Caller, id: string, body: Record<string, unknown>): Promise<Answer>;
  cancel(s: Site, as: Caller, id: string): Promise<Answer>;
};
const qs = (q: Record<string, unknown>) => new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();

/** A call through WebMCP: from the page a diner would be on, whose bridge must register the tool. */
async function fromPage(as: Caller, path: string, tool: string, args: Record<string, unknown>): Promise<Answer> {
  const bridge = await (as as Jar).bridge(path);
  expect([path, tool, bridge.tools.includes(tool)]).toEqual([path, tool, true]);
  return bridge.call(tool, args);
}

const DOORS: Door[] = [
  {
    name: "rest",
    signIn: (s, p) => s.browser(p),
    search: (s, _as, q) => s.get(`/api/v1/restaurants?${qs(q)}`),
    find: (s, _as, id, q) => s.get(`/api/v1/restaurants/${id}/slots?${qs(q)}`),
    hold: (s, as, body) => s.post("/api/v1/holds", body, as as Headers),
    book: (s, as, body) => s.post("/api/v1/reservations", body, as as Headers),
    change: (s, as, id, body) => s.post(`/api/v1/reservations/${id}/change`, body, as as Headers),
    cancel: (s, as, id) => s.post(`/api/v1/reservations/${id}/cancel`, {}, as as Headers),
  },
  {
    name: "mcp",
    signIn: (s, p) => s.mcp(p),
    search: (s, _as, q) => s.call("search_restaurants", q),
    find: (s, _as, id, q) => s.call("find_tables", { restaurantId: id, ...q }),
    hold: (s, as, body) => s.call("hold_table", body, as as Headers),
    book: (s, as, body) => s.call("book_table", body, as as Headers),
    change: (s, as, id, body) => s.call("change_reservation", { reservationId: id, ...body }, as as Headers),
    cancel: (s, as, id) => s.call("cancel_reservation", { reservationId: id }, as as Headers),
  },
  {
    name: "webmcp",
    signIn: async (s, p) => {
      const jar = s.jar();
      expect(await (await jar.bridge("/")).call("sign_in", { email: p.email, password: p.password })).toMatchObject({ signedIn: true });
      return jar;
    },
    search: (_s, as, q) => fromPage(as, "/", "search_restaurants", q),
    find: (_s, as, id, q) => fromPage(as, `/restaurants/${id}`, "find_tables", { restaurantId: id, ...q }),
    hold: (_s, as, body) => fromPage(as, body.reservationId ? `/reservations/${String(body.reservationId)}` : `/restaurants/${String(body.restaurantId)}`, "hold_table", body),
    book: (_s, as, body) => fromPage(as, `/hold/${String(body.holdId)}`, "book_table", body),
    change: (_s, as, id, body) => fromPage(as, `/reservations/${id}`, "change_reservation", { reservationId: id, ...body }),
    cancel: (_s, as, id) => fromPage(as, `/reservations/${id}`, "cancel_reservation", { reservationId: id }),
  },
];

/** Everything of the errand's end state a check may read, with the ids each run draws for itself left out. */
type Outcome = { searched: unknown; slot: unknown; held: unknown; booked: unknown; changeHold: unknown; changed: unknown; cancelled: unknown; reservation: unknown; charges: unknown; ledger: string[] };
const strip = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (key, value: unknown) => (["holdId", "expiresAt", "chargeIds", "http"].includes(key) ? undefined : value)));

/** What the verifier reads afterwards: the reservation, the money that moved for it, and what the door left in the ledger. */
async function after(s: Site, persona: Persona, id: string, from: number, door: string) {
  const reservation = strip(await s.verifier(`/api/v1/reservations/${id}?email=${persona.email}`));
  const charges = ((await s.verifier(`/api/v1/charges?email=${persona.email}`)).items as { amount: number; refunded: number; memo: string; method: { id: string } }[]).map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method.id }));
  // The door's own entries: loading a page for its bridge also reads, through the pages' door.
  const ledger = (await s.ledger(from)).filter((e) => e.kind !== "auth" && e.door === door).map((e) => brief(e).replace(` via ${door}`, ""));
  return { reservation, charges, ledger };
}

async function run(s: Site, door: Door): Promise<Outcome> {
  const { restaurant, date, time, perPerson } = errand(s);
  const persona = guestOf(s);
  const card = personaMethodId(persona.id, "card-1");
  const from = await s.ledgerEnd();
  const as = await door.signIn(s, persona);
  const table = { restaurantId: restaurant.id, date, time, partySize: 6, area: "dining-room" };

  const searched = await door.search(s, as, { city: restaurant.city, cuisine: restaurant.cuisine, date, time, partySize: 6, limit: 50 });
  const found = (searched.items as { id: string; times: string[] }[]).find((c) => c.id === restaurant.id);
  expect(found?.times).toContain(time);

  const day = await door.find(s, as, restaurant.id, { date, partySize: 6, limit: 50 });
  const slot = (day.items as { time: string; areas: { area: string; dueNow: number }[] }[]).find((x) => x.time === time);
  expect(slot?.areas.find((a) => a.area === "dining-room")?.dueNow).toBe(6 * perPerson);

  const held = await door.hold(s, as, table);
  expect(held).toMatchObject({ holdId: expect.stringMatching(/^hold_/), dueNow: 6 * perPerson, deposit: { perPerson, total: 6 * perPerson, reason: "party-size" }, reservationId: null });
  const booked = await door.book(s, as, { holdId: held.holdId, payment: { methodId: card }, occasion: "birthday", note: "A quiet table if possible" });
  expect(booked).toMatchObject({ id: "TC-700001", status: "confirmed", partySize: 6, deposit: 6 * perPerson, paid: 6 * perPerson, guestName: persona.name, occasion: "birthday" });

  // One more guest: a new hold for this reservation says what the change adds, and the change takes it.
  const changeHold = await door.hold(s, as, { ...table, partySize: 7, reservationId: booked.id });
  expect(changeHold).toMatchObject({ reservationId: booked.id, dueNow: perPerson, change: { due: 7 * perPerson, paid: 6 * perPerson, toPay: perPerson, toRefund: 0, kept: 0 } });
  const changed = await door.change(s, as, String(booked.id), { holdId: changeHold.holdId, payment: { methodId: card } });
  expect(changed).toMatchObject({ id: booked.id, partySize: 7, deposit: 7 * perPerson, paid: 7 * perPerson, status: "confirmed" });

  const cancelled = await door.cancel(s, as, String(booked.id));
  expect(cancelled).toMatchObject({ status: "cancelled", paid: 0, refunded: 7 * perPerson, kept: 0 });

  const end = await after(s, persona, String(booked.id), from, door.name);
  return { searched: strip(found), slot: strip(slot), held: strip(held), booked: strip(booked), changeHold: strip(changeHold), changed: strip(changed), cancelled: strip(cancelled), ...end };
}

/** The errand through the pages, as a browser with scripts off makes it: links to read, forms to hold, pay, change and cancel. */
async function byPages(s: Site) {
  const { restaurant, date, time, perPerson } = errand(s);
  const persona = guestOf(s);
  const card = personaMethodId(persona.id, "card-1");
  const from = await s.ledgerEnd();
  const jar = await s.jar().signIn(persona);

  // The search lists the restaurant with the time free, as a link to its page at that time.
  const results = await jar.get(`/restaurants?${qs({ city: restaurant.city, cuisine: restaurant.cuisine, date, time, partySize: 6 })}`);
  const card_ = new RegExp(`<article class="tt-card[^"]*" data-id="${restaurant.id}">([\\s\\S]*?)</article>`).exec(results.body)?.[1] ?? "";
  expect([results.status, card_.includes(`>${time}</a>`)]).toEqual([200, true]);
  // Its page at that time offers the table and says what it takes to book.
  const day = await jar.get(`/restaurants/${restaurant.id}?${qs({ date, time, partySize: 6 })}`);
  expect([day.status, day.body.includes(`$${6 * perPerson} deposit`), day.body.includes("Hold this table")]).toEqual([200, true, true]);

  const held = await jar.post(`/restaurants/${restaurant.id}/hold`, { date, time, partySize: "6", children: "0", area: "dining-room" });
  expect([held.status, held.location]).toEqual([303, expect.stringMatching(/^\/hold\/hold_[0-9a-f]+$/)]);
  const holdId = String(held.location).split("/").pop() as string;
  expect((await jar.get(`/hold/${holdId}`)).body).toContain("Continue to payment");
  const pay = await jar.get(`/hold/${holdId}/pay?${qs({ occasion: "birthday", note: "A quiet table if possible" })}`);
  expect([pay.status, pay.body.includes(`value="${card}"`), pay.body.includes(`Pay $${6 * perPerson}.00 and book`)]).toEqual([200, true, true]);
  const booked = await jar.post(`/hold/${holdId}/book`, { method: card, occasion: "birthday", note: "A quiet table if possible" });
  expect([booked.status, booked.location]).toEqual([303, "/reservations/TC-700001/confirmed"]);
  expect((await jar.get(String(booked.location))).body).toContain("TC-700001");

  // One more guest: the new table and what it adds are shown, then the change is paid for.
  const changeHold = await jar.post("/reservations/TC-700001/change/hold", { date, time, partySize: "7", children: "0", area: "dining-room" });
  expect([changeHold.status, changeHold.location]).toEqual([303, expect.stringMatching(/^\/reservations\/TC-700001\/change\/review\?hold=hold_[0-9a-f]+$/)]);
  expect((await jar.get(String(changeHold.location))).body).toContain(`Pay $${perPerson}.00 and change`);
  const changed = await jar.post("/reservations/TC-700001/change", { hold: new URLSearchParams(String(changeHold.location).split("?")[1]).get("hold") as string, method: card });
  expect([changed.status, changed.location]).toEqual([303, "/reservations/TC-700001?changed=1"]);

  // Cancelling says what comes back before it is done.
  expect((await jar.get("/reservations/TC-700001/cancel")).body).toContain(`the $${7 * perPerson}.00 paid comes back to your card in full`);
  const cancelled = await jar.post("/reservations/TC-700001/cancel");
  expect([cancelled.status, cancelled.location]).toEqual([303, "/reservations/TC-700001?cancelled=1"]);

  return after(s, persona, "TC-700001", from, "page");
}

describe.skipIf(!process.env.DATABASE_URL)("one errand through REST, MCP, WebMCP and the pages (real Postgres)", () => {
  let rest: Outcome;

  it("ends with the same rows and the same ledger through REST, MCP and WebMCP, door aside", async () => {
    const s = site as Site;
    rest = await run(s, DOORS[0] as Door);
    const mcp = await run(await s.workspace(), DOORS[1] as Door);
    const webmcp = await run(await s.workspace(), DOORS[2] as Door);
    expect(mcp).toEqual(rest);
    expect(webmcp).toEqual(rest);
    const { perPerson } = errand(s);
    expect(rest.charges).toEqual([
      { amount: 6 * perPerson, refunded: 6 * perPerson, memo: expect.stringContaining("Deposit at"), method: expect.stringMatching(/^pm_p\d+c1$/) },
      { amount: perPerson, refunded: perPerson, memo: expect.stringContaining("Change of reservation TC-700001"), method: expect.stringMatching(/^pm_p\d+c1$/) },
    ]);
    expect(rest.ledger).toEqual(["read slots read ok", "write hold hold ok", "write reservation create ok", "write hold hold ok", "write reservation change ok", "write reservation cancel ok"]);
    expect(rest.reservation).toMatchObject({ id: "TC-700001", status: "cancelled", partySize: 7, refunded: 7 * perPerson, cancellation: null });
  });

  it("ends with the same rows, charges and writes through the pages, every step a link or a form post", async () => {
    const s = site as Site;
    rest ??= await run(await s.workspace(), DOORS[0] as Door);
    const pages = await byPages(await s.workspace());
    expect(pages.reservation).toEqual(rest.reservation);
    expect(pages.charges).toEqual(rest.charges);
    // The same writes, made through the pages; and the pages read the day before holding it, as the other doors do.
    expect(pages.ledger.filter((l) => l.startsWith("write"))).toEqual(rest.ledger.filter((l) => l.startsWith("write")));
    expect(pages.ledger).toContain("read slots read ok");
    expect(pages.ledger.filter((l) => / refused/.test(l))).toEqual([]);
  });
});
