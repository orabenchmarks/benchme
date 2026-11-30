import { describe, expect, it } from "vitest";
import { FRIDAY, QUIET, SATURDAY, THURSDAY, fixtureRestaurant } from "../testing.js";
import type { DepositRule } from "../types.js";
import { DEPOSIT_TRIGGERS, depositFor, prepaidFor, serviceChargeOn, type DepositAsk } from "./deposits.js";

// The fixture asks $20 a head of parties of six or more, $15 a head on Friday and Saturday from 19:00 to 20:30, and
// $25 a head in the private room. Each case below changes one thing of a table that carries no deposit: two guests,
// the dining room, 18:00, a Tuesday.
const r = fixtureRestaurant();
const table = (over: Partial<DepositAsk> = {}): DepositAsk => ({ date: QUIET, time: "18:00", partySize: 2, area: "dining-room", ...over });

describe("deposit triggers", () => {
  it("asks nothing of a table no rule applies to", () => {
    expect(depositFor(r, table())).toBeNull();
  });

  it.each([
    [5, null],
    [6, { perPerson: 20, total: 120, reason: "party-size" }],
    [7, { perPerson: 20, total: 140, reason: "party-size" }],
  ])("party size alone: a party of %i", (partySize, deposit) => {
    expect(depositFor(r, table({ partySize }))).toEqual(deposit);
  });

  it.each([
    ["18:30", null],
    ["19:00", 30],
    ["20:30", 30],
    ["21:00", null],
  ])("the hour alone, on a Friday: %s", (time, total) => {
    expect(depositFor(r, table({ date: FRIDAY, time }))?.total ?? null).toBe(total);
  });

  it.each([
    [THURSDAY, null],
    [FRIDAY, "prime-time"],
    [SATURDAY, "prime-time"],
    ["2027-03-07", null],
  ])("the day alone, at 19:30: %s", (date, reason) => {
    expect(depositFor(r, table({ date, time: "19:30" }))?.reason ?? null).toBe(reason);
  });

  it("the area alone: the private room, and no other", () => {
    expect(depositFor(r, table({ area: "private-room" }))).toEqual({ perPerson: 25, total: 50, reason: "area" });
    expect(depositFor(r, table({ area: "terrace" }))).toBeNull();
  });

  it("takes the highest of the rules that apply, once: deposits do not add up", () => {
    // Six on a prime-time Friday: $20 a head for the party beats $15 a head for the hour.
    expect(depositFor(r, table({ date: FRIDAY, time: "19:30", partySize: 6 }))).toEqual({ perPerson: 20, total: 120, reason: "party-size" });
    // In the private room as well: $25 a head beats both.
    expect(depositFor(r, table({ date: FRIDAY, time: "19:30", partySize: 6, area: "private-room" }))).toEqual({ perPerson: 25, total: 150, reason: "area" });
    // Five on that Friday: only the hour applies.
    expect(depositFor(r, table({ date: FRIDAY, time: "19:30", partySize: 5 }))).toEqual({ perPerson: 15, total: 75, reason: "prime-time" });
  });

  it("asks nothing at a restaurant with no rules, whatever the table", () => {
    const none = fixtureRestaurant({ policy: { ...r.policy, deposits: [] } });
    expect(depositFor(none, table({ date: FRIDAY, time: "19:30", partySize: 8, area: "private-room" }))).toBeNull();
  });

  it("reads a changed deposit for that trigger on that date, and for no other", () => {
    const changed = [{ trigger: "prime-time" as const, date: FRIDAY, perPerson: 25 }];
    expect(depositFor(r, table({ date: FRIDAY, time: "19:30" }), changed)).toEqual({ perPerson: 25, total: 50, reason: "prime-time" });
    expect(depositFor(r, table({ date: SATURDAY, time: "19:30" }), changed)?.perPerson).toBe(15);
    expect(depositFor(r, table({ date: FRIDAY, time: "18:00", partySize: 6 }), changed)?.perPerson).toBe(20);
  });

  it("has a strategy for every trigger a rule can name", () => {
    const triggers: DepositRule["trigger"][] = ["party-size", "prime-time", "area"];
    expect(Object.keys(DEPOSIT_TRIGGERS).sort()).toEqual([...triggers].sort());
  });
});

describe("the service charge and a set menu's prepayment", () => {
  const menu = r.setMenus[0]!;

  it("adds the restaurant's percentage to a bill", () => {
    expect(serviceChargeOn(r, 2, 190)).toBe(23.75);
    expect(serviceChargeOn(r, 2, 100)).toBe(12.5);
  });

  it("adds nothing below the party size the charge starts at, and nothing where there is none", () => {
    const fromSix = fixtureRestaurant({ serviceCharge: { percent: 10, minParty: 6 } });
    expect([serviceChargeOn(fromSix, 5, 200), serviceChargeOn(fromSix, 6, 200)]).toEqual([0, 20]);
    expect(serviceChargeOn(fixtureRestaurant({ serviceCharge: null }), 8, 200)).toBe(0);
  });

  it("prices a tasting menu per person, with the service charge on top", () => {
    // 2 x $95 = $190, 12.5% of it = $23.75.
    expect(prepaidFor(r, menu, 2, false)).toEqual({ menu: 190, pairing: 0, serviceCharge: 23.75, total: 213.75 });
    // One more guest and nothing else: $285 + $35.63 (35.625 rounded to the cent).
    expect(prepaidFor(r, menu, 3, false)).toEqual({ menu: 285, pairing: 0, serviceCharge: 35.63, total: 320.63 });
  });

  it("prices the pairing only when it is taken, and charges service on it too", () => {
    // 2 x ($95 + $55) = $300, 12.5% of it = $37.50.
    expect(prepaidFor(r, menu, 2, true)).toEqual({ menu: 190, pairing: 110, serviceCharge: 37.5, total: 337.5 });
    expect(prepaidFor(r, { ...menu, pairing: null }, 2, true)).toEqual({ menu: 190, pairing: 0, serviceCharge: 23.75, total: 213.75 });
  });

  it("charges no service on a prepaid menu where the restaurant adds none", () => {
    expect(prepaidFor(fixtureRestaurant({ serviceCharge: null }), menu, 4, true)).toEqual({ menu: 380, pairing: 220, serviceCharge: 0, total: 600 });
  });
});
