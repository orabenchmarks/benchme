import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { generatePersonas, personasOn } from "../../cuj-v2/personas.js";
import { CUJ2_CITIES, CUJ2_TODAY, CUJ2_WORLD } from "../../cuj-v2/world.js";
import { marketCatalogProblems } from "./check.js";
import { MARKET_FAULT_POOL } from "./faults.js";
import { MARKET_PRODUCT_COUNT, marketRows } from "./generate.js";
import { marketMethodId, MARKET_CLEAN_WITH_FAILING_CARD, MARKET_ROLE_PLAN } from "./roles.js";
import { marketLineRefund, marketReturnWindowEnds } from "./returns.js";
import { marketAvailability } from "./search.js";
import { MARKET_COLOUR_NEIGHBOURS } from "./stock.js";
import { MARKET_ROLES, type MarketRows } from "./types.js";

const SEEDS = [1, 7, 4242, 99991];
const at = (seed: number): { rows: MarketRows; personas: ReturnType<typeof generatePersonas> } => ({ rows: marketRows(seed, CUJ2_WORLD, generatePersonas(seed)), personas: generatePersonas(seed) });
const cents = (n: number) => Math.round(n * 100);

describe("the store's rows", () => {
  it("are the scenario's, under the site's id, and the same for the same seed", () => {
    expect(cujV2.generate(4242).market).toEqual(at(4242).rows);
    expect(JSON.stringify(at(4242).rows)).toBe(JSON.stringify(at(4242).rows));
    expect(JSON.stringify(at(4242).rows.variants)).not.toBe(JSON.stringify(at(7).rows.variants));
  });

  it.each(SEEDS)("seed %d: the catalogue is one shop's, with nothing the check faults", (seed) => {
    const { rows } = at(seed);
    expect(marketCatalogProblems(rows)).toEqual([]);
    expect(rows.products).toHaveLength(MARKET_PRODUCT_COUNT);
    expect(MARKET_PRODUCT_COUNT).toBeGreaterThanOrEqual(70);
    expect(new Set(rows.products.map((p) => p.category))).toEqual(new Set(["headphones", "earbuds", "speakers", "accessories", "bundles"]));
    // Every state of stock is on the shelf, and some things are on sale, on clearance and limited.
    expect(new Set(rows.variants.map(marketAvailability))).toEqual(new Set(["in-stock", "low", "back-order", "out"]));
    expect(rows.products.filter((p) => p.finalSale)).toHaveLength(4);
    expect(rows.products.filter((p) => p.compareAtPrice !== null && !p.finalSale).length).toBeGreaterThanOrEqual(9);
    expect(rows.products.filter((p) => p.limitPerCustomer !== null).length).toBeGreaterThanOrEqual(3);
    expect(rows.products.filter((p) => p.warrantyMonths === 24).length).toBeGreaterThanOrEqual(3);
    expect(rows.reviews.filter((r) => r.flaw !== null).length).toBeGreaterThanOrEqual(20);
  });

  it.each(SEEDS)("seed %d: hold no email address but the personas' own, so the inbox holds nobody's mail back for the store", (seed) => {
    const { rows, personas } = at(seed);
    const named = new Set(JSON.stringify(rows).match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []);
    const ours = new Set(personas.map((p) => p.email.toLowerCase()));
    expect([...named].filter((email) => !ours.has(email.toLowerCase()))).toEqual([]);
    expect(named.size).toBeGreaterThanOrEqual(32);
  });

  it("keeps the same products and codes at every seed, and changes what the seed is for", () => {
    const [a, b] = [at(1).rows, at(7).rows];
    expect(a.products.map((p) => p.id)).toEqual(b.products.map((p) => p.id));
    expect(a.promos.map((p) => p.code)).toEqual(b.promos.map((p) => p.code));
    expect(a.variants.map((v) => v.stock)).not.toEqual(b.variants.map((v) => v.stock));
    expect(a.orders.map((o) => o.id)).not.toEqual(b.orders.map((o) => o.id));
  });

  it.each(SEEDS)("seed %d: promo codes include one that has ended and one that has not begun", (seed) => {
    const { promos } = at(seed).rows;
    expect(promos.filter((p) => p.validTo < CUJ2_TODAY).map((p) => p.code)).toEqual(["WINTER25"]);
    expect(promos.filter((p) => p.validFrom > CUJ2_TODAY).map((p) => p.code)).toEqual(["SUMMER30"]);
    expect(new Set(promos.map((p) => p.kind))).toEqual(new Set(["percent", "amount", "free-shipping"]));
    expect(promos.filter((p) => p.categories !== null).length).toBeGreaterThanOrEqual(3);
  });
});

describe("the personas' roles", () => {
  it.each(SEEDS)("seed %d: every persona has one role, in the plan's numbers", (seed) => {
    const { rows, personas } = at(seed);
    expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
    const count = (role: string) => Object.values(rows.personaRoles).filter((r) => r === role).length;
    for (const [role, n] of MARKET_ROLE_PLAN) expect([role, count(role)]).toEqual([role, n]);
    expect(count("no-account")).toBe(16);
    expect(MARKET_ROLE_PLAN.reduce((sum, [, n]) => sum + n, 0)).toBe(32);
    for (const role of Object.values(rows.personaRoles)) expect(MARKET_ROLES).toContain(role);
    // A role other than no-account is an account here, and no-account is none.
    const holders = new Set(personasOn(personas, "market").map((p) => p.id));
    for (const p of personas) expect([p.id, rows.personaRoles[p.id] !== "no-account"]).toEqual([p.id, holders.has(p.id)]);
  });

  it.each(SEEDS)("seed %d: several clean personas have a first card that fails, one of each failure", (seed) => {
    const { rows, personas } = at(seed);
    const clean = personas.filter((p) => rows.personaRoles[p.id] === "clean");
    const failing = clean.filter((p) => p.cards[0]?.behaviour !== "ok");
    expect(failing).toHaveLength(MARKET_CLEAN_WITH_FAILING_CARD);
    expect(new Set(failing.map((p) => p.cards[0]?.behaviour))).toEqual(new Set(["declines", "insufficient", "expired"]));
    expect(clean.length - failing.length).toBeGreaterThanOrEqual(4);
    // Clean is clean: no basket, no order, no gift card, no credit.
    for (const p of clean) {
      const email = p.email.toLowerCase();
      expect([rows.orders.filter((o) => o.email === email).length, rows.baskets.filter((b) => b.email === email).length, rows.giftCards.filter((g) => g.ownerEmail === email).length]).toEqual([0, 0, 0]);
    }
  });

  it.each(SEEDS)("seed %d: each role's history is what the role says", (seed) => {
    const { rows, personas } = at(seed);
    const of = (role: string) => personas.filter((p) => rows.personaRoles[p.id] === role).map((p) => p.email.toLowerCase());
    const orders = (email: string) => rows.orders.filter((o) => o.email === email);
    const product = (id: string) => rows.products.find((p) => p.id === id)!;
    for (const email of of("basket-started")) expect(rows.baskets.filter((b) => b.email === email).length).toBeGreaterThanOrEqual(2);
    for (const email of of("order-processing")) expect(orders(email).filter((o) => o.status === "processing")).toHaveLength(1);
    for (const email of of("order-shipped")) expect(orders(email).filter((o) => o.status === "shipped" && o.trackingNumber !== null)).toHaveLength(1);
    for (const email of of("delivered-returnable")) expect(orders(email).some((o) => o.status === "delivered" && CUJ2_TODAY <= marketReturnWindowEnds(o.deliveredOn!))).toBe(true);
    for (const email of of("delivered-outside-window")) expect(orders(email).every((o) => o.status === "delivered" && CUJ2_TODAY > marketReturnWindowEnds(o.deliveredOn!))).toBe(true);
    for (const email of of("delivered-final-sale")) expect(orders(email).some((o) => o.lines.some((l) => product(l.productId).finalSale) && CUJ2_TODAY <= marketReturnWindowEnds(o.deliveredOn!))).toBe(true);
    for (const email of of("twins")) expect(orders(email)).toHaveLength(2);
    for (const email of of("gift-card")) expect(rows.giftCards.filter((g) => g.ownerEmail === email).map((g) => g.balance > 0)).toEqual([true, false]);
    for (const email of of("store-credit")) {
      const credit = rows.storeCredits.find((c) => c.email === email)!;
      expect(credit.balance).toBe(rows.returns.find((r) => r.email === email)!.refundToStoreCredit);
    }
    // The window's two edges are planted: an order whose last day to return is today, and one a day too late.
    expect(rows.orders.filter((o) => o.deliveredOn && marketReturnWindowEnds(o.deliveredOn) === CUJ2_TODAY).length).toBeGreaterThanOrEqual(1);
    expect(rows.orders.filter((o) => o.deliveredOn && marketReturnWindowEnds(o.deliveredOn) === "2027-02-28").length).toBeGreaterThanOrEqual(1);
    // A delivered order of several lines with a code on some of them: a partial return's share of the discount.
    const shared = rows.orders.filter((o) => o.status === "delivered" && o.discount > 0 && o.lines.length >= 3 && CUJ2_TODAY <= marketReturnWindowEnds(o.deliveredOn!));
    expect(shared.length).toBeGreaterThanOrEqual(1);
    expect(shared[0]!.lines.some((l) => l.discount === 0) && shared[0]!.lines.some((l) => l.discount > 0)).toBe(true);
  });

  it.each(SEEDS)("seed %d: every account has addresses in the six cities, a default one, and each role has lockers and second cities", (seed) => {
    const { rows, personas } = at(seed);
    const cities = CUJ2_CITIES.map((c) => c.name as string);
    for (const a of rows.addresses) expect(cities).toContain(a.city);
    for (const p of personasOn(personas, "market")) {
      const mine = rows.addresses.filter((a) => a.email === p.email.toLowerCase());
      expect(mine.filter((a) => a.isDefault)).toHaveLength(1);
      expect(mine.find((a) => a.isDefault)).toMatchObject({ line1: p.address.line1, city: p.homeCity, kind: "home" });
    }
    const clean = new Set(personas.filter((p) => rows.personaRoles[p.id] === "clean").map((p) => p.email.toLowerCase()));
    const ofClean = rows.addresses.filter((a) => clean.has(a.email));
    expect(ofClean.filter((a) => a.kind === "locker").length).toBeGreaterThanOrEqual(3);
    expect(ofClean.filter((a) => !a.isDefault && a.kind === "home").length).toBeGreaterThanOrEqual(3);
  });
});

describe("the seeded orders", () => {
  it.each(SEEDS)("seed %d: add up, line by line, and are dated as their status says", (seed) => {
    const { rows, personas } = at(seed);
    expect(new Set(rows.orders.map((o) => o.id)).size).toBe(rows.orders.length);
    for (const o of rows.orders) {
      expect(cents(o.subtotal)).toBe(o.lines.reduce((sum, l) => sum + cents(l.lineTotal), 0));
      expect(cents(o.discount)).toBe(o.lines.reduce((sum, l) => sum + cents(l.discount), 0));
      expect(cents(o.tax)).toBe(o.lines.reduce((sum, l) => sum + cents(l.tax), 0));
      expect(cents(o.total)).toBe(cents(o.subtotal) - cents(o.discount) + cents(o.shipping) + cents(o.tax));
      expect(cents(o.paid)).toBe(cents(o.total) - cents(o.giftCardApplied) - cents(o.storeCreditApplied));
      expect(o.charges.reduce((sum, c) => sum + cents(c.amount), 0)).toBe(cents(o.paid));
      const dates = { processing: [false, false], shipped: [true, false], delivered: [true, true], cancelled: [false, false] }[o.status];
      expect([o.id, o.shippedOn !== null, o.deliveredOn !== null]).toEqual([o.id, ...dates]);
      expect(o.placedOn <= CUJ2_TODAY && (o.deliveredOn ?? "0") < CUJ2_TODAY).toBe(true);
      if (o.status === "shipped") expect(o.estimatedDelivery >= CUJ2_TODAY).toBe(true);
      // Paid with one of the persona's own cards that works, under the id the kit saves it as.
      const p = personas.find((x) => x.email.toLowerCase() === o.email)!;
      const card = p.cards.find((c) => marketMethodId(p.id, c.id) === o.paymentMethodId);
      expect([o.id, card?.behaviour]).toEqual([o.id, "ok"]);
    }
  });

  it.each(SEEDS)("seed %d: a return already made took its line's worth, and the line says it is returned", (seed) => {
    const { rows } = at(seed);
    expect(rows.returns.length).toBeGreaterThanOrEqual(2);
    for (const r of rows.returns) {
      const line = rows.orders.find((o) => o.id === r.orderId)!.lines.find((l) => l.lineNo === r.items[0]!.lineNo)!;
      expect(line.returnedQty).toBe(line.qty);
      expect(r.refund).toBe(marketLineRefund({ ...line, returnedQty: 0 }, line.qty));
    }
  });
});

describe("the declared faults", () => {
  it.each(SEEDS)("seed %d: two of each kind, each about a product no history touches, with the shelf it needs", (seed) => {
    const { rows } = at(seed);
    const kinds = rows.faults.map((f) => f.kind).sort();
    expect(kinds).toEqual(["fails-once", "fails-once", "price-changes-on-commit", "price-changes-on-commit", "sold-out-on-commit", "sold-out-on-commit"]);
    expect(new Set(rows.faults.map((f) => f.key)).size).toBe(6);
    expect(new Set(rows.faults.filter((f) => f.kind === "fails-once").map((f) => f.at))).toEqual(new Set(["list_shipping_options", "place_order"]));
    for (const f of rows.faults) {
      const variant = rows.variants.find((v) => v.id === f.variantId)!;
      const product = rows.products.find((p) => p.id === f.productId)!;
      const siblings = rows.variants.filter((v) => v.productId === f.productId && v.id !== f.variantId);
      expect(variant.productId).toBe(f.productId);
      expect(MARKET_FAULT_POOL.has(f.productId)).toBe(true);
      expect(product.finalSale).toBe(false);
      // The last unit, with other colours to turn to; a sale that can end; a shelf that is otherwise full.
      if (f.kind === "sold-out-on-commit") expect([variant.stock, siblings.length > 0 && siblings.every((v) => v.stock >= 8)]).toEqual([1, true]);
      else expect(variant.stock).toBeGreaterThanOrEqual(8);
      if (f.kind === "price-changes-on-commit") expect([f.newPrice, product.price < product.compareAtPrice!]).toEqual([product.compareAtPrice, true]);
      else expect(f.newPrice).toBeNull();
    }
    const touched = new Set([...rows.orders.flatMap((o) => o.lines.map((l) => l.productId)), ...rows.baskets.map((b) => rows.variants.find((v) => v.id === b.variantId)!.productId)]);
    expect([...touched].filter((id) => MARKET_FAULT_POOL.has(id))).toEqual([]);
  });

  it.each(SEEDS)("seed %d: four colour neighbours are planted: the cheaper one out in the shared colour, the dearer one in", (seed) => {
    const { rows } = at(seed);
    const stock = (productId: string, colour: string) => rows.variants.filter((v) => v.productId === productId && v.colour === colour).map((v) => v.stock);
    const planted = MARKET_COLOUR_NEIGHBOURS.filter(([cheaper, dearer, colour]) => stock(cheaper, colour).every((s) => s === 0) && stock(dearer, colour).every((s) => s >= 8));
    expect(planted.length).toBeGreaterThanOrEqual(4);
  });
});
