import { withTx, type Pool } from "@benchme/core";
import {
  MARKET_NOW,
  MARKET_SHIPPING_LABELS,
  MARKET_TODAY,
  isMarketProblem,
  marketCancelProblem,
  marketCancelRefund,
  marketChangeQuote,
  marketChangeSettlement,
  marketOpenProblem,
  marketToCents,
  type MarketMoneyBack,
  type MarketOrder,
  type MarketOrderAddress,
  type MarketOrderChange,
  type MarketOrderLine,
  type MarketOrderStatus,
  type MarketPricing,
  type MarketShippingId,
} from "@benchme/scenarios";
import type { ChargeWith, Payments, Quotes } from "@benchme/site-kit";
import { addStoreCredit, loadAddress, loadCatalog, loadOrder, loadOrders, loadPromo, lockVariants, normalize, notFound, refuse, saveOrder, type Db } from "./store.js";

export const CHANGE_QUOTE = "order-change";

type ChangeQuotePayload = { orderId: string; baseTotal: number; change: MarketOrderChange; address: MarketOrderAddress; shippingMethod: MarketShippingId; pricing: MarketPricing; difference: number };

/** What a change to an order would come to, before it is made. */
export type OrderChangeQuoteView = {
  quoteId: string;
  expiresAt: string;
  orderId: string;
  items: MarketOrderLine[];
  address: MarketOrderAddress;
  shippingMethod: MarketShippingId;
  shippingLabel: string;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  /** The order's total now, and what it would be. */
  currentTotal: number;
  newTotal: number;
  /** newTotal − currentTotal: more than 0 is charged to a card, less than 0 goes back. */
  difference: number;
  paymentRequired: boolean;
  estimatedDelivery: string;
};

/** A change's quote as the shopper is shown it, from what it fixed: the same view when it is made and when it is read again. */
function changeView(quote: { id: string; expiresAt: string }, q: ChangeQuotePayload): OrderChangeQuoteView {
  const p = q.pricing;
  return { quoteId: quote.id, expiresAt: quote.expiresAt, orderId: q.orderId, items: p.lines, address: q.address, shippingMethod: q.shippingMethod, shippingLabel: MARKET_SHIPPING_LABELS[q.shippingMethod], subtotal: p.subtotal, discount: p.discount, shipping: p.shipping, tax: p.tax, currentTotal: q.baseTotal, newTotal: p.total, difference: q.difference, paymentRequired: q.difference > 0, estimatedDelivery: p.shippingOption.estimatedDelivery };
}

/**
 * An account's orders: reading them, cancelling one, changing one. Each takes the account's email first, which a
 * door takes from the session and from nowhere else; another account's order reads as none. A cancellation or a
 * change is made with its refund or its charge, and its ledger entry, in one transaction.
 */
export interface OrdersRepo {
  listOrders(ws: string, email: string, status?: MarketOrderStatus): Promise<MarketOrder[]>;
  getOrder(ws: string, email: string, id: string): Promise<MarketOrder | null>;
  /** processing → cancelled, refunded in full, its stock back on the shelf; any other status is refused. */
  cancelOrder(ws: string, email: string, id: string): Promise<MarketOrder>;
  quoteOrderChange(ws: string, email: string, id: string, change: MarketOrderChange): Promise<OrderChangeQuoteView>;
  /** A change's quote as it was given, for the page that asks for it to be confirmed. Not used up; refused as making the change would be when it is used, out of date or not this account's. */
  peekOrderChange(ws: string, email: string, quoteId: string): Promise<OrderChangeQuoteView>;
  /** Makes the quoted change. A change that costs more needs a payment; one that costs less gives the difference back. */
  changeOrder(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<MarketOrder>;
}

export class PgOrdersRepo implements OrdersRepo {
  constructor(
    private readonly pool: Pool,
    private readonly quotes: Quotes,
    private readonly payments: Payments,
  ) {}

  async listOrders(ws: string, email: string, status?: MarketOrderStatus): Promise<MarketOrder[]> {
    return (await loadOrders(this.pool, ws, normalize(email))).filter((o) => status === undefined || o.status === status);
  }

  getOrder(ws: string, email: string, id: string): Promise<MarketOrder | null> {
    return loadOrder(this.pool, ws, normalize(email), id);
  }

  /** Gives money back for an order, each part where the rules send it, and notes on the order what its charges have returned. */
  private async giveBack(c: Db, ws: string, order: MarketOrder, back: Pick<MarketMoneyBack, "toCharges" | "toStoreCredit"> & { toGiftCard?: number }): Promise<void> {
    for (const r of back.toCharges) {
      await this.payments.refund({ ws, chargeId: r.chargeId, amount: r.amount });
      const charge = order.charges.find((x) => x.id === r.chargeId);
      if (charge) charge.refunded = (marketToCents(charge.refunded) + marketToCents(r.amount)) / 100;
    }
    order.refunded = order.charges.reduce((sum, x) => sum + marketToCents(x.refunded), 0) / 100;
    await addStoreCredit(c, ws, order.email, marketToCents(back.toStoreCredit));
    if (back.toGiftCard && order.giftCardCode) await c.query("UPDATE market.gift_cards SET balance_cents = balance_cents + $3 WHERE workspace_id = $1 AND code = $2", [ws, order.giftCardCode, marketToCents(back.toGiftCard)]);
  }

  cancelOrder(ws: string, email: string, id: string): Promise<MarketOrder> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const order = await loadOrder(c, ws, owner, id, true);
      if (!order) return notFound("UNKNOWN_ORDER", `no order ${id}`);
      const problem = marketCancelProblem(order);
      if (problem) refuse(problem);
      await this.giveBack(c, ws, order, marketCancelRefund(order));
      await this.restock(c, ws, order.lines.map((l) => ({ variantId: l.variantId, qty: l.qty })));
      const cancelled: MarketOrder = { ...order, status: "cancelled", cancelledOn: MARKET_TODAY };
      await saveOrder(c, ws, cancelled);
      return cancelled;
    });
  }

  /** Puts units back on the shelf: only where the shelf held them (a back-ordered variant never gave any up). */
  private async restock(c: Db, ws: string, units: { variantId: string; qty: number }[]): Promise<void> {
    for (const u of units) await c.query("UPDATE market.variants SET stock = stock + $3 WHERE workspace_id = $1 AND id = $2 AND data->>'backOrderShipsOn' IS NULL", [ws, u.variantId, u.qty]);
  }

  async quoteOrderChange(ws: string, email: string, id: string, change: MarketOrderChange): Promise<OrderChangeQuoteView> {
    const owner = normalize(email);
    const order = await loadOrder(this.pool, ws, owner, id);
    if (!order) return notFound("UNKNOWN_ORDER", `no order ${id}`);
    const catalog = await loadCatalog(this.pool, ws);
    const quoted = marketChangeQuote(order, change, {
      address: change.addressId === undefined ? undefined : await loadAddress(this.pool, ws, owner, change.addressId),
      product: (productId) => catalog.products.find((p) => p.id === productId),
      variant: (variantId) => catalog.variants.find((v) => v.id.toLowerCase() === variantId.trim().toLowerCase()),
      promo: (await loadPromo(this.pool, ws, order.promoCode)) ?? null,
      now: MARKET_NOW,
    });
    if (isMarketProblem(quoted)) return refuse(quoted);
    const a = quoted.address;
    const address: MarketOrderAddress = a ? { id: a.id, label: a.label, recipient: a.recipient, line1: a.line1, city: a.city, postcode: a.postcode, kind: a.kind } : order.address;
    const { pricing, difference, shippingMethod } = quoted;
    const payload: ChangeQuotePayload = { orderId: order.id, baseTotal: order.total, change, address, shippingMethod, pricing, difference };
    const quote = await this.quotes.create({ ws, email: owner, kind: CHANGE_QUOTE, payload, total: Math.max(difference, 0) });
    return changeView(quote, payload);
  }

  async peekOrderChange(ws: string, email: string, quoteId: string): Promise<OrderChangeQuoteView> {
    const quote = await this.quotes.peek<ChangeQuotePayload>(ws, normalize(email), quoteId, CHANGE_QUOTE);
    return changeView(quote, quote.payload);
  }

  changeOrder(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<MarketOrder> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const q = (await this.quotes.consume<ChangeQuotePayload>(ws, owner, quoteId, CHANGE_QUOTE)).payload;
      const order = await loadOrder(c, ws, owner, q.orderId, true);
      if (!order) return notFound("UNKNOWN_ORDER", `no order ${q.orderId}`);
      const closed = marketOpenProblem(order, "changed");
      if (closed) refuse(closed);
      if (marketToCents(order.total) !== marketToCents(q.baseTotal)) refuse({ code: "ORDER_CHANGED", message: `order ${order.id} has changed since that quote: ask for a new one`, status: 409 });

      // A swapped line gives its unit back to the shelf and takes the new one, if the shelf still has it.
      const swaps = (q.change.swaps ?? []).map((s) => ({ line: order.lines.find((l) => l.lineNo === s.lineNo) as MarketOrderLine, to: q.pricing.lines.find((l) => l.lineNo === s.lineNo) as MarketOrderLine }));
      const shelf = await lockVariants(c, ws, swaps.flatMap((s) => [s.line.variantId, s.to.variantId]));
      for (const s of swaps) {
        const wanted = shelf.get(s.to.variantId);
        if (!wanted || (wanted.backOrderShipsOn === null && wanted.stock < s.to.qty)) refuse({ code: "OUT_OF_STOCK", message: `${s.to.name} is out of stock in that option`, status: 409 });
        await c.query("UPDATE market.variants SET stock = GREATEST(stock - $3, 0) WHERE workspace_id = $1 AND id = $2", [ws, s.to.variantId, s.to.qty]);
      }
      await this.restock(c, ws, swaps.map((s) => ({ variantId: s.line.variantId, qty: s.line.qty })));

      const settle = marketChangeSettlement(order, q.difference);
      const changed: MarketOrder = { ...order, address: q.address, shippingMethod: q.shippingMethod, lines: q.pricing.lines, subtotal: q.pricing.subtotal, discount: q.pricing.discount, shipping: q.pricing.shipping, tax: q.pricing.tax, total: q.pricing.total, estimatedDelivery: q.pricing.shippingOption.estimatedDelivery, charges: order.charges.map((x) => ({ ...x })) };
      if (settle.toCharge > 0) {
        if (!payment) refuse({ code: "PAYMENT_REQUIRED", message: `that change costs $${settle.toCharge.toFixed(2)} more: say what to pay with`, status: 402 });
        const charge = await this.payments.charge({ ws, email: owner, method: payment as ChargeWith, amount: settle.toCharge, memo: `change to order ${order.id}` });
        changed.charges.push({ id: charge.id, amount: charge.amount, refunded: 0 });
        changed.paid = changed.charges.reduce((sum, x) => sum + marketToCents(x.amount), 0) / 100;
      }
      await this.giveBack(c, ws, changed, settle);
      await saveOrder(c, ws, changed);
      return changed;
    });
  }
}
