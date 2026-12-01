import { MARKET_RETURNS, MARKET_ROLES, MARKET_SHIPPING, cujV2, marketCatalogProblems, marketMethodId, marketSearch, type MarketOrder } from "@benchme/scenarios";
import { KIT_TOOLS, catalogProblems, catalogText, personaMethodId, toolCatalog as kitCatalog } from "@benchme/site-kit";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { marketTools, toolCatalog } from "./mcp/tools.js";
import { Shop, Store, brief } from "./testing.js";

const DB = process.env.DATABASE_URL;
const here = dirname(fileURLToPath(import.meta.url));
const IMG = join(here, "..", "public", "img");
const ROOT = join(here, "..", "..", "..");
let store: Store;
let shop: Shop;
const q = encodeURIComponent;

/** The store's own tools, in the order they are listed: the contract's eighteen and the eleven the flows needed. */
const OWN = ["search_products", "get_product", "list_product_reviews", "list_policies", "get_policy", "get_cart", "add_to_cart", "update_cart_item", "remove_from_cart", "apply_promo_code", "remove_promo_code", "list_shipping_options", "quote_order", "place_order", "list_orders", "get_order", "cancel_order", "quote_order_change", "change_order", "start_return", "list_returns", "request_warranty_claim", "list_addresses", "add_address", "update_address", "remove_address", "check_gift_card", "list_gift_cards", "get_store_credit"];
const CONTRACT = ["search_products", "get_product", "list_product_reviews", "get_cart", "add_to_cart", "update_cart_item", "remove_from_cart", "apply_promo_code", "list_shipping_options", "quote_order", "place_order", "list_orders", "get_order", "cancel_order", "start_return", "list_addresses", "add_address", "check_gift_card"];
const PAGE_KINDS = ["home", "collection", "search", "product", "basket", "checkout", "order", "returns", "account"];

describe("the store's tools", () => {
  const registry = toolCatalog();
  const tools = registry.list();

  it("are the contract's list, what the flows needed beside it, and the kit's nine", () => {
    expect(tools.map((t) => t.name)).toEqual([...OWN, ...KIT_TOOLS]);
    expect(CONTRACT.filter((name) => !OWN.includes(name))).toEqual([]);
  });

  it("each carry their full metadata, the commerce vertical and an output shape, and make a catalog with no problems", () => {
    expect(catalogProblems(registry)).toEqual([]);
    for (const t of marketTools().list()) expect([t.name, t.vertical, t.output !== undefined, (t.errors ?? []).length > 0 || t.effect === "read"]).toEqual([t.name, "commerce", true, true]);
  });

  it("are the catalog file compose/specs/tools/market.json, to the byte", () => {
    expect(readFileSync(join(ROOT, "compose", "specs", "tools", "market.json"), "utf8")).toBe(catalogText(kitCatalog("market", registry)));
  });

  it("are registered on page kinds the site has: the site-wide ones on every page, each other on the pages a person can do it on, and no other", () => {
    for (const t of tools) for (const page of t.pages ?? []) expect([t.name, page === "*" || PAGE_KINDS.includes(page)]).toEqual([t.name, true]);
    const siteWide = ["search_products", "list_policies", "get_policy", "get_cart", ...KIT_TOOLS];
    expect(tools.filter((t) => t.pages?.includes("*")).map((t) => t.name)).toEqual(siteWide);
    // What a page of each kind registers beside the site-wide tools: a tool for each form it has and each record or
    // list it shows as its own. A page that only links to where a thing is done (a list's cards, the checkout's
    // "Edit basket", the orders list) does not register the doing of it.
    const own = (kind: string) => registry.forPage(kind).map((t) => t.name).filter((name) => !siteWide.includes(name));
    expect(Object.fromEntries(PAGE_KINDS.map((kind) => [kind, own(kind)]))).toEqual({
      home: [],
      collection: [],
      search: [],
      product: ["get_product", "list_product_reviews", "add_to_cart"],
      basket: ["add_to_cart", "update_cart_item", "remove_from_cart", "apply_promo_code", "remove_promo_code"],
      checkout: ["list_shipping_options", "quote_order", "place_order", "list_addresses", "add_address", "check_gift_card", "list_gift_cards", "get_store_credit"],
      order: ["get_order", "cancel_order", "quote_order_change", "change_order", "start_return", "list_returns", "request_warranty_claim", "list_addresses"],
      returns: ["list_returns"],
      account: ["list_orders", "list_addresses", "add_address", "update_address", "remove_address", "check_gift_card", "list_gift_cards", "get_store_credit"],
    });
  });

  it("take no email but to open an account, and no price to commit, change or undo with", () => {
    const takes = (name: string) => Object.keys(registry.get(name)!.input);
    expect(tools.filter((t) => takes(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    const moving = tools.filter((t) => t.effect === "commit" || t.effect === "change" || t.effect === "undo" || t.effect === "quote");
    expect(moving.flatMap((t) => takes(t.name)).filter((arg) => /price|amount|total|email|customer/i.test(arg))).toEqual([]);
    expect(takes("place_order")).toEqual(["quoteId", "payment"]);
  });

  it("say what they do and leave the store's policies to its help pages: no figure of a policy is in a description", () => {
    // A window in days, a fee, a threshold or a cut-off would be a digit: the descriptions have none.
    for (const t of marketTools().list()) expect([t.name, /\d/.test(t.description), /fictional/i.test(t.description)]).toEqual([t.name, false, false]);
  });
});

describe("the photographs", () => {
  const manifest = JSON.parse(readFileSync(join(IMG, "manifest.json"), "utf8")) as { file: string; source: string; license: string; creator: string }[];

  it("are bundled, each with its provenance and a licence the store may use, and the manifest lists no file that is not there", () => {
    const files = readdirSync(IMG).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4)).sort();
    expect(manifest.map((m) => m.file).sort()).toEqual(files);
    for (const m of manifest) {
      expect([m.file, ["cc0", "pdm"].includes(m.license), /^https:\/\//.test(m.source)]).toEqual([m.file, true, true]);
      expect(statSync(join(IMG, `${m.file}.jpg`)).size).toBeGreaterThan(1000);
    }
  });

  it("hold the storefront's, the same files with the same provenance, and the store's own beside them", () => {
    const from = join(ROOT, "apps", "shops", "public", "img", "halden");
    const theirs = JSON.parse(readFileSync(join(from, "manifest.json"), "utf8")) as typeof manifest;
    for (const m of theirs) expect(manifest.find((x) => x.file === m.file)).toEqual(m);
    for (const m of theirs) expect(readFileSync(join(IMG, `${m.file}.jpg`)).equals(readFileSync(join(from, `${m.file}.jpg`)))).toBe(true);
    // Every photograph is listed with how it was fetched (tools/fetch-images.mjs market), the storefront's included.
    const listed = JSON.parse(readFileSync(join(here, "..", "tools", "images.json"), "utf8")) as { file: string }[];
    expect(listed.map((e) => e.file).sort()).toEqual(manifest.map((m) => m.file).sort());
  });
});

describe("the situations page (apps/market/docs/situations.md)", () => {
  const page = readFileSync(join(here, "..", "docs", "situations.md"), "utf8");
  const seeded = cujV2.generate(4242);
  const rows = seeded.market;

  it("names, role by role, the personas who have that role at seed 4242", () => {
    for (const role of MARKET_ROLES) {
      const line = page.split("\n").find((l) => l.startsWith(`| \`${role}\` |`));
      expect([role, line !== undefined]).toEqual([role, true]);
      const cells = (line as string).split("|");
      expect([role, Number(cells[2])]).toEqual([role, seeded.personas.filter((p) => rows.personaRoles[p.id] === role).length]);
      expect([role, [...new Set((cells.at(-2) as string).match(/p-\d{3}/g))].sort()]).toEqual([role, seeded.personas.filter((p) => rows.personaRoles[p.id] === role).map((p) => p.id)]);
    }
  });

  it("names only orders, products, variants, addresses, gift cards and codes the rows hold at that seed", () => {
    const known = new Set([...rows.orders.map((o) => o.id), ...rows.products.map((p) => p.id), ...rows.variants.map((v) => v.id), ...rows.addresses.map((a) => a.id), ...rows.giftCards.map((g) => g.code), ...rows.promos.map((p) => p.code)]);
    const named = page.match(/\bHA-\d{5}\b|\bHA-(?:HP|EB|SP|AC|BU)-[A-Z0-9-]*[A-Z0-9]|\baddr_p\d{3}_[a-z]+|\bHALD-[A-Z0-9]{4}-[A-Z0-9]{4}|\b(?:WELCOME10|HALDEN20|SPRING15|SHIPFREE|SOUND5|SPEAKER40|WINTER25|SUMMER30)\b/g) ?? [];
    expect(named.length).toBeGreaterThan(100);
    expect([...new Set(named)].filter((id) => !known.has(id))).toEqual([]);
  });
});

describe.skipIf(!DB)("the store, seeded (real Postgres)", () => {
  beforeAll(async () => {
    store = await Store.start(DB as string);
    shop = await store.workspace();
  });
  afterAll(async () => {
    await store?.close();
  });

  it("the catalogue passes its check, and every photograph a product or variant names is bundled", () => {
    expect(marketCatalogProblems(shop.rows)).toEqual([]);
    const named = new Set([...shop.rows.products.map((p) => p.image), ...shop.rows.variants.map((v) => v.image), ...shop.rows.collections.map((c) => c.hero)]);
    for (const path of named) expect([path, existsSync(join(here, "..", "public", path))]).toEqual([path, true]);
  });

  it("serves the catalogue the generator made: every product with its variants and stock, paged twelve at a time", async () => {
    const v = shop.visitor();
    const first = await v.get("/api/v1/products?category=headphones");
    expect(first.body.items).toHaveLength(12);
    const rest = await v.get(`/api/v1/products?category=headphones&cursor=${first.body.nextCursor}`);
    expect([...first.body.items!, ...rest.body.items!].map((p) => p.id)).toEqual(marketSearch(shop.rows, { category: "headphones" }).map((p) => p.id));
    expect(rest.body.nextCursor).toBeNull();
    expect((await v.get("/api/v1/products?limit=51")).status).toBe(400);
    expect((await v.get("/api/v1/products?limit=50")).body.items).toHaveLength(50);

    const p = shop.rows.products.find((x) => x.id === "HA-HP-DRIFT")!;
    const detail = (await v.get(`/api/v1/products/${p.slug}`)).body;
    expect(detail).toMatchObject({ ...p, onSale: p.compareAtPrice !== null });
    expect(detail.variants).toEqual(shop.rows.variants.filter((x) => x.productId === p.id).map((x) => expect.objectContaining({ id: x.id, stock: x.stock, price: x.price, backOrderShipsOn: x.backOrderShipsOn })));
    expect((detail.accessories as { id: string }[]).map((a) => a.id)).toEqual(expect.arrayContaining(["HA-AC-CASE", "HA-AC-CUSHIONS-DRIFT"]));
    expect((detail.accessories as { id: string }[]).map((a) => a.id)).not.toContain("HA-AC-CUSHIONS-DRIFT-PRO");
    expect((await v.get("/api/v1/variants?productId=HA-HP-DRIFT")).body.items).toHaveLength(3);
    expect((await v.get("/api/v1/products/HA-NOPE")).status).toBe(404);
  });

  it("shows a product's reviews without the corpus's tag of what they complain about", async () => {
    const reviews = (await shop.visitor().get("/api/v1/products/HA-HP-DRIFT-PRO/reviews")).body;
    const mine = shop.rows.reviews.filter((r) => r.productId === "HA-HP-DRIFT-PRO");
    expect(reviews).toMatchObject({ productId: "HA-HP-DRIFT-PRO", reviewCount: shop.rows.products.find((p) => p.id === "HA-HP-DRIFT-PRO")!.reviewCount });
    expect((reviews.items as { id: string }[]).map((r) => r.id)).toEqual(mine.map((r) => r.id));
    expect(mine.some((r) => r.flaw === "battery")).toBe(true);
    expect(JSON.stringify(reviews)).not.toContain('"flaw"');
    expect(JSON.stringify(reviews)).toContain("Nowhere near 45 hours");
  });

  it("states its policies in its help pages, with the figures its rules use", async () => {
    const m = await shop.mcp();
    const topics = (await m.call("list_policies")).items!.map((p) => p.topic);
    expect(topics).toEqual(["shipping", "returns", "warranty", "promotions", "gift-cards", "orders", "price-match", "stock", "compatibility"]);
    const body = async (topic: string) => String((await m.call("get_policy", { topic })).body);
    const shipping = await body("shipping");
    for (const figure of [`$${MARKET_SHIPPING.standardFee}`, `$${MARKET_SHIPPING.freeStandardOver}.00`, `$${MARKET_SHIPPING.expressFee}`, `$${MARKET_SHIPPING.nextDayFee}`, MARKET_SHIPPING.nextDayCutoffNear, MARKET_SHIPPING.nextDayCutoffFar, "parcel locker", "Brenmoor none"]) expect(shipping).toContain(figure);
    expect(await body("returns")).toContain(`within ${MARKET_RETURNS.windowDays} days`);
    expect(await body("promotions")).toContain("codes cannot be combined");
    expect(await body("price-match")).toContain("We do not match");
    expect(await body("compatibility")).toContain("Drift Ear Cushions fits: Drift Wireless Headphones; Petrel Foldable Headphones.");
    expect((await shop.visitor().get("/api/v1/policies/returns")).body.body).toBe(await body("returns"));
    for (const topic of topics) expect(await body(String(topic))).not.toMatch(/fictional/i);
    expect(await m.call("get_policy", { topic: "_store" })).toMatchObject({ error: "NOT_FOUND" });
  });

  it("gives the 32 personas with an account their account, password, cards and history, and the other 16 nothing", async () => {
    const users = await store.pool.query("SELECT count(*) AS n FROM market.users WHERE workspace_id = $1 AND verified_at IS NOT NULL", [shop.ws]);
    expect(Number(users.rows[0].n)).toBe(32);
    const outsider = shop.cast("no-account")[0]!;
    await expect(shop.rest(outsider)).rejects.toThrow(/sign-in failed/);

    const who = shop.cast("order-processing")[0]!;
    const m = await shop.mcp(who);
    expect(await m.call("get_account")).toMatchObject({ email: who.email, name: who.name, address: who.address });
    const methods = (await m.call("list_payment_methods")).items!;
    expect(methods.map((x) => x.id)).toEqual(who.cards.map((c) => personaMethodId(who.id, c.id)));
    expect(who.cards.map((c) => marketMethodId(who.id, c.id))).toEqual(methods.map((x) => x.id));
    const mine = shop.rows.orders.filter((o) => o.email === who.email.toLowerCase());
    expect((await m.call("list_orders")).items).toEqual([...mine].sort((a, b) => b.placedOn.localeCompare(a.placedOn)));
    expect((await m.call("list_addresses")).items!.map((a) => a.id)).toEqual(shop.rows.addresses.filter((a) => a.email === who.email.toLowerCase()).sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map((a) => a.id));
  });

  it("holds a charge for every seeded order, on the card the order names, so an old order can be refunded like a new one", async () => {
    const v = shop.verifier();
    for (const order of shop.rows.orders.filter((o) => o.chargeId !== null).slice(0, 8)) {
      expect((await v.get(`/api/v1/charges/${order.chargeId}?email=${q(order.email)}`)).body).toMatchObject({ id: order.chargeId, amount: order.paid, refunded: 0, memo: `order ${order.id}`, method: { id: order.paymentMethodId } });
    }
    const charged = await store.pool.query("SELECT count(*) AS n FROM market.charges WHERE workspace_id = $1", [shop.ws]);
    expect(Number(charged.rows[0].n)).toBe(shop.rows.orders.filter((o) => o.chargeId !== null).length);
  });

  it("reads are the signed-in account's own; the verifier names whose; nobody and anybody else are refused", async () => {
    const [who, other] = shop.cast("order-processing");
    const order = shop.rows.orders.find((o) => o.email === who!.email.toLowerCase()) as MarketOrder;
    const [mine, theirs, nobody, verifier] = [await shop.rest(who!), await shop.rest(other!), shop.visitor(), shop.verifier()];
    const from = await shop.ledgerEnd();

    expect((await mine.get(`/api/v1/orders/${order.id}`)).body).toEqual(order);
    expect((await verifier.get(`/api/v1/orders/${order.id}?email=${q(who!.email.toUpperCase())}`)).body).toEqual(order);
    expect((await verifier.get(`/api/v1/orders?email=${q(who!.email)}&status=processing`)).body.items).toEqual([order].filter((o) => o.status === "processing"));
    // One read is the persona's and is in the ledger; the verifier's two are not.
    expect((await shop.ledger(from)).map((e) => `${brief(e)} by ${e.actor} via ${e.door}`)).toEqual([`read order read ok by ${who!.email.toLowerCase()} via rest`]);

    expect((await theirs.get(`/api/v1/orders/${order.id}`)).status).toBe(404);
    expect((await theirs.get(`/api/v1/orders?email=${q(who!.email)}`)).body).toMatchObject({ error: "FORBIDDEN" });
    expect((await nobody.get(`/api/v1/orders/${order.id}`)).status).toBe(401);
    expect((await nobody.get(`/api/v1/orders?email=${q(who!.email)}`)).status).toBe(401);
    expect((await verifier.get(`/api/v1/orders/${order.id}`)).status).toBe(400);
    for (const path of ["/api/v1/cart", "/api/v1/addresses", "/api/v1/returns", "/api/v1/warranty-claims", "/api/v1/gift-cards", "/api/v1/store-credit", "/api/v1/quotes"]) {
      expect([path, (await nobody.get(path)).status, (await mine.get(path)).status, (await verifier.get(`${path}?email=${q(who!.email)}`)).status, (await theirs.get(`${path}?email=${q(who!.email)}`)).status]).toEqual([path, 401, 200, 200, 403]);
    }
    // The verifier reads and never writes; a write by nobody is refused and recorded.
    expect((await verifier.post(`/api/v1/orders/${order.id}/cancel`)).body).toMatchObject({ error: "READ_ONLY" });
    const end = await shop.ledgerEnd();
    expect((await nobody.post("/api/v1/cart/items", { variantId: "HA-HP-DRIFT-BLACK", qty: 1 })).status).toBe(401);
    expect((await shop.ledger(end)).map(brief)).toEqual(["write cart change refused UNAUTHORIZED about variant"]);
    // An MCP tool acts as whoever is signed in; an email offered as who is asking is refused, not followed.
    const m = await shop.mcp(other!);
    expect((await m.call("get_order", { orderId: order.id })).error).toBe("NOT_FOUND");
    expect((await m.call("list_orders", { email: who!.email })).error).toBe("PROTOCOL");
    expect((await (await shop.mcp()).call("get_cart")).error).toBe("UNAUTHORIZED");
  });

  it("serves a home page that carries the store's name and registers the home page's tools through WebMCP", async () => {
    const res = await store.app.inject({ url: "/", headers: shop.gateway() });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Halden Audio");
    const registered = [...res.body.matchAll(/\{"name":"([a-z_]+)"/g)].map((x) => x[1]);
    expect(registered).toEqual(toolCatalog().forPage("home").map((t) => t.name));
    // The home page links to what it shows and has no form but the search: the site-wide tools, and no product's or basket's own.
    expect(registered).toEqual(expect.arrayContaining(["search_products", "get_cart", "sign_in"]));
    for (const elsewhere of ["get_product", "add_to_cart", "place_order"]) expect(registered).not.toContain(elsewhere);
    const listed = await shop.listedTools();
    expect(listed.map((t) => t.name)).toEqual([...OWN, ...KIT_TOOLS]);
    for (const t of listed) expect([t.name, typeof t.title, (t.inputSchema as { additionalProperties?: boolean }).additionalProperties]).toEqual([t.name, "string", false]);
  });
});
