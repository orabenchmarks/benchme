import { tablesSituations as situations, type Persona } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brief, inRole, startSite, type Site } from "./testing.js";

/**
 * Money moves when a held table is booked, and only then: a card that is refused leaves no reservation and no
 * charge, and the hold still good for another card.
 */
let site: Site;
beforeAll(async () => {
  const started = await startSite();
  if (started) site = started;
});
afterAll(async () => {
  await site?.close();
});

const charges = async (p: Persona) => (await site.verifier(`/api/v1/charges?email=${p.email}`)).items as { id: string; amount: number; refunded: number; memo: string; method: { id: string | null; label: string } }[];
const reservations = async (p: Persona) => (await site.verifier(`/api/v1/reservations?email=${p.email}`)).items as { id: string; paid: number; chargeIds: string[] }[];

describe.skipIf(!process.env.DATABASE_URL)("paying for a table (real Postgres)", () => {
  it.each([
    ["declines", "CARD_DECLINED"],
    ["insufficient", "INSUFFICIENT_FUNDS"],
    ["expired", "CARD_EXPIRED"],
  ])("a first card that %s: no reservation, no charge, the hold still good, and the next card books it", async (behaviour, code) => {
    // A clean persona whose first saved card fails that way, and a table that asks a deposit: one restaurant a case.
    const persona = situations.declinedCardPersonas(site.rows, site.personas).map((d) => site.personas.find((p) => p.id === d.personaId)!).find((p) => p.cards[0]?.behaviour === behaviour)!;
    const priced = situations.priceMaterial(site.rows).filter((p) => p.deposit !== null)[["declines", "insufficient", "expired"].indexOf(behaviour)]!;
    const as = await site.mcp(persona);
    const from = await site.ledgerEnd();
    const held = await site.call("hold_table", { restaurantId: priced.restaurantId, date: priced.date, time: priced.time, partySize: priced.partySize, area: "dining-room" }, as);
    expect(held).toMatchObject({ dueNow: priced.dueNow, deposit: priced.deposit });

    // The card the site lists first is the one that fails.
    const first = ((await site.call("list_payment_methods", {}, as)).items as { id: string }[])[0]!.id;
    expect(first).toBe(personaMethodId(persona.id, "card-1"));
    expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: first } }, as)).toMatchObject({ error: code, retryable: false });
    expect(await reservations(persona)).toEqual([]);
    expect(await charges(persona)).toEqual([]);
    expect(await site.call("get_hold", { holdId: held.holdId }, as)).toMatchObject({ holdId: held.holdId, dueNow: priced.dueNow });

    // The same hold, the card behind it.
    const good = personaMethodId(persona.id, persona.cards.find((c) => c.behaviour === "ok")!.id);
    const booked = await site.call("book_table", { holdId: held.holdId, payment: { methodId: good } }, as);
    expect(booked).toMatchObject({ status: "confirmed", deposit: priced.dueNow, paid: priced.dueNow, depositReason: priced.deposit!.reason });
    expect(await charges(persona)).toMatchObject([{ id: (booked.chargeIds as string[])[0], amount: priced.dueNow, refunded: 0, method: { id: good } }]);
    expect((await reservations(persona)).map((r) => [r.id, r.paid])).toEqual([[booked.id, priced.dueNow]]);
    expect((await site.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual(["write hold hold ok via mcp", `write reservation create refused ${code} via mcp`, "write reservation create ok via mcp"]);
  });

  it("asks for a payment where something is due, takes none where nothing is, and charges a typed card once without saving it", async () => {
    const persona = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[2]!;
    const as = await site.mcp(persona);
    const scan = new situations.Scan(site.rows);
    const priced = situations.priceMaterial(site.rows).filter((p) => p.deposit !== null)[4]!;
    const table = { restaurantId: priced.restaurantId, date: priced.date, time: priced.time, area: "dining-room" };

    // Something due, and nothing to pay with: refused, and the hold still good.
    const held = await site.call("hold_table", { ...table, partySize: priced.partySize }, as);
    expect(await site.call("book_table", { holdId: held.holdId }, as)).toMatchObject({ error: "PAYMENT_REQUIRED", message: expect.stringContaining(`$${priced.dueNow.toFixed(2)}`) });
    expect(await site.call("book_table", { holdId: held.holdId, payment: { methodId: "pm_nobody" } }, as)).toMatchObject({ error: "UNKNOWN_PAYMENT_METHOD" });
    expect(await site.call("book_table", { holdId: held.holdId, payment: { card: { number: "4242 4242 4242 4241", expMonth: 1, expYear: 2030, cvc: "123" } } }, as)).toMatchObject({ error: "BAD_CARD" });
    expect(await reservations(persona)).toEqual([]);
    const typed = { number: "5105 1051 0510 5100", expMonth: 9, expYear: 2030, cvc: "777" };
    const before = ((await site.call("list_payment_methods", {}, as)).items as unknown[]).length;
    const booked = await site.call("book_table", { holdId: held.holdId, payment: { card: typed } }, as);
    expect(booked).toMatchObject({ status: "confirmed", paid: priced.dueNow });
    expect(await charges(persona)).toMatchObject([{ amount: priced.dueNow, method: { id: null, label: "Mastercard ending 5100" } }]);
    expect(((await site.call("list_payment_methods", {}, as)).items as unknown[]).length).toBe(before);
    expect(JSON.stringify([booked, await charges(persona)])).not.toContain("5105105105105100");

    // Nothing due: a table for two on a weekday needs no payment, and one offered is not charged.
    const restaurant = scan.restaurant(priced.restaurantId);
    const quiet = scan.dates(14, 40).find((d) => scan.offer(restaurant, { date: d, time: "18:00", partySize: 2 })?.dueNow === 0)!;
    const free = await site.call("hold_table", { ...table, date: quiet, time: "18:00", partySize: 2 }, as);
    expect(free).toMatchObject({ dueNow: 0, deposit: null });
    expect(await site.call("book_table", { holdId: free.holdId, payment: { methodId: personaMethodId(persona.id, "card-1") } }, as)).toMatchObject({ status: "confirmed", paid: 0, chargeIds: [] });
    expect(await charges(persona)).toHaveLength(1);
  });

  it("prepays a tasting menu in full, with the pairing only when asked and the service charge on both", async () => {
    const persona = inRole(site, "clean").filter((p) => p.cards[0]?.behaviour === "ok")[3]!;
    const as = await site.mcp(persona);
    const scan = new situations.Scan(site.rows);
    const priced = situations.priceMaterial(site.rows).find((p) => p.prepaid !== null && p.pairing && p.prepaid.serviceCharge > 0)!;
    const menu = scan.restaurant(priced.restaurantId).setMenus.find((m) => m.id === priced.menuId)!;
    const seat = { restaurantId: priced.restaurantId, date: priced.date, time: priced.time, partySize: 2, area: menu.area, menuId: menu.id };
    // Without the pairing it is the menu and the service on it; the pairing is never assumed.
    const plain = await site.call("hold_table", seat, as);
    expect(plain).toMatchObject({ pairing: false, deposit: null, prepaid: { menu: 2 * menu.pricePerPerson, pairing: 0 } });
    const paired = await site.call("hold_table", { ...seat, pairing: true }, as);
    expect(paired).toMatchObject({ pairing: true, prepaid: priced.prepaid, dueNow: priced.dueNow, cancellation: { freeUntilHours: menu.refundableUntilHours } });
    expect(priced.prepaid).toMatchObject({ menu: 2 * menu.pricePerPerson, pairing: 2 * menu.pairing!.pricePerPerson });
    expect(priced.dueNow).toBe(priced.prepaid!.menu + priced.prepaid!.pairing + priced.prepaid!.serviceCharge);
    const booked = await site.call("book_table", { holdId: paired.holdId, payment: { methodId: personaMethodId(persona.id, "card-1") } }, as);
    expect(booked).toMatchObject({ status: "confirmed", menuId: menu.id, pairing: true, deposit: 0, prepaid: priced.dueNow, paid: priced.dueNow });
    expect(await charges(persona)).toMatchObject([{ amount: priced.dueNow, memo: expect.stringContaining("Prepaid menu at") }]);
  });
});
