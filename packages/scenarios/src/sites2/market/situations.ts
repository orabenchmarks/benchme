import type { Persona } from "../../cuj-v2/personas.js";
import { MARKET_TODAY } from "./dates.js";
import { marketLineRefund, marketReturnWindowEnds, marketWarrantyEnds } from "./returns.js";
import { marketAvailability, marketFits, marketSearch, marketWaterAtLeast, type MarketSearchQuery } from "./search.js";
import { MARKET_NEAR_CITIES, marketShippingOptions } from "./shipping.js";
import type { MarketAddress, MarketOrder, MarketProduct, MarketPromo, MarketRows, MarketVariant, MarketWaterRating } from "./types.js";

/**
 * Finders: pure functions over the store's rows that return the situations a hard journey is written from. A
 * journey's template picks an instance; nothing here knows a journey. Each is tested to find at least three
 * instances at several seeds, so a template is never left without one.
 */

const variantsOf = (rows: MarketRows, productId: string): MarketVariant[] => rows.variants.filter((v) => v.productId === productId);
const onShelf = (rows: MarketRows, p: MarketProduct): boolean => variantsOf(rows, p.id).some((v) => v.stock > 0);
const shelfVariants = (rows: MarketRows, p: MarketProduct): MarketVariant[] => variantsOf(rows, p.id).filter((v) => v.stock > 0);
/** Two products a shopper would weigh against each other: the same category, and the same family or the same kind. */
const neighbours = (a: MarketProduct, b: MarketProduct): boolean => a.id !== b.id && a.category === b.category && (a.family === b.family || a.kind === b.kind);

export type MarketNeed = { kind: "battery"; atLeast: number } | { kind: "water"; atLeast: MarketWaterRating } | { kind: "noise-cancelling" } | { kind: "colour"; colour: string };

/** A need as a predicate. Registry by kind: a new kind of need is an entry. */
const MEETS: { [K in MarketNeed["kind"]]: (need: Extract<MarketNeed, { kind: K }>, p: MarketProduct, variants: readonly MarketVariant[]) => boolean } = {
  battery: (n, p) => p.specs.batteryHours !== null && p.specs.batteryHours >= n.atLeast,
  water: (n, p) => marketWaterAtLeast(p.specs.waterRating, n.atLeast),
  "noise-cancelling": (_n, p) => p.specs.noiseCancelling,
  colour: (n, _p, variants) => variants.some((v) => v.colour === n.colour && v.stock > 0),
};
export const marketMeets = (need: MarketNeed, p: MarketProduct, variants: readonly MarketVariant[]): boolean => (MEETS[need.kind] as (n: MarketNeed, p: MarketProduct, v: readonly MarketVariant[]) => boolean)(need, p, variants);

export interface MarketCheaperMiss {
  /** The product that meets the need. */
  fits: string;
  /** Its cheaper neighbour, which misses it. */
  tempting: string;
  need: MarketNeed;
  /** What choosing the cheaper one would save. */
  saves: number;
}

/**
 * A cheaper product that misses one stated need its dearer neighbour meets: fewer hours of battery, a weaker water
 * rating, no noise cancelling, or the colour wanted out of stock. Both are on the shelf, so the cheaper one is a
 * real temptation and not a dead end.
 */
export function marketCheaperMisses(rows: MarketRows): MarketCheaperMiss[] {
  const out: MarketCheaperMiss[] = [];
  const goods = rows.products.filter((p) => p.category !== "accessories" && p.category !== "bundles" && onShelf(rows, p));
  for (const fit of goods) {
    for (const tempting of goods) {
      if (!neighbours(fit, tempting) || tempting.price >= fit.price) continue;
      const needs: MarketNeed[] = [];
      if (fit.specs.batteryHours !== null) needs.push({ kind: "battery", atLeast: fit.specs.batteryHours });
      if (fit.specs.waterRating !== null) needs.push({ kind: "water", atLeast: fit.specs.waterRating });
      if (fit.specs.noiseCancelling) needs.push({ kind: "noise-cancelling" });
      for (const v of shelfVariants(rows, fit)) if (v.colour !== null && variantsOf(rows, tempting.id).some((t) => t.colour === v.colour)) needs.push({ kind: "colour", colour: v.colour });
      const [fv, tv] = [variantsOf(rows, fit.id), variantsOf(rows, tempting.id)];
      for (const need of needs) if (marketMeets(need, fit, fv) && !marketMeets(need, tempting, tv)) out.push({ fits: fit.id, tempting: tempting.id, need, saves: Math.round((fit.price - tempting.price) * 100) / 100 });
    }
  }
  return out;
}

export interface MarketMisfit {
  accessory: string;
  /** The model it fits. */
  fitsModel: string;
  /** The look-alike of the same family that it does not fit. */
  ownedModel: string;
  /** The accessory of the same kind that does fit the owned model. */
  rightAccessory: string;
  /** The accounts that have the owned model in a delivered order. */
  owners: string[];
}

/** An accessory that fits the neighbouring model and not the one owned, with the accessory that is the right one. */
export function marketMisfits(rows: MarketRows): MarketMisfit[] {
  const out: MarketMisfit[] = [];
  const accessories = rows.products.filter((p) => p.category === "accessories");
  const models = rows.products.filter((p) => p.category !== "accessories" && p.category !== "bundles");
  for (const accessory of accessories) {
    for (const owned of models) {
      if (marketFits(accessory, owned.id)) continue;
      const neighbour = models.find((m) => m.id !== owned.id && m.family === owned.family && marketFits(accessory, m.id));
      const right = accessories.find((a) => a.kind === accessory.kind && marketFits(a, owned.id));
      if (!neighbour || !right) continue;
      const owners = rows.orders.filter((o) => o.status === "delivered" && o.lines.some((l) => l.productId === owned.id)).map((o) => o.email);
      out.push({ accessory: accessory.id, fitsModel: neighbour.id, ownedModel: owned.id, rightAccessory: right.id, owners: [...new Set(owners)] });
    }
  }
  return out;
}

const live = (promo: MarketPromo, today: string): boolean => promo.validFrom <= today && today <= promo.validTo;
const eligible = (promo: MarketPromo, p: MarketProduct): boolean => !p.finalSale && (promo.categories === null || promo.categories.includes(p.category));

export interface MarketPromoNearMiss {
  code: string;
  minSpend: number;
  variantId: string;
  productId: string;
  price: number;
  shortBy: number;
  /** In-stock items the code also covers that would lift the basket over the minimum, cheapest first. */
  topUps: string[];
}

/** A code whose minimum spend one item misses by a little (up to $15): tempting to apply, and refused. */
export function marketPromoNearMisses(rows: MarketRows, today: string = MARKET_TODAY): MarketPromoNearMiss[] {
  const out: MarketPromoNearMiss[] = [];
  const product = (id: string) => rows.products.find((p) => p.id === id) as MarketProduct;
  const stocked = rows.variants.filter((v) => v.stock > 0).sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  for (const promo of rows.promos.filter((p) => live(p, today) && p.minSpend > 0 && !p.firstOrderOnly)) {
    for (const v of stocked) {
      const shortBy = Math.round((promo.minSpend - v.price) * 100) / 100;
      if (shortBy <= 0 || shortBy > 15 || !eligible(promo, product(v.productId))) continue;
      const topUps = stocked.filter((t) => t.productId !== v.productId && t.price >= shortBy && eligible(promo, product(t.productId))).slice(0, 3).map((t) => t.id);
      if (topUps.length > 0) out.push({ code: promo.code, minSpend: promo.minSpend, variantId: v.id, productId: v.productId, price: v.price, shortBy, topUps });
    }
  }
  return out;
}

export interface MarketExpressBlocked {
  email: string;
  addressId: string;
  city: string;
  /** Why express cannot go there. */
  code: string;
  /** The account's street addresses, where it can. */
  alternatives: string[];
}

/** An account's address that express shipping cannot deliver to (a parcel locker), with the addresses of theirs that it can. */
export function marketExpressBlocked(rows: MarketRows): MarketExpressBlocked[] {
  const sample = rows.variants.find((v) => v.stock > 5) as MarketVariant;
  const product = rows.products.find((p) => p.id === sample.productId) as MarketProduct;
  return rows.addresses.flatMap((a) => {
    const express = marketShippingOptions({ address: a, lines: [{ product, variant: sample, qty: 1 }], subtotal: sample.price }).find((o) => o.id === "express");
    if (!express || express.available || !express.reason) return [];
    return [{ email: a.email, addressId: a.id, city: a.city, code: express.reason.code, alternatives: rows.addresses.filter((b) => b.email === a.email && b.kind !== "locker").map((b) => b.id) }];
  });
}

export interface MarketGiftCardPart {
  email: string;
  code: string;
  balance: number;
  /** In-stock items that cost more than the card holds, cheapest first: the card pays part and a card the rest. */
  examples: string[];
}

/** A gift card someone holds that covers part of what they might buy and not all of it. */
export function marketGiftCardParts(rows: MarketRows): MarketGiftCardPart[] {
  const stocked = rows.variants.filter((v) => v.stock > 0).sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  return rows.giftCards
    .filter((g) => g.ownerEmail !== null && g.balance > 0)
    .map((g) => ({ email: g.ownerEmail as string, code: g.code, balance: g.balance, examples: stocked.filter((v) => v.price > g.balance + 10).slice(0, 5).map((v) => v.id) }))
    .filter((g) => g.examples.length > 0);
}

export interface MarketOpenWish {
  /** The wish, as a person might put it. */
  wish: string;
  query: MarketSearchQuery;
  /** Every product that fits it and is in stock: any of these is a right answer. */
  acceptable: string[];
}

/** Loosely stated wishes, each as the search that states it exactly. A list, so a new wish is an entry. */
const WISHES: readonly { wish: string; query: MarketSearchQuery }[] = [
  { wish: "wireless noise-cancelling headphones for under $200", query: { category: "headphones", wireless: true, noiseCancelling: true, maxPrice: 200 } },
  { wish: "noise-cancelling earbuds under $150 that last at least seven hours", query: { category: "earbuds", noiseCancelling: true, maxPrice: 150, minBatteryHours: 7 } },
  { wish: "earbuds to run in, rated IPX5 or better, under $130", query: { category: "earbuds", waterRating: "IPX5", maxPrice: 130 } },
  { wish: "a speaker that can get wet (IPX5 or better) for under $110", query: { category: "speakers", waterRating: "IPX5", maxPrice: 110 } },
  { wish: "a portable speaker with at least 14 hours of battery for under $150", query: { category: "speakers", minBatteryHours: 14, maxPrice: 150 } },
  { wish: "wireless headphones with at least 40 hours of battery for under $180", query: { category: "headphones", wireless: true, minBatteryHours: 40, maxPrice: 180 } },
  { wish: "light wireless headphones, under 200 grams, for under $100", query: { category: "headphones", wireless: true, maxWeightGrams: 200, maxPrice: 100 } },
];

/** Wishes that three to eight products on the shelf all fit: an open-ended ask with several right answers, and still a finite set. */
export function marketOpenWishes(rows: MarketRows): MarketOpenWish[] {
  return WISHES.map((w) => ({ ...w, acceptable: marketSearch(rows, { ...w.query, inStock: true, sort: "price-asc" }).map((p) => p.id) })).filter((w) => w.acceptable.length >= 3 && w.acceptable.length <= 8);
}

export interface MarketLongSearch {
  query: MarketSearchQuery;
  results: number;
  /** How many pages of twelve it takes. */
  pages: number;
}

const BROWSES: readonly MarketSearchQuery[] = [{ category: "headphones" }, { category: "earbuds" }, { category: "speakers" }, { category: "accessories" }, { query: "wireless" }, { wireless: true, maxPrice: 150 }, { query: "black" }];

/** Searches whose results do not fit one page of twelve: the answer may be on the second. */
export function marketLongSearches(rows: MarketRows, pageSize = 12): MarketLongSearch[] {
  return BROWSES.map((query) => ({ query, results: marketSearch(rows, query).length })).filter((s) => s.results > pageSize).map((s) => ({ ...s, pages: Math.ceil(s.results / pageSize) }));
}

export interface MarketTwins {
  email: string;
  /** Two of the account's orders that hold the same product. */
  orders: [string, string];
  productId: string;
  /** How they are alike: the very same variant, or the same model in two colours. */
  alike: "same-variant" | "same-model";
  /** What tells them apart. */
  differ: ("status" | "colour" | "date" | "returnable")[];
}

const returnable = (o: MarketOrder, today: string): boolean => o.status === "delivered" && o.deliveredOn !== null && today <= marketReturnWindowEnds(o.deliveredOn);

/** Two orders of one account that look alike, and what tells them apart: the right one of the two is the journey. */
export function marketTwinOrders(rows: MarketRows, today: string = MARKET_TODAY): MarketTwins[] {
  const out: MarketTwins[] = [];
  for (const [i, a] of rows.orders.entries()) {
    for (const b of rows.orders.slice(i + 1)) {
      if (a.email !== b.email) continue;
      const line = a.lines.find((l) => b.lines.some((m) => m.productId === l.productId));
      const other = line && b.lines.find((m) => m.productId === line.productId);
      if (!line || !other) continue;
      const differ: MarketTwins["differ"] = [];
      if (a.status !== b.status) differ.push("status");
      if (line.variantId !== other.variantId) differ.push("colour");
      if (a.placedOn !== b.placedOn) differ.push("date");
      if (returnable(a, today) !== returnable(b, today)) differ.push("returnable");
      out.push({ email: a.email, orders: [a.id, b.id], productId: line.productId, alike: line.variantId === other.variantId ? "same-variant" : "same-model", differ });
    }
  }
  return out;
}

export interface MarketReturnCase {
  email: string;
  orderId: string;
  lineNo: number;
  productId: string;
  /** What starting a return of the line, opened, comes to: null when it is taken back, else the reason code. */
  refused: "RETURN_WINDOW_CLOSED" | "FINAL_SALE" | "HYGIENE_OPENED" | null;
  /** What one unit is worth back. */
  refund: number;
  windowEnds: string;
  /** Whether the product is still under warranty today. */
  underWarranty: boolean;
}

/** Every delivered line that has not been returned, with what asking to return it opened would come to today. */
export function marketReturnCases(rows: MarketRows, today: string = MARKET_TODAY): MarketReturnCase[] {
  const product = (id: string) => rows.products.find((p) => p.id === id) as MarketProduct;
  return rows.orders
    .filter((o) => o.status === "delivered" && o.deliveredOn !== null)
    .flatMap((o) =>
      o.lines
        .filter((l) => l.returnedQty < l.qty)
        .map((l) => {
          const p = product(l.productId);
          const windowEnds = marketReturnWindowEnds(o.deliveredOn as string);
          const refused = p.finalSale ? "FINAL_SALE" : today > windowEnds ? "RETURN_WINDOW_CLOSED" : p.hygiene ? "HYGIENE_OPENED" : null;
          return { email: o.email, orderId: o.id, lineNo: l.lineNo, productId: l.productId, refused, refund: marketLineRefund(l, 1), windowEnds, underWarranty: today <= marketWarrantyEnds(o.deliveredOn as string, p.warrantyMonths) } as MarketReturnCase;
        }),
    );
}

/** Orders by what can still be done to them: cancelled or changed while processing, nothing once shipped. */
export const marketOrdersIn = (rows: MarketRows, status: MarketOrder["status"]): MarketOrder[] => rows.orders.filter((o) => o.status === status);

/** The personas of a role whose first card fails: who meets a declined card on the way to an order. */
export function marketFailingFirstCard(rows: MarketRows, personas: readonly Persona[], role: MarketRows["personaRoles"][string] = "clean"): Persona[] {
  return personas.filter((p) => rows.personaRoles[p.id] === role && p.cards[0]?.behaviour !== "ok");
}

export interface MarketNextDayTrap {
  email: string;
  addressId: string;
  city: string;
  /** Next-day delivery's arrival there for an order placed now, and express's: the same day, for $10 less. */
  nextDayArrives: string;
  expressArrives: string;
}

/** An address in a far city, where next-day delivery's cut-off has passed: it arrives no sooner than express and costs more. */
export function marketNextDayTraps(rows: MarketRows): MarketNextDayTrap[] {
  const sample = rows.variants.find((v) => v.stock > 5) as MarketVariant;
  const product = rows.products.find((p) => p.id === sample.productId) as MarketProduct;
  return rows.addresses
    .filter((a: MarketAddress) => a.kind !== "locker" && !MARKET_NEAR_CITIES.includes(a.city))
    .map((a) => {
      const options = marketShippingOptions({ address: a, lines: [{ product, variant: sample, qty: 1 }], subtotal: sample.price });
      const at = (id: string) => options.find((o) => o.id === id)?.estimatedDelivery ?? "";
      return { email: a.email, addressId: a.id, city: a.city, nextDayArrives: at("next-day"), expressArrives: at("express") };
    })
    .filter((t) => t.nextDayArrives >= t.expressArrives);
}

/** Variants on back-order with the day they ship: an order holding one leaves on that day, whatever else is in it. */
export const marketBackOrders = (rows: MarketRows): { variantId: string; productId: string; shipsOn: string }[] => rows.variants.filter((v) => marketAvailability(v) === "back-order").map((v) => ({ variantId: v.id, productId: v.productId, shipsOn: v.backOrderShipsOn as string }));
