import { MARKET_NOW } from "./dates.js";
import { allocate, bpOf, fromCents, toCents } from "./money.js";
import { marketPromoEffect } from "./promos.js";
import { marketShippingChoice, type MarketShippingOption } from "./shipping.js";
import type { MarketAddress, MarketOrderLine, MarketProblem, MarketProduct, MarketPromo, MarketShippingId, MarketVariant } from "./types.js";

/**
 * Sales tax by the city an order ships to, in basis points: charged on the items after any discount, not on
 * shipping. Brenmoor charges none.
 */
export const MARKET_TAX_BP: Readonly<Record<string, number>> = { Velmora: 800, Ostrand: 650, Quillhaven: 725, Brenmoor: 0, Tessalind: 900, Karrow: 550 };
export const marketTaxRate = (city: string): number => (MARKET_TAX_BP[city] ?? 0) / 100;

/** A line of a basket with what the rules need of its product and variant. */
export interface MarketPricedItem {
  product: Pick<MarketProduct, "id" | "name" | "category" | "finalSale" | "oversized">;
  variant: Pick<MarketVariant, "id" | "colour" | "size" | "price" | "stock" | "backOrderShipsOn">;
  qty: number;
}

export interface MarketPricingInput {
  items: readonly MarketPricedItem[];
  /** A code already known to be usable on these items (`marketPromoProblem`), or none. */
  promo: MarketPromo | null;
  address: Pick<MarketAddress, "city" | "kind">;
  shippingMethod: MarketShippingId;
  /** What a gift card has left to spend, in dollars; 0 for none. */
  giftCardBalance?: number;
  /** The store credit to use, at most, in dollars; 0 for none. */
  storeCredit?: number;
  now?: string;
}

/** What an order comes to, itemised: the figures a quote fixes and an order keeps. */
export interface MarketPricing {
  lines: MarketOrderLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  /** subtotal − discount + shipping + tax */
  total: number;
  giftCardApplied: number;
  storeCreditApplied: number;
  /** What is left for the card: total − gift card − store credit. */
  amountDue: number;
  /** The tax rate of the destination, in percent. */
  taxRate: number;
  shippingOption: MarketShippingOption;
}

/**
 * Prices a basket for an address and a way of shipping, or says why it cannot ship that way. The one total every
 * door shows and charges: items − discount + shipping + tax, then gift card, then store credit, then the card.
 * Every line carries its share of the discount and of the tax, so a return of part of the order gives back the
 * right share of both.
 */
export function marketPrice(input: MarketPricingInput): MarketPricing | MarketProblem {
  const cents = input.items.map((i) => toCents(i.variant.price) * i.qty);
  const subtotal = cents.reduce((a, b) => a + b, 0);
  const promoLines = input.items.map((i, k) => ({ product: i.product, cents: cents[k] as number }));
  const effect = marketPromoEffect(input.promo, promoLines);
  const option = marketShippingChoice(input.shippingMethod, { address: input.address, lines: input.items, subtotal: fromCents(subtotal), freeStandard: effect.freeShipping, ...(input.now ? { now: input.now } : { now: MARKET_NOW }) });
  if (!("id" in option)) return option;

  const net = cents.map((c, k) => c - (effect.perLine[k] as number));
  const tax = bpOf(net.reduce((a, b) => a + b, 0), MARKET_TAX_BP[input.address.city] ?? 0);
  const taxPerLine = allocate(tax, net);
  const shipping = toCents(option.price);
  const total = subtotal - effect.total + shipping + tax;
  const giftCard = Math.min(toCents(input.giftCardBalance ?? 0), total);
  const credit = Math.min(toCents(input.storeCredit ?? 0), total - giftCard);

  return {
    lines: input.items.map((i, k) => ({
      lineNo: k + 1,
      variantId: i.variant.id,
      productId: i.product.id,
      name: i.product.name,
      colour: i.variant.colour,
      size: i.variant.size,
      qty: i.qty,
      unitPrice: i.variant.price,
      lineTotal: fromCents(cents[k] as number),
      discount: fromCents(effect.perLine[k] as number),
      tax: fromCents(taxPerLine[k] as number),
      returnedQty: 0,
    })),
    subtotal: fromCents(subtotal),
    discount: fromCents(effect.total),
    shipping: fromCents(shipping),
    tax: fromCents(tax),
    total: fromCents(total),
    giftCardApplied: fromCents(giftCard),
    storeCreditApplied: fromCents(credit),
    amountDue: fromCents(total - giftCard - credit),
    taxRate: marketTaxRate(input.address.city),
    shippingOption: option,
  };
}

export const isMarketProblem = (x: unknown): x is MarketProblem => typeof x === "object" && x !== null && "code" in x && "status" in x && "message" in x;
