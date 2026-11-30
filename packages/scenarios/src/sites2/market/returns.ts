import { MARKET_TODAY, addDays, addMonths, longDate } from "./dates.js";
import { fromCents, problem, shareOf, toCents } from "./money.js";
import { marketRefundToCard, type MarketMoneyBack } from "./orders.js";
import { marketPurchasable } from "./search.js";
import type { MarketOrder, MarketOrderLine, MarketProblem, MarketProduct, MarketReturnCondition, MarketReturnItem, MarketReturnResolution, MarketVariant, MarketWarrantyClaim } from "./types.js";

/** The numbers the returns page quotes and the rules hold to. */
export const MARKET_RETURNS = {
  /** A delivered item can come back for this many days after its delivery day. */
  windowDays: 45,
  /** A return label is good for this many days. */
  labelDays: 14,
} as const;

/** The last day a delivered order's items can be sent back. */
export const marketReturnWindowEnds = (deliveredOn: string): string => addDays(deliveredOn, MARKET_RETURNS.windowDays);
/** The last day a product delivered on `deliveredOn` is under warranty. */
export const marketWarrantyEnds = (deliveredOn: string, warrantyMonths: number): string => addMonths(deliveredOn, warrantyMonths);

export interface MarketReturnRequest {
  orderId: string;
  items: { lineNo: number; qty: number; condition: MarketReturnCondition }[];
  resolution: MarketReturnResolution;
  /** For an exchange: the variant wanted instead. */
  exchangeVariantId?: string | undefined;
}

/**
 * Whether an item in a given condition is taken back. Strategy per condition, in a registry: unopened always,
 * faulty always, opened unless it is something worn in the ear.
 */
const CONDITIONS: Readonly<Record<MarketReturnCondition, (product: Pick<MarketProduct, "name" | "hygiene">) => MarketProblem | null>> = {
  unopened: () => null,
  faulty: () => null,
  opened: (p) => (p.hygiene ? problem("HYGIENE_OPENED", `${p.name} is worn in the ear: once opened it can be returned only if it is faulty`) : null),
};

export interface MarketReturnContext {
  /** The order named, when it is the account's own. */
  order: MarketOrder | null;
  product: (productId: string) => MarketProduct | undefined;
  variant: (variantId: string) => MarketVariant | undefined;
  today?: string;
}

/**
 * How a return is settled. Strategy per resolution, in a registry: a refund goes back to the card the order was
 * paid with (and what a gift card or credit paid, to store credit); store credit takes it all; an exchange moves no
 * money and has rules of its own.
 */
interface ResolutionStrategy {
  problem(req: MarketReturnRequest, ctx: MarketReturnContext): MarketProblem | null;
  settle(order: MarketOrder, worth: number): Pick<MarketMoneyBack, "toCharges" | "toCard" | "toStoreCredit"> & { refund: number };
}

const NO_MONEY = { toCharges: [], toCard: 0, toStoreCredit: 0 };
const RESOLUTIONS: Readonly<Record<MarketReturnResolution, ResolutionStrategy>> = {
  refund: { problem: () => null, settle: (order, worth) => ({ refund: worth, ...marketRefundToCard(order.charges, worth) }) },
  "store-credit": { problem: () => null, settle: (_order, worth) => ({ refund: worth, toCharges: [], toCard: 0, toStoreCredit: worth }) },
  exchange: { problem: exchangeProblem, settle: () => ({ refund: 0, ...NO_MONEY }) },
};

/** An exchange is one line for another colour or size of the same product, at the same price, that is on the shelf now. */
function exchangeProblem(req: MarketReturnRequest, ctx: MarketReturnContext): MarketProblem | null {
  const [item] = req.items;
  if (req.items.length !== 1 || !item || !ctx.order) return problem("EXCHANGE_ONE_ITEM", "an exchange is for one line at a time");
  const line = ctx.order.lines.find((l) => l.lineNo === item.lineNo) as MarketOrderLine;
  const wanted = req.exchangeVariantId ? ctx.variant(req.exchangeVariantId) : undefined;
  if (!wanted) return problem("UNKNOWN_VARIANT", req.exchangeVariantId ? `no such variant ${req.exchangeVariantId}` : "say which variant to exchange it for", 404);
  if (wanted.productId !== line.productId || wanted.id === line.variantId) return problem("EXCHANGE_SAME_PRODUCT", `${line.name} can be exchanged for another colour or size of itself; for anything else, return it and order again`);
  if (toCents(wanted.price) !== toCents(line.unitPrice)) return problem("EXCHANGE_PRICE_DIFFERS", "that option costs a different amount: return this one for a refund and order the other");
  if (!marketPurchasable(wanted) || wanted.stock < item.qty) return problem("EXCHANGE_OUT_OF_STOCK", `${line.name} is not in stock in that option`, 409);
  return null;
}

/**
 * Why a return cannot be started, or null. In order: the order (the account's own, and delivered), each item (on
 * the order, no more units than are left to return), final sale, the 45 days, the item's condition, and then the
 * resolution's own rules.
 */
export function marketReturnProblem(req: MarketReturnRequest, ctx: MarketReturnContext): MarketProblem | null {
  const today = ctx.today ?? MARKET_TODAY;
  const { order } = ctx;
  if (!order) return problem("UNKNOWN_ORDER", `no order ${req.orderId}`, 404);
  if (order.status !== "delivered" || !order.deliveredOn) return problem("NOT_DELIVERED", `order ${order.id} is ${order.status}: only a delivered order can be returned`, 409);
  if (req.items.length === 0) return problem("NO_ITEMS", "say which items to return");
  if (new Set(req.items.map((i) => i.lineNo)).size !== req.items.length) return problem("DUPLICATE_LINE", "name each line once");
  for (const item of req.items) {
    const line = order.lines.find((l) => l.lineNo === item.lineNo);
    if (!line) return problem("NOT_IN_ORDER", `order ${order.id} has no line ${item.lineNo}`, 404);
    const left = line.qty - line.returnedQty;
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > left) return problem("BAD_QUANTITY", left === 0 ? `${line.name} has already been returned` : `${left} of ${line.name} can still be returned`);
    const product = ctx.product(line.productId);
    if (!product) return problem("NOT_IN_ORDER", `order ${order.id} has no line ${item.lineNo}`, 404);
    if (product.finalSale) return problem("FINAL_SALE", `${product.name} was a clearance item, sold as final sale: it cannot be returned. If it is faulty, it is covered by its warranty`);
  }
  const ends = marketReturnWindowEnds(order.deliveredOn);
  if (today > ends) return problem("RETURN_WINDOW_CLOSED", `order ${order.id} was delivered on ${longDate(order.deliveredOn)}; returns closed on ${longDate(ends)}`);
  for (const item of req.items) {
    const line = order.lines.find((l) => l.lineNo === item.lineNo) as MarketOrderLine;
    const refused = CONDITIONS[item.condition](ctx.product(line.productId) as MarketProduct);
    if (refused) return refused;
  }
  return RESOLUTIONS[req.resolution].problem(req, ctx);
}

/**
 * What `qty` more units of a line are worth back: their price less their share of the order's discount, plus their
 * share of its tax. Cumulative, so returning a line a unit at a time gives back exactly what returning it whole does.
 * Shipping is not part of it.
 */
export function marketLineRefund(line: Pick<MarketOrderLine, "qty" | "lineTotal" | "discount" | "tax" | "returnedQty">, qty: number): number {
  const worth = toCents(line.lineTotal) - toCents(line.discount) + toCents(line.tax);
  return fromCents(shareOf(worth, line.qty, line.returnedQty + qty) - shareOf(worth, line.qty, line.returnedQty));
}

/** A return that passed `marketReturnProblem`, worked out: each item's worth, the total, and where the money goes. */
export function marketReturnOutcome(req: MarketReturnRequest, order: MarketOrder): { items: MarketReturnItem[]; worth: number } & ReturnType<ResolutionStrategy["settle"]> {
  const items: MarketReturnItem[] = req.items.map((i) => {
    const line = order.lines.find((l) => l.lineNo === i.lineNo) as MarketOrderLine;
    return { lineNo: i.lineNo, variantId: line.variantId, name: line.name, qty: i.qty, condition: i.condition, refund: marketLineRefund(line, i.qty) };
  });
  const worth = fromCents(items.reduce((sum, i) => sum + toCents(i.refund), 0));
  return { items, worth, ...RESOLUTIONS[req.resolution].settle(order, worth) };
}

/** The day a return's prepaid label must be used by. */
export const marketLabelDue = (today: string = MARKET_TODAY): string => addDays(today, MARKET_RETURNS.labelDays);

export interface MarketWarrantyRequest {
  orderId: string;
  lineNo: number;
  issue: string;
}

/**
 * Why a warranty claim cannot be opened, or null: the order must be the account's own and delivered, the line on
 * it, the product still inside its warranty (counted from the delivery day), and no claim already open for the line.
 */
export function marketWarrantyProblem(req: MarketWarrantyRequest, ctx: { order: MarketOrder | null; product: (productId: string) => MarketProduct | undefined; claims: readonly Pick<MarketWarrantyClaim, "orderId" | "lineNo" | "id">[]; today?: string }): MarketProblem | null {
  const today = ctx.today ?? MARKET_TODAY;
  const { order } = ctx;
  if (!order) return problem("UNKNOWN_ORDER", `no order ${req.orderId}`, 404);
  if (order.status !== "delivered" || !order.deliveredOn) return problem("NOT_DELIVERED", `order ${order.id} is ${order.status}: a warranty starts when an order is delivered`, 409);
  const line = order.lines.find((l) => l.lineNo === req.lineNo);
  const product = line ? ctx.product(line.productId) : undefined;
  if (!line || !product) return problem("NOT_IN_ORDER", `order ${order.id} has no line ${req.lineNo}`, 404);
  const ends = marketWarrantyEnds(order.deliveredOn, product.warrantyMonths);
  if (today > ends) return problem("WARRANTY_EXPIRED", `${product.name} has a ${product.warrantyMonths}-month warranty from delivery; this one ended on ${longDate(ends)}`);
  const open = ctx.claims.find((c) => c.orderId === order.id && c.lineNo === req.lineNo);
  if (open) return problem("CLAIM_EXISTS", `claim ${open.id} is already open for that item`, 409);
  return null;
}
