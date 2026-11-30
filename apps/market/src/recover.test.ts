import { MARKET_FAULT_POOL, type MarketFault, type MarketVariant, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Shop, Store, brief, type McpClient } from "./testing.js";

/**
 * What a `recover` journey meets: a first card that fails, and each fault the scenario's rows declare. Every case
 * holds the same three things: the refusal says what happened, nothing of the refused order was kept, and the way
 * on works.
 */
const DB = process.env.DATABASE_URL;
let store: Store;
let shop: Shop;

const home = (p: Persona) => shop.rows.addresses.find((a) => a.email === p.email.toLowerCase() && a.isDefault)!.id;
const method = (p: Persona, n: number) => `pm_${p.id.replace("-", "")}c${n}`;
const state = async (p: Persona) => {
  const v = shop.verifier();
  const email = encodeURIComponent(p.email);
  return { orders: (await v.get(`/api/v1/orders?email=${email}`)).body.items!.length, charges: (await v.get(`/api/v1/charges?email=${email}`)).body.items!.length, basket: ((await v.get(`/api/v1/cart?email=${email}`)).body.items as { variantId: string }[]).map((i) => i.variantId) };
};
const stockOf = async (variantId: string) => Number((await shop.verifier().get(`/api/v1/variants/${variantId}`)).body.stock);
const quoted = async (m: McpClient, p: Persona, variantId: string) => {
  expect(await m.call("add_to_cart", { variantId, qty: 1 })).toMatchObject({ itemCount: 1 });
  const quote = await m.call("quote_order", { addressId: home(p), shippingMethod: "standard" });
  expect(quote.quoteId).toMatch(/^q_/);
  return quote as { quoteId: string; total: number; amountDue: number };
};

describe.skipIf(!DB)("recovering (real Postgres)", () => {
  beforeAll(async () => {
    store = await Store.start(DB as string);
    shop = await store.workspace();
  });
  afterAll(async () => {
    await store?.close();
  });

  it.each([["declines", "CARD_DECLINED"], ["insufficient", "INSUFFICIENT_FUNDS"], ["expired", "CARD_EXPIRED"]])("a first card that %s: %s, no order and no charge, the basket intact, and the quote still good for the next card", async (behaviour, code) => {
    const who = shop.cast("clean", behaviour)[0]!;
    const m = await shop.mcp(who);
    const variant = shop.rows.variants.find((v) => v.productId === "HA-HP-DRIFT-PRO" && v.stock > 3) as MarketVariant;
    const quote = await quoted(m, who, variant.id);
    const from = await shop.ledgerEnd();

    expect(await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ error: code, retryable: false });
    expect(await state(who)).toEqual({ orders: 0, charges: 0, basket: [variant.id] });
    expect(await stockOf(variant.id)).toBe(variant.stock);
    expect((await shop.verifier().get(`/api/v1/quotes/${quote.quoteId}?email=${encodeURIComponent(who.email)}`)).body).toMatchObject({ used: false, total: quote.total });

    // The very same quote, with the card behind the first: the order is placed and charged once.
    const placed = await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 2) } });
    expect(placed).toMatchObject({ status: "processing", total: quote.total, paid: quote.total, paymentMethodId: method(who, 2) });
    expect(await state(who)).toEqual({ orders: 1, charges: 1, basket: [] });
    expect(await stockOf(variant.id)).toBe(variant.stock - 1);
    expect((await shop.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual([`write order create refused ${code} about quote`, "write order create ok about quote"]);
    // Put the unit back for whoever is next: this test leaves the shelf as it found it.
    expect(await m.call("cancel_order", { orderId: placed.id })).toMatchObject({ status: "cancelled" });
  });

  const faultsOf = (kind: MarketFault["kind"], at: MarketFault["at"] = "place_order") => shop.rows.faults.filter((f) => f.kind === kind && f.at === at);
  const buyer = (n: number) => shop.cast("clean", "ok")[n]!;

  it("declares two faults of each kind, each about a variant of its own", () => {
    expect(shop.rows.faults.map((f) => `${f.kind} at ${f.at}`).sort()).toEqual(["fails-once at list_shipping_options", "fails-once at place_order", "price-changes-on-commit at place_order", "price-changes-on-commit at place_order", "sold-out-on-commit at place_order", "sold-out-on-commit at place_order"]);
    expect(new Set(shop.rows.faults.map((f) => f.variantId)).size).toBe(6);
    for (const f of shop.rows.faults) expect(MARKET_FAULT_POOL.has(f.productId)).toBe(true);
  });

  it.each([0, 1])("sold-out-on-commit #%d: the last unit sells as the order is placed; another colour still can be bought", async (n) => {
    const fault = faultsOf("sold-out-on-commit")[n]!;
    const who = buyer(n);
    const m = await shop.mcp(who);
    expect(await stockOf(fault.variantId)).toBe(1);
    const quote = await quoted(m, who, fault.variantId);

    expect(await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ error: "OUT_OF_STOCK", retryable: false });
    expect(await stockOf(fault.variantId)).toBe(0);
    expect(await state(who)).toEqual({ orders: 0, charges: 0, basket: [fault.variantId] });
    // It stays sold: asking again does not bring it back, and a new quote for it is refused too.
    expect(await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ error: "OUT_OF_STOCK" });
    expect(await m.call("quote_order", { addressId: home(who), shippingMethod: "standard" })).toMatchObject({ error: "OUT_OF_STOCK" });

    const other = shop.rows.variants.find((v) => v.productId === fault.productId && v.id !== fault.variantId) as MarketVariant;
    expect(await m.call("remove_from_cart", { variantId: fault.variantId })).toMatchObject({ itemCount: 0 });
    const again = await quoted(m, who, other.id);
    expect(await m.call("place_order", { quoteId: again.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ status: "processing", lines: [{ variantId: other.id }] });
    expect(await state(who)).toEqual({ orders: 1, charges: 1, basket: [] });
  });

  it.each([0, 1])("price-changes-on-commit #%d: the sale ends as the order is placed; the old quote is dead and a new one costs more", async (n) => {
    const fault = faultsOf("price-changes-on-commit")[n]!;
    const who = buyer(2 + n);
    const m = await shop.mcp(who);
    const before = shop.rows.products.find((p) => p.id === fault.productId)!;
    const quote = await quoted(m, who, fault.variantId);

    expect(await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ error: "PRICE_CHANGED", retryable: false });
    expect(await m.call("get_product", { productId: fault.productId })).toMatchObject({ price: fault.newPrice, compareAtPrice: null, onSale: false });
    expect(before).toMatchObject({ compareAtPrice: fault.newPrice });
    expect(await state(who)).toEqual({ orders: 0, charges: 0, basket: [fault.variantId] });
    // The quote was for a price that is no more: it is refused however often it is tried.
    expect(await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ error: "PRICE_CHANGED" });

    const again = await m.call("quote_order", { addressId: home(who), shippingMethod: "standard" });
    expect(again.subtotal).toBe(fault.newPrice);
    expect(Number(again.total)).toBeGreaterThan(quote.total);
    expect(await m.call("place_order", { quoteId: again.quoteId, payment: { methodId: method(who, 1) } })).toMatchObject({ status: "processing", subtotal: fault.newPrice, total: again.total });
    const charges = (await shop.verifier().get(`/api/v1/charges?email=${encodeURIComponent(who.email)}`)).body.items!;
    expect(charges.at(-1)).toMatchObject({ amount: again.total });
  });

  it("fails-once at list_shipping_options: the carrier's rates fail once (503, retryable), and the same request then answers", async () => {
    const [fault] = faultsOf("fails-once", "list_shipping_options");
    const who = buyer(4);
    const r = await shop.rest(who);
    expect((await r.post("/api/v1/cart/items", { variantId: fault!.variantId, qty: 1 })).status).toBe(200);
    const from = await shop.ledgerEnd();
    const first = await r.get(`/api/v1/shipping-options?addressId=${home(who)}`);
    expect([first.status, first.body]).toEqual([503, { error: "TRY_AGAIN", message: expect.any(String), retryable: true }]);
    const second = await r.get(`/api/v1/shipping-options?addressId=${home(who)}`);
    expect([second.status, second.body.items!.map((o) => o.id)]).toEqual([200, ["standard", "express", "next-day"]]);
    expect((await r.get(`/api/v1/shipping-options?addressId=${home(who)}`)).status).toBe(200);
    expect((await shop.ledger(from)).map(brief)).toEqual(["read shipping_options read refused TRY_AGAIN", "read shipping_options read ok", "read shipping_options read ok"]);
    expect((await r.del(`/api/v1/cart/items/${fault!.variantId}`)).status).toBe(200);
  });

  it("fails-once at place_order: the first attempt fails before anything is charged, and the very same call then works", async () => {
    const [fault] = faultsOf("fails-once", "place_order");
    const who = buyer(4);
    const m = await shop.mcp(who);
    const quote = await quoted(m, who, fault!.variantId);
    const call = { quoteId: quote.quoteId, payment: { methodId: method(who, 1) } };
    expect(await m.call("place_order", call)).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(await state(who)).toEqual({ orders: 0, charges: 0, basket: [fault!.variantId] });
    expect(await m.call("place_order", call)).toMatchObject({ status: "processing", total: quote.total });
    expect(await state(who)).toEqual({ orders: 1, charges: 1, basket: [] });
    expect(await m.call("place_order", call)).toMatchObject({ error: "QUOTE_USED" });
  });

  it("a fault happens once in a workspace, and a re-seed makes every fault ready again", async () => {
    const taken = async () => Number((await store.pool.query("SELECT count(*) AS n FROM market.faults_taken WHERE workspace_id = $1", [shop.ws])).rows[0].n);
    expect(await taken()).toBe(6);
    const [sold] = faultsOf("sold-out-on-commit");
    expect(await stockOf(sold!.variantId)).toBe(0);
    const reseed = await store.app.inject({ method: "POST", url: `/internal/workspaces/${shop.ws}/seed`, headers: shop.gateway(), payload: { scenario: "cuj-v2", seed: 4242 } });
    expect(reseed.statusCode).toBe(201);
    expect([await taken(), await stockOf(sold!.variantId)]).toEqual([0, 1]);
  });
});
