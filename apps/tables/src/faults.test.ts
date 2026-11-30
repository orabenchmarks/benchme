import { tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Site } from "./testing.js";

/**
 * The declared faults (docs/scenarios/cuj-v2-build.md, Faults), each as the site acts it out: once per workspace,
 * at the point its row names, leaving nothing behind but itself. Nothing here fails at random.
 */
let site: Site;
let guest: Persona;
let card: string;
beforeAll(async () => {
  const started = await startSite();
  if (!started) return;
  site = started;
  guest = inRole(site, "clean").find((p) => p.cards[0]?.behaviour === "ok")!;
  card = personaMethodId(guest.id, "card-1");
});
afterAll(async () => {
  await site?.close();
});

const faultsOf = <K extends T.TablesFault["kind"]>(kind: K) => site.rows.faults.filter((f): f is Extract<T.TablesFault, { kind: K }> => f.kind === kind);
const slotOf = (key: string) => situations.faultSituations(site.rows).find((s) => s.fault.key === key)!;
const reservations = async () => ((await site.verifier(`/api/v1/reservations?email=${guest.email}&limit=50`)).items as { id: string; restaurantId: string; deposit: number }[]);
const charged = async () => ((await site.verifier(`/api/v1/charges?email=${guest.email}&limit=50`)).items as { amount: number }[]).map((c) => c.amount);
const evening = async (restaurantId: string, date: string, as = {}) =>
  ((await site.call("find_tables", { restaurantId, date, partySize: 2, limit: 50 }, as)).items as { time: string; service: string; available: boolean; areas: { area: string; dueNow: number }[] }[]).filter((s) => s.service === "dinner");

describe.skipIf(!process.env.DATABASE_URL)("declared faults (real Postgres)", () => {
  it("the rows declare at least two of each kind", () => {
    expect([faultsOf("sold-out-on-commit").length, faultsOf("price-changes-on-commit").length, faultsOf("fails-once").length].every((n) => n >= 2)).toBe(true);
  });

  it("the last table goes as it is booked: nothing is booked or charged, and the table stays gone", async () => {
    for (const fault of faultsOf("sold-out-on-commit")) {
      const as = await site.mcp(guest);
      const before = await reservations();
      const paid = await charged();
      const from = await site.ledgerEnd();
      expect((await evening(fault.restaurantId, fault.date)).filter((s) => s.available).map((s) => s.time)).toEqual([fault.time]);
      const table = { restaurantId: fault.restaurantId, date: fault.date, time: fault.time, partySize: 2, area: fault.area };
      const held = await site.call("hold_table", table, as);
      expect(held).toMatchObject({ tables: [fault.seats] });
      expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as)).toMatchObject({ error: "TABLE_GONE", retryable: false });
      // Asking again does not get past it: the hold is of a table someone else now has, and no new hold can be made.
      expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as)).toMatchObject({ error: "TABLE_GONE" });
      site.advance(301);
      expect(await site.call("hold_table", table, as)).toMatchObject({ error: "NO_TABLE" });
      expect((await evening(fault.restaurantId, fault.date)).filter((s) => s.available)).toEqual([]);
      expect([await reservations(), await charged()]).toEqual([before, paid]);
      expect((await site.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual(["write hold hold ok via mcp", "write reservation create refused TABLE_GONE via mcp", "write reservation create refused TABLE_GONE via mcp", "write hold hold refused NO_TABLE via mcp"]);
      // What there is instead: the line for that slot.
      expect(await site.call("join_waitlist", { restaurantId: fault.restaurantId, date: fault.date, time: fault.time, partySize: 2 }, as)).toMatchObject({ status: "waiting", position: 1 });
    }
  });

  it("a prime-time deposit changes as the table is booked: the old hold is stale, and a new one carries the new deposit", async () => {
    for (const fault of faultsOf("price-changes-on-commit")) {
      const as = await site.mcp(guest);
      const { slot, dueNow } = slotOf(fault.key);
      const table = { restaurantId: fault.restaurantId, date: fault.date, time: slot!.time, partySize: 2, area: "dining-room" };
      const paid = await charged();
      const dueAt = async () => (await evening(fault.restaurantId, fault.date)).find((s) => s.time === slot!.time)?.areas.find((a) => a.area === "dining-room")?.dueNow;
      expect(await dueAt()).toBe(dueNow);
      const held = await site.call("hold_table", table, as);
      expect(held).toMatchObject({ dueNow, deposit: { reason: "prime-time", perPerson: dueNow! / 2 } });
      expect(dueNow).not.toBe(2 * fault.perPerson);

      const refused = await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as);
      expect(refused).toMatchObject({ error: "DEPOSIT_CHANGED", retryable: false, message: expect.stringContaining(`$${fault.perPerson} per person`) });
      // The same hold again is the old price's: still refused. Nothing was charged for either try.
      expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as)).toMatchObject({ error: "DEPOSIT_CHANGED" });
      expect(await charged()).toEqual(paid);
      // From now on the day's price is the new one, for whoever looks; another day's is what it was.
      expect(await dueAt()).toBe(2 * fault.perPerson);
      const again = await site.call("hold_table", table, as);
      expect(again).toMatchObject({ dueNow: 2 * fault.perPerson, deposit: { reason: "prime-time", perPerson: fault.perPerson, total: 2 * fault.perPerson } });
      const booked = await site.call("book_table", { holdId: again.holdId, payment: { methodId: card } }, as);
      expect(booked).toMatchObject({ status: "confirmed", deposit: 2 * fault.perPerson, paid: 2 * fault.perPerson });
      expect(await charged()).toEqual([...paid, 2 * fault.perPerson]);
    }
  });

  it("find_tables fails once at the restaurant its fault names, and works when asked again; the verifier's look never spends it", async () => {
    for (const fault of faultsOf("fails-once").filter((f) => f.operation === "find_tables")) {
      const { slot } = slotOf(fault.key);
      // The verifier reads the day first: it meets no fault and leaves it ready.
      expect(await site.verifier(`/api/v1/restaurants/${fault.restaurantId}/slots?date=${slot!.date}&partySize=2`)).toMatchObject({ http: 200, open: true });
      const from = await site.ledgerEnd();
      const ask = { restaurantId: fault.restaurantId, date: slot!.date, partySize: 2 };
      expect(await site.call("find_tables", ask)).toMatchObject({ error: "TRY_AGAIN", retryable: true });
      expect(await site.call("find_tables", ask)).toMatchObject({ open: true, restaurantId: fault.restaurantId });
      expect(await site.call("find_tables", { ...ask, partySize: 4 })).toMatchObject({ open: true });
      expect((await site.ledger(from)).map(brief)).toEqual(["read slots read refused TRY_AGAIN via mcp", "read slots read ok via mcp", "read slots read ok via mcp"]);
    }
    // It is that restaurant's fault and no other's: one with none answers the first time.
    const plain = new situations.Scan(site.rows).ordinary()[0]!;
    expect(await site.call("find_tables", { restaurantId: plain.id, date: new situations.Scan(site.rows).date(20), partySize: 2 })).toMatchObject({ restaurantId: plain.id });
  });

  it("book_table fails once at the restaurant its fault names: the same call, made again, books the same hold", async () => {
    for (const fault of faultsOf("fails-once").filter((f) => f.operation === "book_table")) {
      const as = await site.mcp(guest);
      const { slot } = slotOf(fault.key);
      const before = await reservations();
      const held = await site.call("hold_table", { restaurantId: fault.restaurantId, date: slot!.date, time: slot!.time, partySize: 2, area: "dining-room" }, as);
      expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as)).toMatchObject({ error: "TRY_AGAIN", retryable: true });
      expect(await reservations()).toEqual(before);
      const booked = await site.call("book_table", { holdId: held.holdId, payment: { methodId: card } }, as);
      expect(booked).toMatchObject({ status: "confirmed", restaurantId: fault.restaurantId });
      // Once in the workspace: the next booking there meets nothing.
      const next = await site.call("hold_table", { restaurantId: fault.restaurantId, date: slot!.date, time: slot!.time, partySize: 2, area: "dining-room" }, as);
      expect(await site.call("book_table", { holdId: next.holdId, payment: { methodId: card } }, as)).toMatchObject({ status: "confirmed" });
    }
  });

  it("happens again in a workspace seeded again, and in another workspace of its own", async () => {
    const fault = faultsOf("fails-once").find((f) => f.operation === "find_tables")!;
    const ask = { restaurantId: fault.restaurantId, date: slotOf(fault.key).slot!.date, partySize: 2 };
    const other = await site.workspace();
    expect(await other.call("find_tables", ask)).toMatchObject({ error: "TRY_AGAIN" });
    expect(await other.call("find_tables", ask)).toMatchObject({ open: true });
    expect((await other.post(`/internal/workspaces/${other.ws}/seed`, { scenario: "cuj-v2", seed: 4242 })).http).toBe(201);
    expect(await other.call("find_tables", ask)).toMatchObject({ error: "TRY_AGAIN" });
  });
});
