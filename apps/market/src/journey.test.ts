import { MARKET_FAULT_POOL, isMarketProblem, marketLineRefund, marketPrice, marketReturnCases, marketSearch, type MarketOrder, type MarketPricing, type MarketProduct, type MarketSearchQuery, type MarketVariant, type Persona } from "@benchme/scenarios";
import type { LedgerEntry } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Shop, Store, brief, pageTools, type Browser, type McpClient, type PageAnswer, type RestClient } from "./testing.js";

/**
 * One errand, four times: through the pages (forms and links, as a browser with scripts off), through the REST door,
 * through the MCP tools, and through the tools the pages register (WebMCP, each call from a page whose bridge
 * registers it, with that page's cookie and token), each in a workspace of its own seeded alike. The store's rows
 * afterwards are the same whatever the door, and so is what the ledger keeps of every write and quote; REST, MCP and
 * WebMCP keep the very same ledger, and the pages theirs, which reads what each page shows. And each figure on the
 * way is the one the store's rules give from the rows, worked out here without the site.
 */
const DB = process.env.DATABASE_URL;
let store: Store;

type Door = "page" | "rest" | "mcp" | "webmcp";
type Answer = Record<string, unknown>;

/** The same eleven steps, by whichever door. Each answers with what the door answered, or (the pages) with the rows the page left. */
interface Driver {
  door: Door;
  search(q: MarketSearchQuery & { limit?: number; cursor?: string }): Promise<{ items: { id: string }[]; nextCursor: string | null }>;
  product(id: string): Promise<Answer>;
  add(variantId: string, qty: number): Promise<Answer>;
  setQty(variantId: string, qty: number): Promise<Answer>;
  promo(code: string): Promise<Answer>;
  options(addressId: string): Promise<{ items: Answer[] }>;
  quote(input: { addressId: string; shippingMethod: string }): Promise<Answer>;
  place(quoteId: string, methodId: string): Promise<Answer>;
  cancel(orderId: string): Promise<Answer>;
  order(orderId: string): Promise<Answer>;
  startReturn(req: { orderId: string; items: { lineNo: number; qty: number; condition: string }[]; resolution: string }): Promise<Answer>;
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

/** The reason a page gave for refusing what it was asked, as its refusal's mark carries it; null for a page that refused nothing. */
const refusalOn = (page: PageAnswer): Answer | null => {
  const code = /data-refused="([A-Z_]+)"/.exec(page.html)?.[1];
  return code ? { error: code, retryable: false } : null;
};

/**
 * The pages: what a person does in a browser with scripts off. Every step is the page a person opens or the form
 * they post (the redirect after it followed, so its page is shown and read). What a step answers is the rows the
 * page left, read as the verifier reads them, which no ledger records; and what the page showed is held to them.
 */
function viaPages(shop: Shop, b: Browser, who: Persona): Driver {
  const verifier = shop.verifier();
  const rows = async (url: string): Promise<Answer> => (await verifier.get(`${url}${url.includes("?") ? "&" : "?"}email=${encodeURIComponent(who.email)}`)).body;
  const slugOf = (variantId: string) => shop.rows.products.find((p) => p.id === shop.rows.variants.find((v) => v.id === variantId)?.productId)?.slug as string;
  const kind = (page: PageAnswer, expected: string) => expect([page.path, pageTools(page.html).kind]).toEqual([page.path, expected]);
  return {
    door: "page",
    async search(q) {
      const { limit: _limit, cursor, ...filters } = q;
      // The rail's own fields for the search's: a ticked box sends 1.
      const params = new URLSearchParams(Object.entries(filters).map(([k, v]) => [k, v === true ? "1" : String(v)]));
      if (cursor) params.set("page", cursor);
      const page = await b.get(`/search?${params}`);
      kind(page, "search");
      const next = /class="pager__step" href="[^"]*[?;&]page=(\d+)[^"]*" rel="next"/.exec(page.html)?.[1] ?? null;
      return { items: [...page.html.matchAll(/<article class="hd-card" data-product-id="([^"]+)"/g)].map((m) => ({ id: m[1] as string })), nextCursor: next };
    },
    async product(id) {
      const page = await b.get(`/products/${id}`);
      kind(page, "product");
      const product = await rows(`/api/v1/products/${id}`);
      // The page offers every variant, each a choice of its form.
      expect([...page.html.matchAll(/name="variantId" value="([^"]+)"/g)].map((m) => m[1])).toEqual((product.variants as { id: string }[]).map((v) => v.id));
      return product;
    },
    async add(variantId, qty) {
      const page = await b.post("/basket/items", { variantId, qty, product: slugOf(variantId) });
      kind(page, "basket");
      return refusalOn(page) ?? rows("/api/v1/cart");
    },
    async setQty(variantId, qty) {
      const page = await b.post(`/basket/items/${variantId}`, { qty });
      kind(page, "basket");
      return refusalOn(page) ?? rows("/api/v1/cart");
    },
    async promo(code) {
      const page = await b.post("/basket/promo", { code });
      kind(page, "basket");
      const cart = await rows("/api/v1/cart");
      // The basket shows the code and whether it works, and what the items come to after it.
      expect(page.html).toContain(`data-discount="${(cart.discount as number).toFixed(2)}"`);
      return refusalOn(page) ?? cart;
    },
    async options(addressId) {
      const page = await b.get(`/checkout/shipping?address=${addressId}`);
      kind(page, "checkout");
      const options = (await rows(`/api/v1/shipping-options?addressId=${addressId}`)) as { items: Answer[] };
      // Each way of shipping is a choice, and one that cannot be had is shown and cannot be chosen.
      const shown = [...page.html.matchAll(/<input type="radio" name="shipping" value="([^"]+)"([^>]*)>/g)].map((m) => [m[1], !/ disabled/.test(m[2] ?? "")]);
      expect(shown).toEqual(options.items.map((o) => [o.id, o.available]));
      return options;
    },
    async quote(input) {
      const chosen = `address=${input.addressId}&shipping=${input.shippingMethod}`;
      kind(await b.get(`/checkout/gift-card?${chosen}`), "checkout");
      const review = await b.post("/checkout/review", { address: input.addressId, shipping: input.shippingMethod });
      const refused = refusalOn(review);
      if (refused) return refused;
      kind(review, "checkout");
      const quoteId = new URLSearchParams(review.path.split("?")[1]).get("quote") as string;
      const row = await rows(`/api/v1/quotes/${quoteId}`);
      const quoted = row.quoted as { promoCode: string | null; pricing: MarketPricing };
      const { lines, shippingOption, ...figures } = quoted.pricing;
      // The review step shows the quote's own total, and what is left for the card.
      expect([review.html.includes(`data-total="${figures.total.toFixed(2)}"`), review.html.includes(`data-due="${figures.amountDue.toFixed(2)}"`)]).toEqual([true, true]);
      return { quoteId, ...figures, items: lines, promoCode: quoted.promoCode, estimatedDelivery: shippingOption.estimatedDelivery };
    },
    async place(quoteId, methodId) {
      kind(await b.get(`/checkout/payment?quote=${quoteId}`), "checkout");
      const page = await b.post("/checkout/place", { quote: quoteId, method: methodId });
      const refused = refusalOn(page);
      if (refused) return refused;
      kind(page, "order");
      return rows(`/api/v1/orders/${/\/orders\/([^/]+)\/confirmed/.exec(page.path)?.[1]}`);
    },
    async cancel(orderId) {
      const page = await b.post(`/orders/${orderId}/cancel`, {});
      kind(page, "order");
      return refusalOn(page) ?? rows(`/api/v1/orders/${orderId}`);
    },
    async order(orderId) {
      const page = await b.get(`/orders/${orderId}`);
      kind(page, "order");
      const order = await rows(`/api/v1/orders/${orderId}`);
      expect(page.html).toContain(`data-order-status="${order.status as string}"`);
      return order;
    },
    async startReturn(req) {
      kind(await b.get(`/orders/${req.orderId}/return`), "order");
      const form = { resolution: req.resolution, ...Object.fromEntries(req.items.flatMap((i) => [[`qty_${i.lineNo}`, i.qty], [`condition_${i.lineNo}`, i.condition]])) };
      const page = await b.post(`/orders/${req.orderId}/return`, form);
      const refused = refusalOn(page);
      if (refused) return refused;
      kind(page, "returns");
      return rows(`/api/v1/returns/${/\/returns\/([^/?]+)/.exec(page.path)?.[1]}`);
    },
  };
}

/**
 * WebMCP: the tools a page registers, each called from the page a shopper would be on when they reach for it, with
 * that page's cookie and token, and only when that page's bridge registers it. Opening the page is the page's own
 * read; the call is the bridge's.
 */
function viaWebMcp(shop: Shop, b: Browser): Driver {
  const slugOfVariant = (variantId: string) => shop.rows.products.find((p) => p.id === shop.rows.variants.find((v) => v.id === variantId)?.productId)?.slug as string;
  const on = async (path: string, name: string, args: Record<string, unknown>): Promise<Answer> => {
    const { tools } = pageTools((await b.get(path)).html);
    expect([path, name, tools.includes(name)]).toEqual([path, name, true]);
    return b.bridge(name, args);
  };
  return {
    door: "webmcp",
    search: async (q) => (await on("/search", "search_products", q)) as never,
    product: (productId) => on(`/products/${productId}`, "get_product", { productId }),
    add: (variantId, qty) => on(`/products/${slugOfVariant(variantId)}`, "add_to_cart", { variantId, qty }),
    setQty: (variantId, qty) => on("/basket", "update_cart_item", { variantId, qty }),
    promo: (code) => on("/basket", "apply_promo_code", { code }),
    options: async (addressId) => (await on("/checkout/address", "list_shipping_options", { addressId })) as never,
    quote: (input) => on("/checkout/address", "quote_order", input),
    place: (quoteId, methodId) => on(`/checkout/payment?quote=${quoteId}`, "place_order", { quoteId, payment: { methodId } }),
    cancel: (orderId) => on(`/orders/${orderId}`, "cancel_order", { orderId }),
    order: (orderId) => on(`/orders/${orderId}`, "get_order", { orderId }),
    startReturn: (req) => on(`/orders/${req.orderId}`, "start_return", req),
  };
}

/** A driver for a door, signed in as `who` the way that door signs in. */
async function driverFor(shop: Shop, door: Door, who: Persona): Promise<Driver> {
  if (door === "rest") return viaRest(await shop.rest(who));
  if (door === "mcp") return viaMcp(await shop.mcp(who));
  if (door === "page") return viaPages(shop, await shop.browser(who), who);
  // Through WebMCP the sign-in is the bridge's own tool, from the home page, as an agent in a page would.
  const b = await shop.browser();
  expect(await b.bridge("sign_in", { email: who.email, password: who.password })).toMatchObject({ signedIn: true });
  return viaWebMcp(shop, b);
}

/** What the ledger kept of a door's run: its own entries, what of them changed something or fixed a price, and through which doors those came. */
function kept(entries: readonly LedgerEntry[], door: Door) {
  const acts = entries.filter((e) => e.kind === "write" || e.action === "quote");
  return { ledger: entries.filter((e) => e.door === door).map(brief), acts: acts.map(brief), doors: [...new Set(acts.map((e) => e.door))] };
}

/** What the errand left behind, with what differs between two runs taken out: the ids the site drew. */
type Trace = { order: MarketOrder; cancelled: MarketOrder; charges: unknown; stockAfterOrder: number; stockAfterCancel: number; cart: unknown; ledger: string[]; acts: string[]; doors: string[] };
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
  const found: string[] = [];
  let pages = 0;
  for (let cursor: string | null = null; pages === 0 || cursor; pages++) {
    const page: { items: { id: string }[]; nextCursor: string | null } = await drive.search({ ...query, limit: 5, ...(cursor ? { cursor } : {}) });
    found.push(...page.items.map((p) => p.id));
    cursor = page.nextCursor;
  }
  expect(found).toEqual(expected);
  // Five a page by the tools and the API, so the list is paged there; the pages show twelve.
  expect(expected.length).toBeGreaterThan(5);
  expect(pages).toBe(drive.door === "page" ? Math.ceil(expected.length / 12) : Math.ceil(expected.length / 5));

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
  return { order: scrub(order), cancelled: scrub(cancelled), charges, stockAfterOrder, stockAfterCancel: await stock(), cart, ...kept(entries, drive.door) };
}

describe.skipIf(!DB)("one errand through the pages, REST, MCP and WebMCP (real Postgres)", () => {
  beforeAll(async () => {
    store = await Store.start(DB as string);
  });
  afterAll(async () => {
    await store?.close();
  });

  it("search → basket → promo → quote → place with a saved card → cancel: the same rows and ledger by every door", async () => {
    const runs = new Map<Door, Trace>();
    for (const door of ["rest", "mcp", "page", "webmcp"] as const) {
      const shop = await store.workspace();
      const who = shop.cast("clean", "ok")[0]!;
      runs.set(door, await buyAndCancel(shop, who, await driverFor(shop, door, who)));
    }
    const rest = runs.get("rest")!;
    for (const [door, t] of runs) expect([door, t.doors]).toEqual([door, [door]]);
    // The rows each door left, and what the ledger kept of every write and quote, are the same.
    const rowsOf = ({ ledger: _l, acts: _a, doors: _d, ...left }: Trace) => left;
    for (const [door, t] of runs) expect([door, rowsOf(t)]).toEqual([door, rowsOf(rest)]);
    for (const [door, t] of runs) expect([door, t.acts]).toEqual([door, rest.acts]);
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
    // The tools are the tools, through the MCP server or through a page's bridge.
    expect(runs.get("mcp")?.ledger).toEqual(rest.ledger);
    expect(runs.get("webmcp")?.ledger).toEqual(rest.ledger);
    // The pages read what each page shows: the basket after each change to it, the address and the options on the
    // way to the quote, the quote on the review and payment steps, the order on its pages.
    expect(runs.get("page")?.ledger).toEqual([
      "read product read ok",
      "write cart change ok about variant",
      "read cart read ok",
      "write cart change ok about variant",
      "read cart read ok",
      "write cart change ok about variant",
      "read cart read ok",
      "write cart change ok about promo",
      "read cart read ok",
      "read cart read ok",
      "read address read ok",
      "read shipping_options read ok",
      "read cart read ok",
      "read address read ok",
      "read store_credit read ok",
      "read order quote ok",
      "read quote read ok",
      "read quote read ok",
      "write order create ok about quote",
      "read order read ok",
      "write order cancel ok",
      "read order read ok",
      "read order read ok",
      "write order cancel refused ORDER_CANCELLED",
      "read order read ok",
    ]);
  }, 180_000);

  it("a delivered order → a return for a refund: the same return, refund and ledger by every door", async () => {
    const run = async (shop: Shop, door: Door) => {
      // A line the rules take back opened, on an order paid by card: what it is worth is the rules' own figure.
      const pick = marketReturnCases(shop.rows).find((c) => c.refused === null)!;
      const who = shop.byEmail(pick.email);
      const drive = await driverFor(shop, door, who);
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
      const write = entries.find((e) => e.kind === "write");
      expect(write).toMatchObject({ entity: { type: "return", id: "RT-70001" }, subject: { type: "order", id: pick.orderId }, actor: who.email.toLowerCase(), door });
      return { made, order, acts: kept(entries, door).acts };
    };
    const rest = await run(await store.workspace(), "rest");
    expect(rest.acts[0]).toBe("write return create ok about order");
    for (const door of ["mcp", "page", "webmcp"] as const) expect([door, await run(await store.workspace(), door)]).toEqual([door, rest]);
  }, 180_000);
});
