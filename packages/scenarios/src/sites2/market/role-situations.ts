import type { Persona } from "../../cuj-v2/personas.js";
import { MARKET_TODAY } from "./dates.js";
import { marketLineRefund, marketReturnWindowEnds, marketWarrantyEnds } from "./returns.js";
import { marketAvailability } from "./search.js";
import { MARKET_NEAR_CITIES, marketShippingOptions } from "./shipping.js";
import type { MarketAddress, MarketOrder, MarketProduct, MarketRows, MarketVariant } from "./types.js";

/**
 * Finders over what the personas' roles and the seed's shelf give: two orders that look alike, what a return of
 * each delivered line would come to, who meets a failing card, where next-day delivery is no faster than express,
 * what is on back-order, and where a bundle is not the cheaper way to buy. Pure functions over the rows, as
 * ./situations.ts.
 */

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

export interface MarketBundleCase {
  bundle: string;
  price: number;
  /** What its parts cost bought one by one today. */
  apart: number;
  /** Whether the bundle is the cheaper way to buy them today: not when a part is on sale for more than the bundle saves. */
  bundleIsCheaper: boolean;
}

/** Each bundle against its parts at today's prices. A bundle's price does not follow a part's sale, so some days the parts are cheaper. */
export function marketBundleCases(rows: MarketRows): MarketBundleCase[] {
  const price = (id: string) => rows.products.find((p) => p.id === id)?.price ?? 0;
  return rows.products
    .filter((p) => p.category === "bundles")
    .map((p) => {
      const apart = Math.round(p.includes.reduce((sum, i) => sum + price(i.productId) * i.qty, 0) * 100) / 100;
      return { bundle: p.id, price: p.price, apart, bundleIsCheaper: p.price < apart };
    });
}
