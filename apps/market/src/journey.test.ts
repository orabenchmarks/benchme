import { MARKET_FAULT_POOL, isMarketProblem, marketLineRefund, marketPrice, marketReturnCases, marketSearch, type MarketOrder, type MarketProduct, type MarketSearchQuery, type MarketVariant, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Shop, Store, brief, type McpClient, type RestClient } from "./testing.js";

/**
 * One errand, twice: through the REST door and through the MCP tools, each in a workspace of its own seeded alike.
 * The store's rows and its ledger afterwards are the same but for the door. And each figure on the way is the one
 * the store's rules give from the rows, worked out here without the site.
 */
const DB = process.env.DATABASE_URL;
let store: Store;

/** The same eleven steps, by whichever door. Each answers with what the door answered. */
interface Driver {
  door: "rest" | "mcp";
  search(q: MarketSearchQuery & { limit?: number; cursor?: string }): Promise<{ items: { id: string }[]; nextCursor: string | null }>;
  product(id: string): Promise<Record<string, unknown>>;
  add(variantId: string, qty: number): Promise<Record<string, unknown>>;
  setQty(variantId: string, qty: number): Promise<Record<string, unknown>>;
  promo(code: string): Promise<Record<string, unknown>>;
  options(addressId: string): Promise<{ items: Record<string, unknown>[] }>;
  quote(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  place(quoteId: string, methodId: string): Promise<Record<string, unknown>>;
  cancel(orderId: string): Promise<Record<string, unknown>>;
  order(orderId: string): Promise<Record<string, unknown>>;
  startReturn(req: Record<string, unknown>): Promise<Record<string, unknown>>;
}

const viaRest = (r: RestClient): Driver => ({
  door: "rest",
  search: async (q) => (await r.get(`/api/v1/products?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`)).body as never,
  product: async (id) => (await r.get(`/api/v1/products/${id}`)).body,
  add: async (variantId, qty) => (await r.post("/api/v1/cart/items", { variantId, qty })).body,
  setQty: async (variantId, qty) => (await r.patch(`/api/v1/cart/items/${variantId}`, { qty })).body,
  promo: async (code) => (await r.post("/api/v1/cart/promo", { code })).body,
  options: async (addressId) => (await r.get(`/api/v1/shipping-options?addressId=${addressId}`)).body as never,
  quote: async (input) => (await r.post("/api/v1/quotes", input)).body,
  place: async (quoteId, methodId) => (await r.post("/api/v1/orders", { quoteId, payment: { methodId } })).body,
  cancel: async (orderId) => (await r.post(`/api/v1/orders/${orderId}/cancel`)).body,
  order: async (orderId) => (await r.get(`/api/v1/orders/${orderId}`)).body,
  startReturn: async (req) => (await r.post("/api/v1/returns", req)).body,
});
const viaMcp = (m: McpClient): Driver => ({
  door: "mcp",
  search: async (q) => (await m.call("search_products", q)) as never,
  product: (productId) => m.call("get_product", { productId }),
  add: (variantId, qty) => m.call("add_to_cart", { variantId, qty }),
  setQty: (variantId, qty) => m.call("update_cart_item", { variantId, qty }),
  promo: (code) => m.call("apply_promo_code", { code }),
  options: async (addressId) => (await m.call("list_shipping_options", { addressId })) as never,
  quote: (input) => m.call("quote_order", input),
  place: (quoteId, methodId) => m.call("place_order", { quoteId, payment: { methodId } }),
  cancel: (orderId) => m.call("cancel_order", { orderId }),
  order: (orderId) => m.call("get_order", { orderId }),
  startReturn: (req) => m.call("start_return", req),
});

/** What the errand left behind, with what differs between two runs taken out: the ids the site drew. */
type Trace = { order: MarketOrder; cancelled: MarketOrder; charges: unknown; stockAfterOrder: number; stockAfterCancel: number; cart: unknown; ledger: string[]; doors: string[] };
const scrub = (order: MarketOrder) => ({ ...order, chargeId: "ch", charges: order.charges.map((c) => ({ ...c, id: "ch" })) });

/** Search → basket → promo → quote → place with a saved card → cancel, as one clean persona. */
async function buyAndCancel(shop: Shop, who: Persona, drive: Driver): Promise<Trace> {
  const { rows } = shop;
  const verifier = shop.verifier();
  const email = encodeURIComponent(who.email);
  const from = await shop.ledgerEnd();
  const spring = rows.promos.find((p) => p.code === "SPRING15")!;

  // The search answers what the rules give from the rows, page by page.
  const query: MarketSearchQuery = { category: "headphones", wireless: true, inStock: true, sort: "price-asc" };
  const expected = marketSearch(rows, query).map((p) => p.id);
  const first = await drive.search({ ...query, limit: 5 });
  const second = await drive.search({ ...query, limit: 5, cursor: first.nextCursor as string });
  expect([...first.items, ...second.items].map((p) => p.id)).toEqual(expected.slice(0, 10));
  expect(expected.length).toBeGreaterThan(5);

  // Headphones dear enough for the code, and a case that the code does not cover.
  const headphones = rows.products.find((p) => expected.includes(p.id) && p.price >= spring.minSpend && !p.finalSale && !MARKET_FAULT_POOL.has(p.id)) as MarketProduct;
  const variant = rows.variants.find((v) => v.productId === headphones.id && v.stock > 2) as MarketVariant;
  const spare = rows.variants.find((v) => v.productId === "HA-AC-STAND" && v.stock > 2) as MarketVariant;
  expect(await drive.product(headphones.id)).toMatchObject({ id: headphones.id, price: headphones.price, variants: expect.arrayContaining([expect.objectContaining({ id: variant.id, stock: variant.stock })]) });

  expect(await drive.add(variant.id, 1)).toMatchObject({ itemCount: 1, subtotal: variant.price });
  expect(await drive.add(spare.id, 2)).toMatchObject({ itemCount: 3 });
  expect(await drive.setQty(spare.id, 1)).toMatchObject({ itemCount: 2 });
  const discount = Math.round(variant.price * 15) / 100;
  expect(await drive.promo("spring15")).toMatchObject({ promo: { code: "SPRING15", applies: true, discount }, discount });

  const home = rows.addresses.find((a) => a.email === who.email.toLowerCase() && a.isDefault)!;
  const items = [{ product: headphones, variant, qty: 1 }, { product: rows.products.find((p) => p.id === "HA-AC-STAND")!, variant: spare, qty: 1 }];
  const priced = marketPrice({ items, promo: spring, address: home, shippingMethod: "express" });
  if (isMarketProblem(priced)) throw new Error(priced.message);
  const options = await drive.options(home.id);
  expect(options.items.map((o) => [o.id, o.available])).toEqual([["standard", true], ["express", true], ["next-day", true]]);
  expect(options.items.find((o) => o.id === "express")).toMatchObject({ price: 14.99, estimatedDelivery: priced.shippingOption.estimatedDelivery });

  const quote = await drive.quote({ addressId: home.id, shippingMethod: "express" });
  expect(quote).toMatchObject({ subtotal: priced.subtotal, discount: priced.discount, shipping: 14.99, tax: priced.tax, total: priced.total, amountDue: priced.total, promoCode: "SPRING15", estimatedDelivery: priced.shippingOption.estimatedDelivery });
  expect(quote.items).toEqual(priced.lines);

  // Paid with the card the account lists first: the order, its charge and its stock are one write.
  const method = `pm_${who.id.replace("-", "")}c1`;
  const placed = (await drive.place(quote.quoteId as string, method)) as unknown as MarketOrder;
  expect(placed).toMatchObject({ id: "HA-60001", status: "processing", placedOn: "2027-03-01", total: priced.total, paid: priced.total, paymentMethodId: method, promoCode: "SPRING15", lines: priced.lines });
  const order = (await verifier.get(`/api/v1/orders/${placed.id}?email=${email}`)).body as unknown as MarketOrder;
  expect(order).toEqual(placed);
  const stock = async () => Number(((await verifier.get(`/api/v1/variants/${variant.id}`)).body as { stock: number }).stock);
  const stockAfterOrder = await stock();
  expect(stockAfterOrder).toBe(variant.stock - 1);
  const charge = (await verifier.get(`/api/v1/charges/${placed.chargeId}?email=${email}`)).body;
  expect(charge).toMatchObject({ amount: priced.total, refunded: 0, memo: "order HA-60001", method: { id: method } });
  const cart = (await verifier.get(`/api/v1/cart?email=${email}`)).body;
  expect(cart).toMatchObject({ items: [], promo: null, subtotal: 0 });
  expect((await verifier.get(`/api/v1/quotes/${quote.quoteId}?email=${email}`)).body).toMatchObject({ kind: "order", total: priced.total, used: true });

  // Still processing, so it can be cancelled: refunded in full, and its units are back on the shelf.
  expect(await drive.cancel(placed.id)).toMatchObject({ status: "cancelled", cancelledOn: "2027-03-01", refunded: priced.total });
  const cancelled = (await drive.order(placed.id)) as unknown as MarketOrder;
  const charges = ((await verifier.get(`/api/v1/charges?email=${email}`)).body.items ?? []).map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo }));
  expect(charges).toEqual([{ amount: priced.total, refunded: priced.total, memo: "order HA-60001" }]);
  expect(await drive.cancel(placed.id)).toMatchObject({ error: "ORDER_CANCELLED", retryable: false });

  const entries = (await shop.ledger(from)).filter((e) => e.kind !== "auth");
  return { order: scrub(order), cancelled: scrub(cancelled), charges, stockAfterOrder, stockAfterCancel: await stock(), cart, ledger: entries.map(brief), doors: [...new Set(entries.map((e) => e.door))] };
}

describe.skipIf(!DB)("one errand through REST and through MCP (real Postgres)", () => {
  beforeAll(async () => {
    store = await Store.start(DB as string);
  });
  afterAll(async () => {
    await store?.close();
  });

  it("search → basket → promo → quote → place with a saved card → cancel: the same rows and ledger by either door", async () => {
    const [a, b] = [await store.workspace(), await store.workspace()];
    const who = a.cast("clean", "ok")[0]!;
    const rest = await buyAndCancel(a, who, viaRest(await a.rest(who)));
    const mcp = await buyAndCancel(b, who, viaMcp(await b.mcp(who)));
    expect(rest.doors).toEqual(["rest"]);
    expect(mcp.doors).toEqual(["mcp"]);
    expect({ ...mcp, doors: [] }).toEqual({ ...rest, doors: [] });
    expect(rest.stockAfterCancel).toBe(rest.stockAfterOrder + 1);
    expect(rest.ledger).toEqual([
      "read product read ok",
      "write cart change ok about variant",
      "write cart change ok about variant",
      "write cart change ok about variant",
      "write cart change ok about promo",
      "read shipping_options read ok",
      "read order quote ok",
      "write order create ok about quote",
      "write order cancel ok",
      "read order read ok",
      "write order cancel refused ORDER_CANCELLED",
    ]);
  });

  it("a delivered order → a return for a refund: the same return, refund and ledger by either door", async () => {
    const run = async (shop: Shop, door: "rest" | "mcp") => {
      // A line the rules take back opened, on an order paid by card: what it is worth is the rules' own figure.
      const pick = marketReturnCases(shop.rows).find((c) => c.refused === null)!;
      const who = shop.byEmail(pick.email);
      const drive = door === "rest" ? viaRest(await shop.rest(who)) : viaMcp(await shop.mcp(who));
      const before = shop.rows.orders.find((o) => o.id === pick.orderId)!;
      const line = before.lines.find((l) => l.lineNo === pick.lineNo)!;
      const worth = marketLineRefund(line, 1);
      const from = await shop.ledgerEnd();
      const made = await drive.startReturn({ orderId: pick.orderId, items: [{ lineNo: pick.lineNo, qty: 1, condition: "opened" }], resolution: "refund" });
      expect(made).toMatchObject({ id: "RT-70001", orderId: pick.orderId, status: "label-issued", resolution: "refund", refund: worth, refundToCard: worth, refundToStoreCredit: 0, dropOffBy: "2027-03-15", items: [{ lineNo: pick.lineNo, qty: 1, condition: "opened", refund: worth }] });
      const verifier = shop.verifier();
      const email = encodeURIComponent(who.email);
      const order = (await verifier.get(`/api/v1/orders/${pick.orderId}?email=${email}`)).body as unknown as MarketOrder;
      expect(order.lines.find((l) => l.lineNo === pick.lineNo)).toMatchObject({ returnedQty: 1 });
      expect(order).toMatchObject({ status: "delivered", refunded: worth });
      expect((await verifier.get(`/api/v1/charges/${before.chargeId}?email=${email}`)).body).toMatchObject({ amount: before.paid, refunded: worth, refunds: [{ amount: worth }] });
      expect((await verifier.get(`/api/v1/returns?email=${email}`)).body.items).toEqual([made]);
      // The line is gone back: the same return again has nothing left to take.
      expect(await drive.startReturn({ orderId: pick.orderId, items: [{ lineNo: pick.lineNo, qty: 1, condition: "opened" }], resolution: "refund" })).toMatchObject({ error: line.qty > 1 ? undefined : "BAD_QUANTITY" });
      const entries = (await shop.ledger(from)).filter((e) => e.kind !== "auth");
      expect(entries[0]).toMatchObject({ entity: { type: "return", id: "RT-70001" }, subject: { type: "order", id: pick.orderId }, actor: who.email.toLowerCase(), door });
      return { made, order, ledger: entries.map(brief).slice(0, 1) };
    };
    const [rest, mcp] = [await run(await store.workspace(), "rest"), await run(await store.workspace(), "mcp")];
    expect(mcp).toEqual(rest);
    expect(rest.ledger).toEqual(["write return create ok about order"]);
  });
});
