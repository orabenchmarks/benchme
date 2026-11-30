import { MARKET_NOW } from "./dates.js";
import { fromCents, problem, toCents } from "./money.js";
import { isMarketProblem, marketPrice, type MarketPricedItem, type MarketPricing } from "./pricing.js";
import { marketPurchasable } from "./search.js";
import type { MarketAddress, MarketOrder, MarketOrderCharge, MarketProblem, MarketProduct, MarketPromo, MarketShippingId, MarketVariant } from "./types.js";

/** The most units of one variant a basket line may hold. */
export const MARKET_MAX_QTY = 10;
/** The most different lines a basket may hold. */
export const MARKET_MAX_LINES = 20;

/**
 * Why a basket line cannot be what is asked for, or null. `qty` is what the line would hold; `owned` is how many
 * units of the product the account already has, in orders that were not cancelled and in the basket's other lines:
 * what a per-customer limit counts.
 */
export function marketBasketProblem(input: { product: Pick<MarketProduct, "name" | "limitPerCustomer">; variant: Pick<MarketVariant, "stock" | "backOrderShipsOn">; qty: number; owned: number }): MarketProblem | null {
  const { product, variant, qty, owned } = input;
  if (!Number.isInteger(qty) || qty < 1 || qty > MARKET_MAX_QTY) return problem("BAD_QUANTITY", `a quantity is 1 to ${MARKET_MAX_QTY}`);
  if (!marketPurchasable(variant)) return problem("OUT_OF_STOCK", `${product.name} is out of stock in that option`, 409);
  if (variant.backOrderShipsOn === null && qty > variant.stock) return problem("INSUFFICIENT_STOCK", `only ${variant.stock} of ${product.name} left in that option`, 409);
  return marketLimitProblem(product, owned, qty);
}

/** A product in short supply is limited per customer, over everything the account already has of it and what it now asks for. */
export function marketLimitProblem(product: Pick<MarketProduct, "name" | "limitPerCustomer">, owned: number, qty: number): MarketProblem | null {
  if (product.limitPerCustomer === null || owned + qty <= product.limitPerCustomer) return null;
  const left = Math.max(0, product.limitPerCustomer - owned);
  return problem("LIMIT_PER_CUSTOMER", `${product.name} is limited to ${product.limitPerCustomer} per customer${owned > 0 ? `, and this account already has ${owned}` : ""}: ${left === 0 ? "no more can be ordered" : `at most ${left} more`}`, 409);
}

/** Why an order of these items cannot be placed as it stands: an empty basket, or a line the shelf no longer covers. */
export function marketStockProblem(items: readonly Pick<MarketPricedItem, "product" | "variant" | "qty">[]): MarketProblem | null {
  if (items.length === 0) return problem("EMPTY_BASKET", "the basket is empty");
  for (const i of items) {
    if (!marketPurchasable(i.variant)) return problem("OUT_OF_STOCK", `${i.product.name} is out of stock in that option`, 409);
    if (i.variant.backOrderShipsOn === null && i.qty > i.variant.stock) return problem("INSUFFICIENT_STOCK", `only ${i.variant.stock} of ${i.product.name} left in that option`, 409);
  }
  return null;
}

/** An order can be cancelled, or changed, only while it is processing: once it has shipped it is the carrier's. */
export function marketOpenProblem(order: Pick<MarketOrder, "id" | "status">, doing: "cancelled" | "changed"): MarketProblem | null {
  if (order.status === "processing") return null;
  if (order.status === "cancelled") return problem("ORDER_CANCELLED", `order ${order.id} is already cancelled`, 409);
  return problem("ORDER_ALREADY_SHIPPED", `order ${order.id} has ${order.status === "delivered" ? "been delivered" : "shipped"} and can no longer be ${doing}${order.status === "delivered" ? ": a delivered order can be returned instead" : ""}`, 409);
}
export const marketCancelProblem = (order: Pick<MarketOrder, "id" | "status">): MarketProblem | null => marketOpenProblem(order, "cancelled");

/** Where money goes back to: each card charge up to what is left on it, oldest first, and whatever the cards cannot take as store credit. */
export interface MarketMoneyBack {
  toCharges: { chargeId: string; amount: number }[];
  toCard: number;
  toStoreCredit: number;
  toGiftCard: number;
}

/** Shares `amount` dollars back over an order's card charges; what they cannot take (the part a gift card or credit paid) goes to store credit. */
export function marketRefundToCard(charges: readonly MarketOrderCharge[], amount: number): Pick<MarketMoneyBack, "toCharges" | "toCard" | "toStoreCredit"> {
  let left = toCents(amount);
  const toCharges: MarketMoneyBack["toCharges"] = [];
  for (const c of charges) {
    const take = Math.min(left, toCents(c.amount) - toCents(c.refunded));
    if (take > 0) toCharges.push({ chargeId: c.id, amount: fromCents(take) });
    left -= Math.max(take, 0);
  }
  const toCard = toCents(amount) - left;
  return { toCharges, toCard: fromCents(toCard), toStoreCredit: fromCents(left) };
}

/** A cancelled order is refunded in full, each part to where it came from: the card, the gift card, the store credit. */
export function marketCancelRefund(order: Pick<MarketOrder, "charges" | "giftCardApplied" | "storeCreditApplied">): MarketMoneyBack {
  const paid = order.charges.reduce((sum, c) => sum + toCents(c.amount) - toCents(c.refunded), 0);
  return { ...marketRefundToCard(order.charges, fromCents(paid)), toStoreCredit: order.storeCreditApplied, toGiftCard: order.giftCardApplied };
}

/** What can be changed on an order that has not shipped: where it goes, how it ships, and a line's colour or size. */
export interface MarketOrderChange {
  addressId?: string | undefined;
  shippingMethod?: MarketShippingId | undefined;
  /** A line swapped for another variant of the same product. */
  swaps?: { lineNo: number; variantId: string }[] | undefined;
}

export interface MarketChangeContext {
  /** The address asked for, when one is: null when the account has no such address. */
  address: MarketAddress | null | undefined;
  product: (productId: string) => MarketProduct | undefined;
  variant: (variantId: string) => MarketVariant | undefined;
  /** The order's promo code as the store holds it, when it has one. */
  promo: MarketPromo | null;
  now?: string;
}

/** A changed order, priced: what it now comes to and what the difference is. */
export interface MarketChangeQuote {
  pricing: MarketPricing;
  address: MarketAddress | null;
  shippingMethod: MarketShippingId;
  /** The new total less the old: more than 0 is owed, less is given back. */
  difference: number;
}

/**
 * An order with a change applied, priced by the same rules as a new one, or why it cannot be. The promo the order
 * was placed with stays on it; the gift card and credit it used stay used. Nothing here writes: a quote fixes the
 * figures, and the change is made against the quote.
 */
export function marketChangeQuote(order: MarketOrder, change: MarketOrderChange, ctx: MarketChangeContext): MarketChangeQuote | MarketProblem {
  const open = marketOpenProblem(order, "changed");
  if (open) return open;
  const swaps = change.swaps ?? [];
  if (change.addressId === undefined && change.shippingMethod === undefined && swaps.length === 0) return problem("NO_CHANGE", "say what to change: the address, the shipping method, or a line's variant");
  if (change.addressId !== undefined && !ctx.address) return problem("UNKNOWN_ADDRESS", `no saved address ${change.addressId}`, 404);

  const items: MarketPricedItem[] = [];
  for (const line of order.lines) {
    const swap = swaps.find((s) => s.lineNo === line.lineNo);
    const variant = ctx.variant(swap?.variantId ?? line.variantId);
    const product = ctx.product(line.productId);
    if (!variant || !product) return problem("UNKNOWN_VARIANT", `no such variant ${swap?.variantId ?? line.variantId}`, 404);
    if (swap) {
      if (variant.productId !== line.productId) return problem("DIFFERENT_PRODUCT", `line ${line.lineNo} can be swapped for another colour or size of ${line.name}, not for another product`);
      if (variant.id === line.variantId) return problem("NO_CHANGE", `line ${line.lineNo} is already that variant`);
      if (!marketPurchasable(variant) || (variant.backOrderShipsOn === null && variant.stock < line.qty)) return problem("OUT_OF_STOCK", `${line.name} is out of stock in that option`, 409);
    }
    // A line kept as it is was already taken from the shelf: it is priced as bought, whatever the shelf holds now.
    items.push({ product, variant: swap ? variant : { ...variant, price: line.unitPrice, stock: Math.max(variant.stock, line.qty) }, qty: line.qty });
  }
  for (const s of swaps) if (!order.lines.some((l) => l.lineNo === s.lineNo)) return problem("NOT_IN_ORDER", `order ${order.id} has no line ${s.lineNo}`, 404);

  const address = ctx.address ?? null;
  const shippingMethod = change.shippingMethod ?? order.shippingMethod;
  const pricing = marketPrice({ items, promo: ctx.promo, address: address ?? order.address, shippingMethod, now: ctx.now ?? MARKET_NOW });
  if (isMarketProblem(pricing)) return pricing;
  return { pricing, address, shippingMethod, difference: fromCents(toCents(pricing.total) - toCents(order.total)) };
}

/** How a change's difference is settled: more is charged to a card; less goes back to the order's charges, then to store credit. */
export function marketChangeSettlement(order: Pick<MarketOrder, "charges">, difference: number): { toCharge: number } & Pick<MarketMoneyBack, "toCharges" | "toCard" | "toStoreCredit"> {
  if (difference >= 0) return { toCharge: difference, toCharges: [], toCard: 0, toStoreCredit: 0 };
  return { toCharge: 0, ...marketRefundToCard(order.charges, -difference) };
}
