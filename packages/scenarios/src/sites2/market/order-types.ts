import type { MarketAddress, MarketShippingId } from "./types.js";

/** An order, a return and a warranty claim as the store keeps them: the documents its rules read whole and write whole. */

export const MARKET_ORDER_STATUSES = ["processing", "shipped", "delivered", "cancelled"] as const;
export type MarketOrderStatus = (typeof MARKET_ORDER_STATUSES)[number];

export interface MarketOrderLine {
  lineNo: number;
  variantId: string;
  productId: string;
  name: string;
  colour: string | null;
  size: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  /** This line's share of the order's discount. */
  discount: number;
  /** This line's share of the order's tax. */
  tax: number;
  returnedQty: number;
}

/** An address as an order keeps it: a copy, so the order does not change when the saved address does. */
export type MarketOrderAddress = Pick<MarketAddress, "id" | "label" | "recipient" | "line1" | "city" | "postcode" | "kind">;

export interface MarketOrder {
  /** "HA-20417" */
  id: string;
  email: string;
  status: MarketOrderStatus;
  placedOn: string;
  shippedOn: string | null;
  deliveredOn: string | null;
  cancelledOn: string | null;
  trackingNumber: string | null;
  /** The latest day it should arrive, as estimated when it was placed (or last changed). */
  estimatedDelivery: string;
  shippingMethod: MarketShippingId;
  address: MarketOrderAddress;
  lines: MarketOrderLine[];
  promoCode: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  /** subtotal − discount + shipping + tax */
  total: number;
  giftCardCode: string | null;
  giftCardApplied: number;
  storeCreditApplied: number;
  /** What was charged to the card: total − gift card − store credit. */
  paid: number;
  /** What has gone back to the card since. */
  refunded: number;
  paymentMethodId: string | null;
  /** The charge that paid for it; null when a gift card or store credit covered it all. */
  chargeId: string | null;
  /** Every charge made for the order: the one that paid for it, and one for each change that cost more. */
  charges: MarketOrderCharge[];
}

/** One card charge of an order, with what has gone back to it. */
export interface MarketOrderCharge {
  id: string;
  amount: number;
  refunded: number;
}

export const MARKET_RETURN_CONDITIONS = ["unopened", "opened", "faulty"] as const;
export type MarketReturnCondition = (typeof MARKET_RETURN_CONDITIONS)[number];
export const MARKET_RETURN_RESOLUTIONS = ["refund", "store-credit", "exchange"] as const;
export type MarketReturnResolution = (typeof MARKET_RETURN_RESOLUTIONS)[number];

export interface MarketReturnItem {
  lineNo: number;
  variantId: string;
  name: string;
  qty: number;
  condition: MarketReturnCondition;
  /** What this item is worth back: its price less its share of the discount, plus its share of the tax. */
  refund: number;
}

export interface MarketReturn {
  /** "RT-30112" */
  id: string;
  orderId: string;
  email: string;
  requestedOn: string;
  status: "label-issued" | "received";
  resolution: MarketReturnResolution;
  items: MarketReturnItem[];
  /** The items' worth: 0 for an exchange. */
  refund: number;
  refundToCard: number;
  refundToStoreCredit: number;
  exchangeVariantId: string | null;
  /** The prepaid label's code. */
  labelCode: string;
  dropOffBy: string;
}

export interface MarketWarrantyClaim {
  /** "WC-40021" */
  id: string;
  orderId: string;
  lineNo: number;
  variantId: string;
  email: string;
  issue: string;
  openedOn: string;
  coveredUntil: string;
  status: "open";
}
