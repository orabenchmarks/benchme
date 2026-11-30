import type { Persona } from "../../cuj-v2/personas.js";
import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { MARKET_TODAY, addDays } from "./dates.js";
import { MARKET_FAULT_POOL } from "./faults.js";
import { fromCents, toCents } from "./money.js";
import { SeededOrders, businessDayAgo, businessDaysBefore } from "./order-builder.js";
import { marketPromoProblem } from "./promos.js";
import { marketLabelDue, marketLineRefund } from "./returns.js";
import type { MarketCast } from "./roles.js";
import type { MarketAddress, MarketBasketItem, MarketGiftCard, MarketOrder, MarketOrderLine, MarketProduct, MarketPromo, MarketReturn, MarketRole, MarketVariant } from "./types.js";

export interface MarketHistory {
  baskets: MarketBasketItem[];
  orders: MarketOrder[];
  returns: MarketReturn[];
  giftCards: MarketGiftCard[];
  storeCredits: { email: string; balance: number }[];
}

type Item = { product: MarketProduct; variant: MarketVariant; qty: number };
/** What a role's dealer is handed: the persona, their place in the role, their addresses, and the shelf to pick from. */
interface Deal {
  p: Persona;
  k: number;
  rng: Rng;
  home: MarketAddress;
  shelf: Shelf;
  orders: SeededOrders;
  out: MarketHistory;
  promo: (code: string) => MarketPromo;
}

/** The catalogue as history picks from it: never a product a fault is about, so no persona's basket or order meets one by accident. */
class Shelf {
  private readonly steady: MarketProduct[];
  constructor(
    private readonly products: readonly MarketProduct[],
    private readonly variants: readonly MarketVariant[],
  ) {
    this.steady = products.filter((p) => !MARKET_FAULT_POOL.has(p.id) && p.category !== "bundles");
  }
  byId(id: string): MarketProduct {
    return this.products.find((p) => p.id === id) as MarketProduct;
  }
  variantsOf(p: MarketProduct): MarketVariant[] {
    return this.variants.filter((v) => v.productId === p.id);
  }
  /** One unit of a product in a colour on the shelf now (or any colour, for something bought long ago). */
  item(rng: Rng, p: MarketProduct, qty = 1, onShelf = true): Item {
    const mine = this.variantsOf(p);
    const stocked = mine.filter((v) => v.stock > qty + 2);
    return { product: p, variant: pick(rng, onShelf && stocked.length > 0 ? stocked : mine), qty };
  }
  /** Products a return takes back opened: not clearance, not worn in the ear, not limited, small enough for any address. */
  ordinary(rng: Rng, categories: readonly string[], min = 0): MarketProduct[] {
    return shuffle(rng, this.steady.filter((p) => categories.includes(p.category) && !p.finalSale && !p.hygiene && !p.oversized && p.limitPerCustomer === null && p.price >= min));
  }
  clearance(rng: Rng): MarketProduct[] {
    return shuffle(rng, this.steady.filter((p) => p.finalSale));
  }
  earbuds(rng: Rng): MarketProduct[] {
    return shuffle(rng, this.steady.filter((p) => p.category === "earbuds" && p.hygiene && !p.finalSale && p.limitPerCustomer === null));
  }
}

const GOODS = ["headphones", "speakers"] as const;
const SPARES = ["accessories"] as const;

/** An older delivered order, well outside the return window: what most accounts have lying in their history. */
function older(d: Deal): MarketOrder {
  const [first] = d.shelf.ordinary(d.rng, ["headphones", "speakers", "accessories"]);
  return d.orders.add({ persona: d.p, address: d.home, items: [d.shelf.item(d.rng, first!, 1, false)], when: { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 70, 260)) }, atRegularPrice: true });
}

/**
 * What each role's history is. Strategy per role, in a registry; a role with no entry has an account and nothing
 * else. `k` is the persona's place in the role, which decides the variant of the situation they are given, so every
 * variant is there at every seed.
 */
const DEALERS: Readonly<Partial<Record<MarketRole, (d: Deal) => void>>> = {
  "basket-started": (d) => {
    const picks = [...d.shelf.ordinary(d.rng, GOODS).slice(0, 1), ...d.shelf.ordinary(d.rng, SPARES).slice(0, 1 + (d.k % 2))];
    for (const product of picks) d.out.baskets.push({ email: d.p.email.toLowerCase(), variantId: d.shelf.item(d.rng, product).variant.id, qty: 1 });
  },
  "order-processing": (d) => {
    // The second of them bought two things with a code: an order whose discount is shared over its lines.
    const [main, extra] = [d.shelf.ordinary(d.rng, GOODS, 170)[0]!, d.shelf.ordinary(d.rng, SPARES)[0]!];
    const items = d.k % 2 === 1 ? [d.shelf.item(d.rng, main), d.shelf.item(d.rng, extra)] : [d.shelf.item(d.rng, d.shelf.ordinary(d.rng, GOODS)[0]!)];
    const placedOn = addDays(MARKET_TODAY, -(d.k % 3));
    const promo = d.k % 2 === 1 ? usable(d.promo("HALDEN20"), items, placedOn) : null;
    d.orders.add({ persona: d.p, address: d.home, items, when: { status: "processing", placedOn }, promo });
    if (d.k % 2 === 0) older(d);
  },
  "order-shipped": (d) => {
    const items = [d.shelf.item(d.rng, d.shelf.ordinary(d.rng, GOODS)[0]!)];
    d.orders.add({ persona: d.p, address: d.home, items, when: { status: "shipped", placedOn: businessDayAgo(3 + d.k * 2) } });
    if (d.k % 2 === 1) older(d);
  },
  "delivered-returnable": (d) => {
    // k = 0: delivered 45 days ago, so today is the last day of its window. k = 1: three lines and a code on two of
    // them, bought before the current sales. k = 2: an ordinary recent delivery with opened-earbud company.
    const [headphones] = d.shelf.ordinary(d.rng, ["headphones"], 100);
    const [speaker] = d.shelf.ordinary(d.rng, ["speakers"]);
    const [spare] = d.shelf.ordinary(d.rng, SPARES);
    const [buds] = d.shelf.earbuds(d.rng);
    const deliveredOn = d.k === 0 ? businessDayAgo(45) : businessDayAgo(int(d.rng, 4, 9));
    const items = d.k === 0 ? [d.shelf.item(d.rng, headphones!, 1, false)] : d.k === 1 ? [d.shelf.item(d.rng, headphones!, 1, false), d.shelf.item(d.rng, buds!, 2, false), d.shelf.item(d.rng, spare!, 1, false)] : [d.shelf.item(d.rng, speaker!, 1, false), d.shelf.item(d.rng, buds!, 1, false)];
    const promo = d.k === 1 ? usable(d.promo("SPRING15"), items, businessDaysBefore(deliveredOn, 4)) : null;
    d.orders.add({ persona: d.p, address: d.home, items, when: { status: "delivered", deliveredOn }, promo, atRegularPrice: true });
  },
  "delivered-outside-window": (d) => {
    // k = 0: delivered 46 days ago, a day too late to return and well inside its warranty. k = 1: months ago, with
    // one of a product that is limited to two per customer.
    const [goods] = d.shelf.ordinary(d.rng, GOODS, 80);
    const limited = d.shelf.byId("HA-EB-BREAKWATER");
    const items = d.k % 2 === 0 ? [d.shelf.item(d.rng, goods!, 1, false)] : [d.shelf.item(d.rng, goods!, 1, false), d.shelf.item(d.rng, limited, 1, false)];
    d.orders.add({ persona: d.p, address: d.home, items, when: { status: "delivered", deliveredOn: d.k % 2 === 0 ? businessDayAgo(46) : businessDayAgo(int(d.rng, 90, 200)) }, atRegularPrice: true });
  },
  "delivered-final-sale": (d) => {
    // A clearance item delivered last week, beside an ordinary one that can come back.
    const [cleared] = d.shelf.clearance(d.rng);
    const [spare] = d.shelf.ordinary(d.rng, d.k % 2 === 0 ? SPARES : GOODS);
    d.orders.add({ persona: d.p, address: d.home, items: [d.shelf.item(d.rng, cleared!, 1, false), d.shelf.item(d.rng, spare!, 1, false)], when: { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 4, 12)) } });
  },
  twins: (d) => {
    const product = d.shelf.ordinary(d.rng, ["headphones"], 60).find((p) => d.shelf.variantsOf(p).length > 1)!;
    const [a, b] = shuffle(d.rng, d.shelf.variantsOf(product)) as [MarketVariant, MarketVariant];
    const one = (variant: MarketVariant, when: Parameters<SeededOrders["add"]>[0]["when"]) => d.orders.add({ persona: d.p, address: d.home, items: [{ product, variant, qty: 1 }], when, atRegularPrice: when.status === "delivered" });
    // Three ways of being alike: the same model in two colours, both returnable; the same thing ordered twice, one
    // still cancellable and one gone; the same thing delivered twice, one inside its window and one outside.
    const pairs: (() => void)[] = [
      () => (one(a, { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 12, 20)) }), one(b, { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 4, 9)) })),
      () => (one(a, { status: "shipped", placedOn: businessDayAgo(3) }), one(a, { status: "processing", placedOn: addDays(MARKET_TODAY, -1) })),
      () => (one(a, { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 60, 90)) }), one(a, { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 10, 20)) })),
    ];
    pairs[d.k % pairs.length]!();
  },
  "gift-card": (d) => {
    // A card with money on it, and an older one that an earlier order emptied.
    const email = d.p.email.toLowerCase();
    const balance = pick(d.rng, [25, 40, 50, 60]);
    d.out.giftCards.push({ code: giftCode(d.rng), initialBalance: balance, balance, ownerEmail: email });
    const spent = { code: giftCode(d.rng), balance: pick(d.rng, [20, 30]) };
    d.orders.add({ persona: d.p, address: d.home, items: [d.shelf.item(d.rng, d.shelf.ordinary(d.rng, GOODS, 60)[0]!, 1, false)], when: { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 60, 150)) }, giftCard: spent, atRegularPrice: true });
    d.out.giftCards.push({ code: spent.code, initialBalance: spent.balance, balance: 0, ownerEmail: email });
  },
  "store-credit": (d) => {
    // Credit from a return they took as credit: the order, the return and the balance agree.
    const order = d.orders.add({ persona: d.p, address: d.home, items: [d.shelf.item(d.rng, d.shelf.ordinary(d.rng, GOODS, 40)[0]!, 1, false), d.shelf.item(d.rng, d.shelf.ordinary(d.rng, SPARES)[0]!, 1, false)], when: { status: "delivered", deliveredOn: businessDayAgo(int(d.rng, 50, 120)) }, atRegularPrice: true });
    const line = order.lines[d.k % 2] as MarketOrderLine;
    const refund = marketLineRefund(line, line.qty);
    const requestedOn = addDays(order.deliveredOn as string, int(d.rng, 3, 20));
    d.out.returns.push({ id: `RT-${int(d.rng, 30100, 39999)}`, orderId: order.id, email: order.email, requestedOn, status: "received", resolution: "store-credit", items: [{ lineNo: line.lineNo, variantId: line.variantId, name: line.name, qty: line.qty, condition: "opened", refund }], refund, refundToCard: 0, refundToStoreCredit: refund, exchangeVariantId: null, labelCode: `RL-${int(d.rng, 100000, 999999)}`, dropOffBy: marketLabelDue(requestedOn) });
    line.returnedQty = line.qty;
    d.out.storeCredits.push({ email: order.email, balance: refund });
  },
};

/** The code, if the store's rules would have taken it on these items that day; else no code, and the order is plain. */
function usable(promo: MarketPromo, items: readonly Item[], on: string): MarketPromo | null {
  const lines = items.map((i) => ({ product: i.product, cents: toCents((i.product.compareAtPrice ?? i.product.price) + (i.variant.price - i.product.price)) * i.qty }));
  return marketPromoProblem(promo, { lines, today: on, priorOrders: 1 }) === null ? promo : null;
}

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const giftCode = (rng: Rng): string => `HALD-${Array.from({ length: 4 }, () => pick(rng, [...CODE])).join("")}-${Array.from({ length: 4 }, () => pick(rng, [...CODE])).join("")}`;

/**
 * What each persona with an account has done on the store before the journeys begin, by their role. Every persona
 * draws from a stream of their own, so one persona's history does not move when another's role changes.
 */
export function marketHistory(seed: number, cast: MarketCast, catalog: { products: readonly MarketProduct[]; variants: readonly MarketVariant[] }, addresses: readonly MarketAddress[], promos: readonly MarketPromo[]): MarketHistory {
  const out: MarketHistory = { baskets: [], orders: [], returns: [], giftCards: [], storeCredits: [] };
  const orders = new SeededOrders(substream(seed, "market:order-ids"));
  const shelf = new Shelf(catalog.products, catalog.variants);
  const promo = (code: string) => promos.find((p) => p.code === code) as MarketPromo;
  for (const [role, people] of Object.entries(cast.byRole) as [MarketRole, Persona[]][]) {
    const deal = DEALERS[role];
    if (!deal) continue;
    for (const [k, p] of people.entries()) {
      const home = addresses.find((a) => a.email === p.email.toLowerCase() && a.isDefault) as MarketAddress;
      deal({ p, k, rng: substream(seed, `market:history:${p.id}`), home, shelf, orders, out, promo });
    }
  }
  // Cards nobody here holds: a code that is not the asker's to find.
  const loose = substream(seed, "market:gift-cards");
  for (let i = 0; i < 3; i++) out.giftCards.push({ code: giftCode(loose), initialBalance: 50, balance: fromCents(toCents(50) - int(loose, 0, 3) * 1000), ownerEmail: null });
  out.orders = orders.orders;
  return out;
}
