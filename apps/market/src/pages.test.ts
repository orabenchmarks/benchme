import type { MarketOrder, Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { Store, pageTools, type Browser, type Shop } from "./testing.js";

/**
 * The store's pages: each says what kind of page it is and registers, through its WebMCP bridge, exactly the tools
 * whose `pages` name that kind (and the site-wide ones); every flow is links and forms; a write asked of a page by
 * nobody sends them to sign in and back; nothing a page loads comes from outside the store; what the pages read to
 * show themselves changes nothing; and a card typed in pays while another card left empty is answered with the form.
 */
const DB = process.env.DATABASE_URL;
let store: Store;
const registry = toolCatalog();
const toolsOf = (kind: string) => registry.forPage(kind).map((t) => t.name).sort();
/** The kinds the store's tools name: each is a kind of page the store has. */
const NAMED = [...new Set(registry.list().flatMap((t) => t.pages ?? []))].filter((kind) => kind !== "*");
/** The kinds with nothing of their own to do, only links to where it is done: they register the site-wide tools alone. */
const SITE_WIDE_ONLY = ["home", "collection", "search", "help", "auth"];
/** A persona's saved card that pays, by the id the store's rows give it. */
const goodCard = (p: Persona) => `pm_${p.id.replace("-", "")}c${p.cards.findIndex((c) => c.behaviour === "ok") + 1}`;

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
    expect([...NAMED].sort()).toEqual(["account", "basket", "checkout", "order", "product", "returns"]);
    for (const kind of [...NAMED, ...SITE_WIDE_ONLY]) expect([kind, visited.has(kind)]).toEqual([kind, true]);
    // The home page, the lists, the help pages and the sign-in pages register the site-wide tools alone.
    const siteWide = registry.list().filter((t) => t.pages === undefined || t.pages.includes("*")).map((t) => t.name).sort();
    for (const kind of SITE_WIDE_ONLY) expect([kind, toolsOf(kind)]).toEqual([kind, siteWide]);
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

  /**
   * The reads the pages added to the store's services (the header's count, a quote or a change shown again): they
   * change nothing. A quote opened twice is still there to be placed, a change opened twice is still there to be
   * made, the ledger shows only reads in between, and neither is anyone else's to open.
   */
  it("shows what it reads without using it up: the header's count is the cart's, and a quote or a change opened twice is still there to use, its owner's alone", async () => {
    const [who, someone] = [shop.cast("clean", "ok")[3]!, shop.cast("clean", "ok")[4]!];
    const b = await shop.browser(who);
    const other = await shop.browser(someone);
    const stand = shop.rows.variants.find((v) => v.productId === "HA-AC-STAND" && v.stock > 3)!;
    await b.post("/basket/items", { variantId: stand.id, qty: 2, product: "headphone-stand" });
    expect((await shop.verifier().get(`/api/v1/cart?email=${encodeURIComponent(who.email)}`)).body).toMatchObject({ itemCount: 2 });
    expect((await b.get("/")).html).toContain('data-basket-count="2"');

    // An order's quote: the review and the payment steps show it, the ledger records reads only, and it is placed after.
    const address = shop.rows.addresses.find((a) => a.email === who.email.toLowerCase() && a.isDefault)!;
    const review = await b.post("/checkout/review", { address: address.id, shipping: "standard" });
    const quote = new URLSearchParams(review.path.split("?")[1]).get("quote") as string;
    let since = await shop.ledgerEnd();
    for (const path of [review.path, review.path.replace("/review", "/payment"), review.path]) expect([path, (await b.get(path)).html.includes(`data-quote-id="${quote}"`)]).toEqual([path, true]);
    const theirs = await other.get(review.path);
    expect([theirs.status, /data-refused="QUOTE_[A-Z_]+"/.test(theirs.html), theirs.html.includes(`data-quote-id="${quote}"`)]).toEqual([404, true, false]);
    expect((await shop.ledger(since)).filter((e) => e.kind !== "auth" && e.kind !== "read")).toEqual([]);
    const placed = await b.post("/checkout/place", { quote, method: goodCard(who) });
    expect(placed.path).toMatch(/^\/orders\/[A-Z0-9-]+\/confirmed$/);

    // A change to an order: its confirmation shows the quote, twice, to its owner alone; and the change is made after.
    const changer = shop.cast("order-processing")[1]!;
    const c = await shop.browser(changer);
    const order = shop.rows.orders.find((o) => o.email === changer.email.toLowerCase() && o.status === "processing") as MarketOrder;
    const asked = await c.post(`/orders/${order.id}/change`, order.shippingMethod !== "standard" ? { address: order.address.id, shipping: "standard" } : order.address.kind !== "locker" ? { address: order.address.id, shipping: "express" } : { address: shop.rows.addresses.find((a) => a.email === changer.email.toLowerCase() && a.kind !== "locker" && a.id !== order.address.id)?.id, shipping: "standard" });
    const changeQuote = new URLSearchParams(asked.path.split("?")[1]).get("quote") as string;
    since = await shop.ledgerEnd();
    for (let i = 0; i < 2; i++) expect((await c.get(asked.path)).html).toContain(`data-quote-id="${changeQuote}"`);
    expect((await other.get(asked.path)).status).toBe(404);
    expect((await shop.ledger(since)).filter((e) => e.kind !== "auth" && e.kind !== "read")).toEqual([]);
    const made = await c.post(`/orders/${order.id}/change/confirm`, { quote: changeQuote, method: goodCard(changer) });
    expect(made.path).toBe(`/orders/${order.id}?did=changed`);
    // Used now: opened again, it says so.
    expect((await c.get(asked.path)).html).toMatch(/data-refused="QUOTE_[A-Z_]+"/);
  });

  /**
   * Paying with a card typed in under "another card": the fields are never `required` in the markup (a browser would
   * refuse to send a saved card's payment with them empty), so another card left empty is answered by the store with
   * the form and what it lacks, the price still held; typed in, it pays.
   */
  it("pays with a card typed in, and answers another card left empty with the form and what it lacks", async () => {
    const who = shop.cast("clean", "ok")[0]!;
    const b = await shop.browser(who);
    const notRequired = (html: string, block: RegExp) => {
      const fields = block.exec(html)?.[0] ?? "";
      expect(fields).toContain("data-required-when-chosen");
      expect(fields).not.toMatch(/\srequired[\s>=]/);
    };
    const stand = shop.rows.variants.find((v) => v.productId === "HA-AC-STAND" && v.stock > 3)!;
    await b.post("/basket/items", { variantId: stand.id, qty: 1, product: "headphone-stand" });
    const address = shop.rows.addresses.find((a) => a.email === who.email.toLowerCase() && a.isDefault)!;
    const review = await b.post("/checkout/review", { address: address.id, shipping: "standard" });
    const quote = new URLSearchParams(review.path.split("?")[1]).get("quote") as string;
    // The new address's fields beside saved ones, and the card's beside saved cards: required only while chosen.
    notRequired((await b.get("/checkout/address")).html, /<div class="form form--grid hd-address-form"[\s\S]*?<\/select><\/div>\s*<\/div>/);
    notRequired((await b.get(`/checkout/payment?quote=${quote}`)).html, /<div class="card-fields">[\s\S]*?<\/div>\s*<\/div>/);
    const empty = await b.post("/checkout/place", { quote, method: "new" });
    expect([empty.status, empty.path, /data-refused="BAD_CARD"/.test(empty.html)]).toEqual([422, "/checkout/place", true]);
    const paid = await b.post("/checkout/place", { quote, method: "new", number: "4242 4242 4242 4242", expMonth: "12", expYear: "2030", cvc: "123" });
    expect(paid.path).toMatch(/^\/orders\/[A-Z0-9-]+\/confirmed$/);
  });
});
