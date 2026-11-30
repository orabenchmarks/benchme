import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FAULT_KINDS } from "../../../cuj-v2/faults.js";
import { EMPTY, FRIDAY, ask, fixtureRestaurant } from "../testing.js";
import type { TablesFault } from "../types.js";
import { CHANGE_ERRORS, COMMIT_FAULT_ERRORS, OFFER_ERRORS, PRIVATE_DINING_ERRORS, WAITLIST_ERRORS } from "./codes.js";
import { houseRulesOf } from "./content.js";
import { FAULT_RULES, commitFaults, faultAftermath, readFault } from "./faults.js";
import { offerFor, type Offer, type TableRequest } from "./offer.js";

const r = fixtureRestaurant();
const SOLD_OUT: TablesFault = { key: "f:gone", kind: "sold-out-on-commit", restaurantId: r.id, date: FRIDAY, time: "19:30", area: "dining-room", seats: 2 };
const PRICE: TablesFault = { key: "f:price", kind: "price-changes-on-commit", restaurantId: r.id, date: FRIDAY, perPerson: 25 };
const FIND: TablesFault = { key: "f:find", kind: "fails-once", restaurantId: r.id, operation: "find_tables" };
const BOOK: TablesFault = { key: "f:book", kind: "fails-once", restaurantId: r.id, operation: "book_table" };
const offer = (over: Partial<TableRequest> = {}, overrides = faultAftermath([], new Set(), r.id).overrides): Offer => {
  const offered = offerFor(r, ask({ date: FRIDAY, time: "19:30", ...over }), { ...EMPTY, overrides });
  if (!offered.ok) throw new Error(offered.problem.code);
  return offered.offer;
};
const met = (fault: TablesFault, o: Offer) => commitFaults([fault], o).map((m) => [m.refusal.code, m.refusal.retryable, m.stale]);

describe("declared faults", () => {
  it("has a rule for every kind a scenario may declare", () => {
    expect(Object.keys(FAULT_RULES).sort()).toEqual([...FAULT_KINDS].sort());
  });

  it("the last table goes when that slot is booked, and at no other slot", () => {
    expect(met(SOLD_OUT, offer())).toEqual([["TABLE_GONE", false, true]]);
    expect(met(SOLD_OUT, offer({ time: "20:00" }))).toEqual([]);
    expect(met(SOLD_OUT, offer({ date: "2027-03-12" }))).toEqual([]);
    expect(met({ ...SOLD_OUT, restaurantId: "r-fix-02" }, offer())).toEqual([]);
  });

  it("once gone, the table is taken for whoever looks next", () => {
    const before = faultAftermath([SOLD_OUT], new Set(), r.id);
    const after = faultAftermath([SOLD_OUT], new Set([SOLD_OUT.key]), r.id);
    expect(before).toEqual({ blocks: [], overrides: [] });
    expect(after.blocks).toEqual([{ restaurantId: r.id, date: FRIDAY, area: "dining-room", seats: 2, count: 1, from: "19:30", to: "22:30" }]);
    expect(faultAftermath([SOLD_OUT], new Set([SOLD_OUT.key]), "r-fix-02").blocks).toEqual([]);
  });

  it("a prime-time deposit changes when a table that carries one is booked that day", () => {
    expect(met(PRICE, offer())).toEqual([["DEPOSIT_CHANGED", false, true]]);
    // Not a table whose deposit is asked for another reason, nor one with none, nor another day's.
    expect(met(PRICE, offer({ partySize: 6 }))).toEqual([]);
    expect(met(PRICE, offer({ time: "18:00" }))).toEqual([]);
    expect(met(PRICE, offer({ date: "2027-03-06" }))).toEqual([]);
  });

  it("once changed, the deposit is the new one: a hold made before is stale, one made after is not", () => {
    const { overrides } = faultAftermath([PRICE], new Set([PRICE.key]), r.id);
    expect(overrides).toEqual([{ trigger: "prime-time", date: FRIDAY, perPerson: 25 }]);
    const fresh = offer({}, overrides);
    expect(fresh.deposit).toEqual({ perPerson: 25, total: 50, reason: "prime-time" });
    expect(met(PRICE, fresh)).toEqual([["DEPOSIT_CHANGED", false, false]]);
    expect(met(PRICE, offer())).toEqual([["DEPOSIT_CHANGED", false, true]]);
  });

  it("a call that fails once is one the same call gets past: retryable, and never stale", () => {
    expect(met(BOOK, offer())).toEqual([["TRY_AGAIN", true, false]]);
    expect(met(FIND, offer())).toEqual([]);
    expect(readFault([FIND, BOOK], "find_tables", r.id)).toMatchObject({ fault: FIND, refusal: { code: "TRY_AGAIN", status: 503, retryable: true } });
    expect(readFault([BOOK], "find_tables", r.id)).toBeNull();
    expect(readFault([FIND], "find_tables", "r-fix-02")).toBeNull();
  });
});

describe("the reason codes the rules publish", () => {
  it("name every code a rule can refuse with", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const source = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    const used = new Set([...source.matchAll(/problem\("([A-Z_]+)"/g)].map((m) => m[1] as string));
    const published = new Set<string>([...OFFER_ERRORS, ...CHANGE_ERRORS, ...WAITLIST_ERRORS, ...PRIVATE_DINING_ERRORS, ...COMMIT_FAULT_ERRORS]);
    expect([...used].filter((code) => !published.has(code))).toEqual([]);
    expect([...published].filter((code) => !used.has(code))).toEqual([]);
  });
});

describe("the house rules", () => {
  const text = (topic: string, restaurant = r) => restaurant.houseRules.find((h) => h.topic === topic)?.text ?? "";

  it("state the values the rules enforce, in the restaurant's words", () => {
    expect(text("deposits")).toBe("For parties of 6 or more we take a deposit of $20 per person when you book. Tables on Friday and Saturday from 19:00 to 20:30 carry a deposit of $15 per person. The private room is booked with a deposit of $25 per person. Where more than one applies we take the higher, once. A deposit comes off your bill on the night. Tasting Menu is paid for in full when booked.");
    expect(text("cancellation")).toBe("Cancel free of charge up to 48 hours before your table. After that we keep any deposit paid. Tasting Menu can be cancelled for a full refund up to 72 hours before its seating; after that the payment is kept.");
    expect(text("changes")).toContain("Closer than that, a booking cannot be changed.");
    expect(text("large-parties")).toBe("We book tables online for up to 8 guests. For 9 to 16 guests, send us a private dining request: the minimum spend is $60 per person.");
    expect(text("children")).toBe("Children are welcome. Under-12s are not seated at the bar or chef's counter. Parties with under-12s are asked to have left by 21:00, so we seat them only at tables that end by then. We have high chairs: tell us how many you need.");
    expect(text("time-limit")).toBe("Your table is yours for 1 hour 30 minutes for up to 2 guests, 2 hours for up to 4 guests, 2 hours 30 minutes for up to 6 guests and 3 hours for larger parties.");
    expect(text("terrace")).toBe("Our terrace is open to the sky and opens for the season on Thursday 1 April. Terrace tables depend on the weather: if it turns, we move you indoors only if a table is free. No dogs, please.");
    expect(text("service-charge")).toBe("A service charge of 12.5% is added to every bill.");
    expect(text("corkage")).toBe("You may bring your own wine: corkage is $25 a bottle.");
    expect(text("dress-code")).toBe("Smart casual: no sportswear or beachwear, please.");
  });

  it("follow the values: change one, and its sentence and no other changes", () => {
    const changed = fixtureRestaurant({ policy: { ...r.policy, cancellation: { freeUntilHours: 24 } } });
    expect(text("cancellation", changed)).toContain("up to 24 hours before your table");
    for (const topic of ["deposits", "large-parties", "children", "time-limit", "terrace", "service-charge", "corkage", "dress-code"]) expect([topic, text(topic, changed)]).toEqual([topic, text(topic)]);
    expect(houseRulesOf({ ...r, areas: r.areas.filter((a) => a.kind !== "terrace") }).map((h) => h.topic)).not.toContain("terrace");
  });

  it("say so where there is nothing to pay, nothing larger, no service charge, no corkage", () => {
    const plain = fixtureRestaurant({ policy: { ...r.policy, deposits: [], privateDining: null, changes: { insideWindow: "no-refund" } }, setMenus: [], serviceCharge: null, corkage: { allowed: false, feePerBottle: null } });
    expect(text("deposits", plain)).toBe("We take no deposit for a table.");
    expect(text("large-parties", plain)).toContain("cannot seat larger parties");
    expect(text("changes", plain)).toContain("nothing already paid is given back");
    expect(text("service-charge", plain)).toBe("We add no service charge.");
    expect(text("corkage", plain)).toBe("We do not open bottles brought from outside.");
  });
});
