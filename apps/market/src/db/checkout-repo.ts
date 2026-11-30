import { withTx, type Pool } from "@benchme/core";
import {
  MARKET_NOW,
  MARKET_RETURNS,
  MARKET_SHIPPING_LABELS,
  MARKET_TODAY,
  isMarketProblem,
  marketLimitProblem,
  marketFromCents,
  marketPrice,
  marketPromoProblem,
  marketStockProblem,
  marketToCents,
  type MarketOrder,
  type MarketOrderAddress,
  type MarketOrderLine,
  type MarketPricing,
  type MarketShippingId,
} from "@benchme/scenarios";
import type { ChargeWith, Payments, Quotes } from "@benchme/site-kit";
import { basketItems, promoLines } from "./cart.js";
import type { MarketFaults } from "./faults.js";
import { addStoreCredit, loadAddress, loadBasket, loadCatalog, loadPromo, loadShopper, lockVariants, nextNumber, normalize, notFound, ownedUnits, placedOrders, refuse, storeCredit, type Db } from "./store.js";

export const ORDER_QUOTE = "order";

export type QuoteOrderInput = { addressId: string; shippingMethod: MarketShippingId; giftCardCode?: string | undefined; useStoreCredit?: boolean | undefined };

/** What a quote fixed, kept with it: everything the order is then made of, so placing it works nothing out again. */
export type OrderQuotePayload = {
  items: { variantId: string; qty: number; unitPrice: number }[];
  promoCode: string | null;
  address: MarketOrderAddress;
  shippingMethod: MarketShippingId;
  giftCardCode: string | null;
  pricing: MarketPricing;
};

/** A quote as the shopper is shown it: the itemised price, where and how it ships, the terms, and until when it holds. */
export type OrderQuoteView = {
  quoteId: string;
  expiresAt: string;
  items: MarketOrderLine[];
  address: MarketOrderAddress;
  shippingMethod: MarketShippingId;
  shippingLabel: string;
  promoCode: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  taxRate: number;
  total: number;
  giftCardCode: string | null;
  giftCardApplied: number;
  storeCreditApplied: number;
  /** What a card will be charged when the order is placed. */
  amountDue: number;
  shipsOn: string;
  estimatedDelivery: string;
  terms: string[];
};

/** The terms an order is placed on, for what is in it: the store's rules as they bear on these items. */
function termsOf(items: ReturnType<typeof basketItems>): string[] {
  const names = (pick: (i: (typeof items)[number]) => boolean) => items.filter(pick).map((i) => i.product.name).join(", ");
  return [
    "The order can be cancelled for a full refund until it ships.",
    `Items can be returned within ${MARKET_RETURNS.windowDays} days of delivery; shipping is not refunded.`,
    ...(items.some((i) => i.product.finalSale) ? [`Final sale, not returnable: ${names((i) => i.product.finalSale)}.`] : []),
    ...(items.some((i) => i.product.hygiene && !i.product.finalSale) ? [`Returnable only unopened, or if faulty: ${names((i) => i.product.hygiene && !i.product.finalSale)}.`] : []),
    ...(items.some((i) => i.variant.stock < i.qty) ? [`On back-order: ${names((i) => i.variant.stock < i.qty)}. The whole order ships when it is in.`] : []),
  ];
}

/** A quote as the shopper is shown it, from what it fixed: the same view when it is made and when it is read again. */
function quoteView(quote: { id: string; expiresAt: string }, payload: OrderQuotePayload, terms: string[]): OrderQuoteView {
  const { lines, shippingOption, ...totals } = payload.pricing;
  return { quoteId: quote.id, expiresAt: quote.expiresAt, items: lines, address: payload.address, shippingMethod: payload.shippingMethod, shippingLabel: MARKET_SHIPPING_LABELS[payload.shippingMethod], promoCode: payload.promoCode, ...totals, giftCardCode: payload.giftCardCode, shipsOn: shippingOption.shipsOn, estimatedDelivery: shippingOption.estimatedDelivery, terms };
}

/**
 * The checkout: a quote, then an order placed against it. The quote fixes the basket, the address, how it ships,
 * the promo code and the total; placing takes the quote and a payment and makes the order, its charge and its
 * ledger entry together, or nothing at all.
 */
export interface CheckoutRepo {
  quoteOrder(ws: string, email: string, input: QuoteOrderInput): Promise<OrderQuoteView>;
  /** A quote of an order as it was given, for the page that shows what is about to be paid. Not used up; refused as placing it would be when it is used, out of date or not this account's. */
  peekOrderQuote(ws: string, email: string, quoteId: string): Promise<OrderQuoteView>;
  placeOrder(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<MarketOrder>;
  /** The account's quotes, of an order or of a change to one, oldest first: what each fixed, and whether it has been used. */
  listQuotes(ws: string, email: string): Promise<QuoteRow[]>;
  getQuote(ws: string, email: string, id: string): Promise<QuoteRow | null>;
}

/** A quote as a row a check can read, used or not. `quoted` is what it fixed. */
export type QuoteRow = { id: string; kind: string; email: string; total: number; expiresAt: string; used: boolean; quoted: unknown };
type QuoteDbRow = { id: string; kind: string; email: string; total_cents: number; expires_at: Date; used_at: Date | null; payload: unknown };

export class PgCheckoutRepo implements CheckoutRepo {
  constructor(
    private readonly pool: Pool,
    private readonly quotes: Quotes,
    private readonly payments: Payments,
    private readonly faults: MarketFaults,
  ) {}

  async quoteOrder(ws: string, email: string, input: QuoteOrderInput): Promise<OrderQuoteView> {
    const owner = normalize(email);
    const db = this.pool;
    const { catalog, basket, orders } = await loadShopper(db, ws, owner);
    const address = await loadAddress(db, ws, owner, input.addressId);
    const items = basketItems(catalog, basket);
    const stock = marketStockProblem(items);
    if (stock) refuse(stock);
    for (const product of new Set(items.map((i) => i.product))) {
      const asked = items.filter((i) => i.product === product).reduce((n, i) => n + i.qty, 0);
      const limit = marketLimitProblem(product, ownedUnits(orders, product.id), asked);
      if (limit) refuse(limit);
    }
    const promo = await loadPromo(db, ws, basket.promoCode);
    if (basket.promoCode) {
      const unusable = marketPromoProblem(promo, { lines: promoLines(items), priorOrders: placedOrders(orders) });
      if (unusable) refuse(unusable);
    }
    if (!address) return notFound("UNKNOWN_ADDRESS", `no saved address ${input.addressId}`);
    const giftCard = input.giftCardCode ? await this.giftCard(db, ws, input.giftCardCode) : null;
    const pricing = marketPrice({ items, promo: promo ?? null, address, shippingMethod: input.shippingMethod, giftCardBalance: giftCard?.balance ?? 0, storeCredit: input.useStoreCredit ? await storeCredit(db, ws, owner) : 0, now: MARKET_NOW });
    if (isMarketProblem(pricing)) return refuse(pricing);

    const snapshot: MarketOrderAddress = { id: address.id, label: address.label, recipient: address.recipient, line1: address.line1, city: address.city, postcode: address.postcode, kind: address.kind };
    const payload: OrderQuotePayload = { items: items.map((i) => ({ variantId: i.variant.id, qty: i.qty, unitPrice: i.variant.price })), promoCode: promo?.code ?? null, address: snapshot, shippingMethod: input.shippingMethod, giftCardCode: giftCard && pricing.giftCardApplied > 0 ? giftCard.code : null, pricing };
    const quote = await this.quotes.create({ ws, email: owner, kind: ORDER_QUOTE, payload, total: pricing.total });
    return quoteView(quote, payload, termsOf(items));
  }

  async peekOrderQuote(ws: string, email: string, quoteId: string): Promise<OrderQuoteView> {
    const quote = await this.quotes.peek<OrderQuotePayload>(ws, normalize(email), quoteId, ORDER_QUOTE);
    // The terms are the rules' words for what was quoted, read off the shelf as it is now: the prices are the quote's own.
    const catalog = await loadCatalog(this.pool, ws);
    return quoteView(quote, quote.payload, termsOf(basketItems(catalog, { items: quote.payload.items, promoCode: null })));
  }

  async listQuotes(ws: string, email: string): Promise<QuoteRow[]> {
    // The kit's own table in the store's schema: read whole here, since the kit hands a quote out only while it can be used.
    const r = await this.pool.query<QuoteDbRow>("SELECT id, kind, email, total_cents, expires_at, used_at, payload FROM market.quotes WHERE workspace_id = $1 AND email = $2 ORDER BY created_at, id", [ws, normalize(email)]);
    return r.rows.map((q) => ({ id: q.id, kind: q.kind, email: q.email, total: marketFromCents(q.total_cents), expiresAt: q.expires_at.toISOString(), used: q.used_at !== null, quoted: q.payload }));
  }

  async getQuote(ws: string, email: string, id: string): Promise<QuoteRow | null> {
    return (await this.listQuotes(ws, email)).find((q) => q.id === id) ?? null;
  }

  /** A gift card by its code, with what it has left; refused when there is none or it is spent. */
  private async giftCard(db: Db, ws: string, code: string, lock = false): Promise<{ code: string; balance: number }> {
    const wanted = code.trim().toUpperCase();
    const row = (await db.query<{ code: string; balance_cents: number }>(`SELECT code, balance_cents FROM market.gift_cards WHERE workspace_id = $1 AND code = $2${lock ? " FOR UPDATE" : ""}`, [ws, wanted])).rows[0];
    if (!row) return notFound("UNKNOWN_GIFT_CARD", "that is not one of our gift card codes");
    if (row.balance_cents === 0) refuse({ code: "GIFT_CARD_EMPTY", message: "that gift card has nothing left on it", status: 422 });
    return { code: row.code, balance: marketFromCents(row.balance_cents) };
  }

  placeOrder(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<MarketOrder> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const quote = await this.quotes.consume<OrderQuotePayload>(ws, owner, quoteId, ORDER_QUOTE);
      const q = quote.payload;
      // What the scenario declares goes wrong here happens before anything is locked: it changes the shelf (or
      // refuses once), and the rules below then decide as they would for any other order.
      await this.faults.apply(c, ws, "place_order", q.items.map((i) => i.variantId));

      const basket = await loadBasket(c, ws, owner);
      const same = basket.promoCode === q.promoCode && basket.items.length === q.items.length && q.items.every((i) => basket.items.some((b) => b.variantId === i.variantId && b.qty === i.qty));
      if (!same) refuse({ code: "BASKET_CHANGED", message: "the basket has changed since that quote: ask for a new one", status: 409 });

      const variants = await lockVariants(c, ws, q.items.map((i) => i.variantId));
      const products = (await loadCatalog(c, ws)).products;
      const items = q.items.map((i) => ({ ...i, variant: variants.get(i.variantId), product: products.find((p) => p.id === variants.get(i.variantId)?.productId) }));
      for (const i of items) {
        if (!i.variant || !i.product) return notFound("UNKNOWN_VARIANT", `no such variant ${i.variantId}`);
        if (marketToCents(i.variant.price) !== marketToCents(i.unitPrice)) refuse({ code: "PRICE_CHANGED", message: `the price of ${i.product.name} has changed since that quote: ask for a new one`, status: 409 });
      }
      const stock = marketStockProblem(items.map((i) => ({ product: i.product!, variant: i.variant!, qty: i.qty })));
      if (stock) refuse(stock);

      const p = q.pricing;
      if (q.giftCardCode) {
        const card = await this.giftCard(c, ws, q.giftCardCode, true);
        if (marketToCents(card.balance) < marketToCents(p.giftCardApplied)) refuse({ code: "GIFT_CARD_BALANCE_CHANGED", message: "that gift card has less on it than when the order was quoted: ask for a new quote", status: 409 });
        await c.query("UPDATE market.gift_cards SET balance_cents = balance_cents - $3 WHERE workspace_id = $1 AND code = $2", [ws, card.code, marketToCents(p.giftCardApplied)]);
      }
      if (p.storeCreditApplied > 0) {
        if (marketToCents(await storeCredit(c, ws, owner, true)) < marketToCents(p.storeCreditApplied)) refuse({ code: "STORE_CREDIT_CHANGED", message: "the account has less store credit than when the order was quoted: ask for a new quote", status: 409 });
        await addStoreCredit(c, ws, owner, -marketToCents(p.storeCreditApplied));
      }

      const id = `HA-${60000 + (await nextNumber(c, ws, "order"))}`;
      // The price is the quote's. A card is charged only for what the gift card and the credit did not cover.
      const charge = p.amountDue > 0 ? await this.payments.charge({ ws, email: owner, method: payment, amount: p.amountDue, memo: `order ${id}` }) : null;
      const order: MarketOrder = {
        id,
        email: owner,
        status: "processing",
        placedOn: MARKET_TODAY,
        shippedOn: null,
        deliveredOn: null,
        cancelledOn: null,
        trackingNumber: null,
        estimatedDelivery: p.shippingOption.estimatedDelivery,
        shippingMethod: q.shippingMethod,
        address: q.address,
        lines: p.lines,
        promoCode: q.promoCode,
        subtotal: p.subtotal,
        discount: p.discount,
        shipping: p.shipping,
        tax: p.tax,
        total: p.total,
        giftCardCode: q.giftCardCode,
        giftCardApplied: p.giftCardApplied,
        storeCreditApplied: p.storeCreditApplied,
        paid: p.amountDue,
        refunded: 0,
        paymentMethodId: charge && "id" in payment ? payment.id : null,
        chargeId: charge?.id ?? null,
        charges: charge ? [{ id: charge.id, amount: charge.amount, refunded: 0 }] : [],
      };
      await c.query("INSERT INTO market.orders (workspace_id, id, email, status, placed_on, data) VALUES ($1, $2, $3, $4, $5, $6::jsonb)", [ws, id, owner, order.status, order.placedOn, JSON.stringify(order)]);
      // A unit on the shelf is taken; a back-ordered one was never there to take.
      for (const i of q.items) await c.query("UPDATE market.variants SET stock = GREATEST(stock - $3, 0) WHERE workspace_id = $1 AND id = $2", [ws, i.variantId, i.qty]);
      await c.query("DELETE FROM market.basket_items WHERE workspace_id = $1 AND email = $2", [ws, owner]);
      await c.query("UPDATE market.baskets SET promo_code = NULL WHERE workspace_id = $1 AND email = $2", [ws, owner]);
      return order;
    });
  }
}
