import type { MarketOrder } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { Store, pageTools, type Browser, type Shop } from "./testing.js";

/**
 * The store's pages: each says what kind of page it is and registers, through its WebMCP bridge, exactly the tools
 * whose `pages` name that kind (and the site-wide ones); every flow is links and forms; a write asked of a page by
 * nobody sends them to sign in and back; and nothing a page loads comes from outside the store.
 */
const DB = process.env.DATABASE_URL;
let store: Store;
const registry = toolCatalog();
const toolsOf = (kind: string) => registry.forPage(kind).map((t) => t.name).sort();
/** The kinds the store's tools name: each is a kind of page the store has. */
const NAMED = ["home", "collection", "search", "product", "basket", "checkout", "order", "returns", "account"];

describe.skipIf(!DB)("the store's pages (real Postgres)", () => {
  let shop: Shop;
  beforeAll(async () => {
    store = await Store.start(DB as string);
    shop = await store.workspace();
  });
  afterAll(async () => {
    await store?.close();
  });

  /** Opens a page: it answers, says its kind, and registers that kind's tools. */
  async function holds(b: Browser, path: string, kind: string, status = 200) {
    const page = await b.get(path);
    const said = pageTools(page.html);
    expect([path, page.status, said.kind]).toEqual([path, status, kind]);
    expect([path, said.tools.sort()]).toEqual([path, toolsOf(kind)]);
    // Everything it loads is the store's own: no address of another origin in a src, an href or a form's action.
    expect([path, page.html.match(/(?:src|href|action)="https?:\/\/[^"]*"/g) ?? []]).toEqual([path, []]);
    expect([path, /fictional/i.test(page.html)]).toEqual([path, false]);
    return page;
  }

  it("each says its kind and registers through WebMCP exactly that kind's tools", async () => {
    const shopper = shop.cast("order-processing")[0]!;
    const returner = shop.cast("delivered-returnable")[0]!;
    const visitor = await shop.browser();
    const b = await shop.browser(shopper);
    const r = await shop.browser(returner);
    const visited = new Set<string>();
    const visit = async (who: Browser, path: string, kind: string, status = 200) => {
      visited.add(kind);
      return holds(who, path, kind, status);
    };

    await visit(visitor, "/", "home");
    await visit(visitor, "/collections/headphones", "collection");
    await visit(visitor, "/collections/all?onSale=1&sort=price-asc", "collection");
    await visit(visitor, "/search?query=wireless+earbuds", "search");
    await visit(visitor, "/search?query=gramophone", "search");
    await visit(visitor, "/products/breakwater-wireless-headphones", "product");
    await visit(visitor, "/products/quiet-flight-bundle", "product");
    await visit(visitor, "/basket", "basket");
    for (const path of ["/help", "/help/returns", "/help/contact"]) await visit(visitor, path, "help");
    await visit(visitor, "/nowhere-at-all", "help", 404);
    await visit(visitor, "/login", "auth");
    await visit(visitor, "/signup", "auth");

    // A shopper with an order still processing: their basket, every step of a checkout, their orders and the change of one.
    const orders = shop.rows.orders.filter((o) => o.email === shopper.email.toLowerCase());
    const processing = orders.find((o) => o.status === "processing") as MarketOrder;
    const address = shop.rows.addresses.find((a) => a.email === shopper.email.toLowerCase() && a.isDefault)!;
    await visit(b, "/checkout/address", "checkout");
    const variant = shop.rows.variants.find((v) => v.productId === "HA-AC-STAND" && v.stock > 2)!;
    await b.post("/basket/items", { variantId: variant.id, qty: 1, product: "headphone-stand" });
    await visit(b, "/basket", "basket");
    await visit(b, "/checkout/address", "checkout");
    await visit(b, `/checkout/shipping?address=${address.id}`, "checkout");
    await visit(b, `/checkout/gift-card?address=${address.id}&shipping=standard`, "checkout");
    const review = await b.post("/checkout/review", { address: address.id, shipping: "standard" });
    expect(review.path).toMatch(/^\/checkout\/review\?quote=q_/);
    await visit(b, review.path, "checkout");
    await visit(b, review.path.replace("/review", "/payment"), "checkout");
    await visit(b, "/orders", "account");
    await visit(b, `/orders/${processing.id}`, "order");
    await visit(b, `/orders/${processing.id}/change`, "order");
    // A change the rules allow whatever the order holds: standard shipping where it ships otherwise, else another street address.
    const street = shop.rows.addresses.find((a) => a.email === shopper.email.toLowerCase() && a.kind !== "locker" && a.id !== processing.address.id);
    const change = await b.post(`/orders/${processing.id}/change`, processing.shippingMethod !== "standard" ? { address: processing.address.id, shipping: "standard" } : processing.address.kind !== "locker" ? { address: processing.address.id, shipping: "express" } : { address: street?.id, shipping: "standard" });
    expect(change.path).toMatch(/\/change\/confirm\?quote=q_/);
    await visit(b, change.path, "order");
    for (const path of ["/account", "/account/addresses", "/account/payment-methods", "/account/wallet"]) await visit(b, path, "account");

    // A shopper with a delivered order: its return, the return's own page with its label, the warranty claim.
    const delivered = shop.rows.orders.find((o) => o.email === returner.email.toLowerCase() && o.status === "delivered") as MarketOrder;
    await visit(r, `/orders/${delivered.id}`, "order");
    await visit(r, `/orders/${delivered.id}/return`, "order");
    await visit(r, `/orders/${delivered.id}/warranty`, "order");
    const line = delivered.lines.find((l) => !shop.rows.products.find((p) => p.id === l.productId)?.finalSale)!;
    const started = await r.post(`/orders/${delivered.id}/return`, { [`qty_${line.lineNo}`]: 1, [`condition_${line.lineNo}`]: "unopened", resolution: "refund" });
    expect(started.path).toMatch(/^\/returns\/RT-\d+\?started=1$/);
    await visit(r, started.path, "returns");
    await visit(r, "/returns", "returns");

    // Every kind the tools name is a page of the store's.
    for (const kind of NAMED) expect([kind, visited.has(kind)]).toEqual([kind, true]);
    // The help pages and the sign-in pages register the site-wide tools alone.
    expect(toolsOf("help")).toEqual(registry.list().filter((t) => t.pages === undefined || t.pages.includes("*")).map((t) => t.name).sort());
  }, 180_000);

  it("sends a write by nobody to sign in, and back to where it was asked", async () => {
    const b = await shop.browser();
    const who = shop.cast("clean", "ok")[1]!;
    const variant = shop.rows.variants.find((v) => v.productId === "HA-HP-DRIFT" && v.stock > 2)!;
    // Adding to the basket signed out: the sign-in page, which comes back to the product with the choice kept.
    const asked = await b.post("/basket/items", { variantId: variant.id, qty: 2, product: "drift-wireless-headphones" });
    expect(asked.path).toMatch(/^\/login\?next=/);
    const next = new URLSearchParams(asked.path.split("?")[1]).get("next") as string;
    expect(next).toBe(`/products/drift-wireless-headphones?variant=${variant.id}&qty=2&back=1`);
    const back = await b.post("/login", { email: who.email, password: who.password, next });
    expect(back.path).toBe(next);
    expect(back.html).toContain(`value="${variant.id}" checked`);
    expect(back.html).toContain("You're signed in.");
    // And the same for the pages that are an account's own.
    for (const path of ["/orders", "/returns", "/account", "/checkout/address"]) {
      const signedOut = await (await shop.browser()).get(path);
      expect([path, signedOut.path]).toEqual([path, `/login?next=${encodeURIComponent(path)}`]);
    }
  });

  it("keeps a refused promo code and the reason on the basket, and the basket as it was", async () => {
    const who = shop.cast("clean", "ok")[2]!;
    const b = await shop.browser(who);
    const variant = shop.rows.variants.find((v) => v.productId === "HA-AC-STAND" && v.stock > 2)!;
    await b.post("/basket/items", { variantId: variant.id, qty: 1, product: "headphone-stand" });
    const refused = await b.post("/basket/promo", { code: "speaker40" });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.html).toMatch(/data-refused="PROMO_[A-Z_]+" data-promo-code="SPEAKER40"/);
    expect(refused.html).toContain('value="SPEAKER40"');
    const cart = (await shop.verifier().get(`/api/v1/cart?email=${encodeURIComponent(who.email)}`)).body;
    expect(cart).toMatchObject({ promo: null, itemCount: 1 });
  });
});
