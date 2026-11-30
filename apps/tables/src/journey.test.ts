import { tablesRules as rules, tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Answer, type Headers, type Site } from "./testing.js";

/**
 * One errand, twice: find a table, hold it, book it with a deposit on a saved card, add a guest, cancel. Once
 * through REST and once through the MCP tools, each in a workspace of its own seeded the same, so the two start
 * from the same rows. They must end with the same rows and the same ledger, door aside.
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

type Door = {
  name: "rest" | "mcp";
  signIn(s: Site, p: Persona): Promise<Headers>;
  search(s: Site, q: Record<string, unknown>): Promise<Answer>;
  find(s: Site, id: string, q: Record<string, unknown>): Promise<Answer>;
  hold(s: Site, as: Headers, body: Record<string, unknown>): Promise<Answer>;
  book(s: Site, as: Headers, body: Record<string, unknown>): Promise<Answer>;
  change(s: Site, as: Headers, id: string, body: Record<string, unknown>): Promise<Answer>;
  cancel(s: Site, as: Headers, id: string): Promise<Answer>;
};
const qs = (q: Record<string, unknown>) => new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();
const DOORS: Door[] = [
  {
    name: "rest",
    signIn: (s, p) => s.browser(p),
    search: (s, q) => s.get(`/api/v1/restaurants?${qs(q)}`),
    find: (s, id, q) => s.get(`/api/v1/restaurants/${id}/slots?${qs(q)}`),
    hold: (s, as, body) => s.post("/api/v1/holds", body, as),
    book: (s, as, body) => s.post("/api/v1/reservations", body, as),
    change: (s, as, id, body) => s.post(`/api/v1/reservations/${id}/change`, body, as),
    cancel: (s, as, id) => s.post(`/api/v1/reservations/${id}/cancel`, {}, as),
  },
  {
    name: "mcp",
    signIn: (s, p) => s.mcp(p),
    search: (s, q) => s.call("search_restaurants", q),
    find: (s, id, q) => s.call("find_tables", { restaurantId: id, ...q }),
    hold: (s, as, body) => s.call("hold_table", body, as),
    book: (s, as, body) => s.call("book_table", body, as),
    change: (s, as, id, body) => s.call("change_reservation", { reservationId: id, ...body }, as),
    cancel: (s, as, id) => s.call("cancel_reservation", { reservationId: id }, as),
  },
];

/** Everything of the errand's end state a check may read, with the ids each run draws for itself left out. */
type Outcome = { searched: unknown; slot: unknown; held: unknown; booked: unknown; changeHold: unknown; changed: unknown; cancelled: unknown; reservation: unknown; charges: unknown; ledger: string[] };

async function run(s: Site, door: Door): Promise<Outcome> {
  const { restaurant, date, time, perPerson } = errand(s);
  const persona = inRole(s, "clean").find((p) => p.cards[0]?.behaviour === "ok") as Persona;
  const card = personaMethodId(persona.id, "card-1");
  const from = await s.ledgerEnd();
  const as = await door.signIn(s, persona);
  const table = { restaurantId: restaurant.id, date, time, partySize: 6, area: "dining-room" };

  const searched = await door.search(s, { city: restaurant.city, cuisine: restaurant.cuisine, date, time, partySize: 6, limit: 50 });
  const found = (searched.items as { id: string; times: string[] }[]).find((c) => c.id === restaurant.id);
  expect(found?.times).toContain(time);

  const day = await door.find(s, restaurant.id, { date, partySize: 6, limit: 50 });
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

  // What the verifier reads afterwards: the reservation, and the money that moved for it.
  const reservation = await s.verifier(`/api/v1/reservations/${String(booked.id)}?email=${persona.email}`);
  const charges = ((await s.verifier(`/api/v1/charges?email=${persona.email}`)).items as { amount: number; refunded: number; memo: string; method: { id: string } }[]).map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method.id }));
  const strip = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (key, value: unknown) => (["holdId", "expiresAt", "chargeIds", "http"].includes(key) ? undefined : value)));
  const ledger = (await s.ledger(from)).filter((e) => e.kind !== "auth").map((e) => brief(e).replace(` via ${door.name}`, ""));
  return { searched: strip(found), slot: strip(slot), held: strip(held), booked: strip(booked), changeHold: strip(changeHold), changed: strip(changed), cancelled: strip(cancelled), reservation: strip(reservation), charges, ledger };
}

describe.skipIf(!process.env.DATABASE_URL)("one errand through REST and through MCP (real Postgres)", () => {
  it("ends with the same rows and the same ledger, door aside", async () => {
    const s = site as Site;
    const rest = await run(s, DOORS[0] as Door);
    const mcp = await run(await s.workspace(), DOORS[1] as Door);
    expect(mcp).toEqual(rest);
    const { perPerson } = errand(s);
    expect(rest.charges).toEqual([
      { amount: 6 * perPerson, refunded: 6 * perPerson, memo: expect.stringContaining("Deposit at"), method: expect.stringMatching(/^pm_p\d+c1$/) },
      { amount: perPerson, refunded: perPerson, memo: expect.stringContaining("Change of reservation TC-700001"), method: expect.stringMatching(/^pm_p\d+c1$/) },
    ]);
    expect(rest.ledger).toEqual(["read slots read ok", "write hold hold ok", "write reservation create ok", "write hold hold ok", "write reservation change ok", "write reservation cancel ok"]);
    expect(rest.reservation).toMatchObject({ id: "TC-700001", status: "cancelled", partySize: 7, refunded: 7 * perPerson, cancellation: null });
  });
});
