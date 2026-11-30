import { isMarketProblem, marketExpressBlocked, marketGiftCardParts, marketLineRefund, marketPrice, marketPromoNearMisses, marketReturnCases, type MarketOrder, type MarketVariant, type Persona } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Shop, Store, brief, type McpClient } from "./testing.js";

/**
 * The store's rules through its doors, role by role: what each persona's history is for. The rules themselves are
 * tested one field at a time in packages/scenarios (sites2/market); here each is seen to hold where a shopper meets
 * it, with its money, its stock and its ledger entry.
 */
const DB = process.env.DATABASE_URL;
let store: Store;
let shop: Shop;
const q = encodeURIComponent;

const home = (p: Persona) => shop.rows.addresses.find((a) => a.email === p.email.toLowerCase() && a.isDefault)!;
const method = (p: Persona, n = goodCard(p)) => `pm_${p.id.replace("-", "")}c${n}`;
const goodCard = (p: Persona) => p.cards.findIndex((c) => c.behaviour === "ok") + 1;
const variantOf = (productId: string) => shop.rows.variants.find((v) => v.productId === productId && v.stock > 3) as MarketVariant;
const product = (id: string) => shop.rows.products.find((p) => p.id === id)!;
const verifier = () => shop.verifier();
const emptied = async (m: McpClient) => {
  for (const item of ((await m.call("get_cart")).items ?? []) as { variantId: string }[]) await m.call("remove_from_cart", { variantId: item.variantId });
};

describe.skipIf(!DB)("the store's rules through its doors (real Postgres)", () => {
  beforeAll(async () => {
    store = await Store.start(DB as string);
    shop = await store.workspace();
  });
  afterAll(async () => {
    await store?.close();
  });

  it("a gift card pays what it holds and a card pays the rest; cancelling gives each part back where it came from", async () => {
    const part = marketGiftCardParts(shop.rows)[0]!;
    const who = shop.byEmail(part.email);
    const m = await shop.mcp(who);
    const variant = shop.rows.variants.find((v) => v.id === part.examples.at(-1))!;
    await m.call("add_to_cart", { variantId: variant.id, qty: 1 });
    expect(await (await shop.mcp()).call("check_gift_card", { code: part.code.toLowerCase() })).toEqual({ code: part.code, initialBalance: part.balance, balance: part.balance });

    const quote = await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard", giftCardCode: part.code });
    const due = Math.round((Number(quote.total) - part.balance) * 100) / 100;
    expect(quote).toMatchObject({ giftCardCode: part.code, giftCardApplied: part.balance, amountDue: due });
    const order = await m.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(who) } });
    expect(order).toMatchObject({ giftCardApplied: part.balance, paid: due, total: quote.total });
    expect((await verifier().get(`/api/v1/gift-cards/${part.code}`)).body).toMatchObject({ balance: 0 });
    expect((await verifier().get(`/api/v1/charges/${order.chargeId}?email=${q(who.email)}`)).body).toMatchObject({ amount: due });
    // The emptied card pays for nothing more, and a code that is none is none.
    await m.call("add_to_cart", { variantId: variant.id, qty: 1 });
    expect(await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard", giftCardCode: part.code })).toMatchObject({ error: "GIFT_CARD_EMPTY" });
    expect(await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard", giftCardCode: "HALD-NOPE-NOPE" })).toMatchObject({ error: "UNKNOWN_GIFT_CARD" });
    await emptied(m);

    expect(await m.call("cancel_order", { orderId: order.id })).toMatchObject({ status: "cancelled", refunded: due });
    expect((await verifier().get(`/api/v1/gift-cards?email=${q(who.email)}`)).body.items).toEqual(expect.arrayContaining([{ code: part.code, initialBalance: part.balance, balance: part.balance }]));
    expect((await verifier().get(`/api/v1/charges/${order.chargeId}?email=${q(who.email)}`)).body).toMatchObject({ refunded: due });
  });

  it("store credit pays before the card when asked to, and not when not", async () => {
    const who = shop.cast("store-credit")[0]!;
    const credit = shop.rows.storeCredits.find((c) => c.email === who.email.toLowerCase())!.balance;
    const m = await shop.mcp(who);
    expect(await m.call("get_store_credit")).toEqual({ email: who.email.toLowerCase(), balance: credit });
    const variant = variantOf("HA-HP-BREAKWATER");
    await m.call("add_to_cart", { variantId: variant.id, qty: 1 });
    const plain = await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard" });
    const withCredit = await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard", useStoreCredit: true });
    expect(plain).toMatchObject({ storeCreditApplied: 0, amountDue: plain.total });
    expect(withCredit).toMatchObject({ total: plain.total, storeCreditApplied: credit, amountDue: Math.round((Number(plain.total) - credit) * 100) / 100 });
    const order = await m.call("place_order", { quoteId: withCredit.quoteId, payment: { methodId: method(who) } });
    expect(order).toMatchObject({ storeCreditApplied: credit, paid: withCredit.amountDue });
    expect(await m.call("get_store_credit")).toMatchObject({ balance: 0 });
    // The other quote was for the same basket, which is now an order: it is no longer the basket.
    expect(await m.call("place_order", { quoteId: plain.quoteId, payment: { methodId: method(who) } })).toMatchObject({ error: "BASKET_CHANGED" });
    expect(await m.call("cancel_order", { orderId: order.id })).toMatchObject({ status: "cancelled" });
    expect(await m.call("get_store_credit")).toMatchObject({ balance: credit });
  });

  it("a promo code: one per order, good only on what it covers, on its dates, and from its minimum spend", async () => {
    const who = shop.cast("clean", "ok")[0]!;
    const m = await shop.mcp(who);
    const near = marketPromoNearMisses(shop.rows).find((n) => n.code === "SPRING15")!;
    await m.call("add_to_cart", { variantId: near.variantId, qty: 1 });
    const from = await shop.ledgerEnd();
    // A little short of the minimum: refused, saying by how much; with the top-up it works.
    const short = await m.call("apply_promo_code", { code: "SPRING15" });
    expect(short).toMatchObject({ error: "PROMO_MIN_SPEND" });
    expect(String(short.message)).toContain(`$${near.shortBy.toFixed(2)} short`);
    expect((await m.call("get_cart")).promo).toBeNull();
    expect(await m.call("apply_promo_code", { code: "WINTER25" })).toMatchObject({ error: "PROMO_EXPIRED" });
    expect(await m.call("apply_promo_code", { code: "SUMMER30" })).toMatchObject({ error: "PROMO_NOT_YET_VALID" });
    expect(await m.call("apply_promo_code", { code: "SPEAKER40" })).toMatchObject({ error: "PROMO_NOT_APPLICABLE" });
    expect(await m.call("apply_promo_code", { code: "HALDEN99" })).toMatchObject({ error: "UNKNOWN_PROMO" });
    await m.call("add_to_cart", { variantId: near.topUps[0], qty: 1 });
    expect(await m.call("apply_promo_code", { code: "SPRING15" })).toMatchObject({ promo: { code: "SPRING15", applies: true } });
    // A second code is refused while the first is on the basket, and the first stays.
    expect(await m.call("apply_promo_code", { code: "WELCOME10" })).toMatchObject({ error: "PROMO_ALREADY_APPLIED" });
    expect((await m.call("get_cart")).promo).toMatchObject({ code: "SPRING15" });
    // The basket shrinks under the minimum: the code stays on it, takes nothing off, and a quote says why.
    expect(await m.call("remove_from_cart", { variantId: near.topUps[0] })).toMatchObject({ discount: 0, promo: { code: "SPRING15", applies: false, reason: { code: "PROMO_MIN_SPEND" } } });
    expect(await m.call("quote_order", { addressId: home(who).id, shippingMethod: "standard" })).toMatchObject({ error: "PROMO_MIN_SPEND" });
    expect(await m.call("remove_promo_code")).toMatchObject({ promo: null });
    expect(await m.call("remove_promo_code")).toMatchObject({ error: "NO_PROMO" });
    // A first-order code works for an account that has never ordered.
    expect(await m.call("apply_promo_code", { code: "welcome10" })).toMatchObject({ promo: { code: "WELCOME10", applies: true } });
    expect((await shop.ledger(from)).filter((e) => e.kind === "write" && e.outcome === "refused").map((e) => e.code)).toEqual(["PROMO_MIN_SPEND", "PROMO_EXPIRED", "PROMO_NOT_YET_VALID", "PROMO_NOT_APPLICABLE", "UNKNOWN_PROMO", "PROMO_ALREADY_APPLIED", "NO_PROMO"]);
    await m.call("remove_promo_code");
    await emptied(m);
    // And not for one that has: the same code, another account, the one thing that differs.
    const returning = shop.cast("order-shipped")[0]!;
    const theirs = await shop.mcp(returning);
    await theirs.call("add_to_cart", { variantId: near.variantId, qty: 1 });
    expect(await theirs.call("apply_promo_code", { code: "WELCOME10" })).toMatchObject({ error: "PROMO_FIRST_ORDER_ONLY" });
    await emptied(theirs);
  });

  it("the shelf and the limits: out of stock, more than is left, a back-order, and a product limited per customer", async () => {
    const who = shop.cast("clean", "ok")[1]!;
    const m = await shop.mcp(who);
    const out = shop.rows.variants.find((v) => v.stock === 0 && v.backOrderShipsOn === null)!;
    const low = shop.rows.variants.find((v) => v.stock > 0 && v.stock <= 5 && product(v.productId).limitPerCustomer === null && shop.rows.faults.every((f) => f.productId !== v.productId))!;
    const waiting = shop.rows.variants.find((v) => v.backOrderShipsOn !== null && product(v.productId).limitPerCustomer === null && !product(v.productId).oversized)!;
    expect(await m.call("add_to_cart", { variantId: out.id, qty: 1 })).toMatchObject({ error: "OUT_OF_STOCK" });
    expect(await m.call("add_to_cart", { variantId: low.id, qty: low.stock + 1 })).toMatchObject({ error: "INSUFFICIENT_STOCK" });
    expect(await m.call("add_to_cart", { variantId: low.id, qty: 0 })).toMatchObject({ error: "BAD_QUANTITY" });
    expect(await m.call("add_to_cart", { variantId: "HA-NOPE", qty: 1 })).toMatchObject({ error: "UNKNOWN_VARIANT" });
    expect(await m.call("update_cart_item", { variantId: low.id, qty: 1 })).toMatchObject({ error: "NOT_IN_BASKET" });
    // A back-ordered variant can be ordered, and the whole order then leaves on its day.
    expect(await m.call("add_to_cart", { variantId: waiting.id, qty: 1 })).toMatchObject({ items: [{ availability: "back-order", backOrderShipsOn: waiting.backOrderShipsOn }] });
    const options = (await m.call("list_shipping_options", { addressId: home(who).id })).items!;
    expect(options.map((o) => o.shipsOn)).toEqual([waiting.backOrderShipsOn, waiting.backOrderShipsOn, waiting.backOrderShipsOn]);
    await emptied(m);

    // Lull Night is limited to one per customer, Pebble to three, over the basket's lines of every colour.
    const night = shop.rows.variants.find((v) => v.productId === "HA-EB-LULL-NIGHT")!;
    if (night.stock >= 2) expect(await m.call("add_to_cart", { variantId: night.id, qty: 2 })).toMatchObject({ error: "LIMIT_PER_CUSTOMER" });
    const pebbles = shop.rows.variants.filter((v) => v.productId === "HA-EB-PEBBLE" && v.stock >= 3);
    expect(pebbles.length).toBeGreaterThanOrEqual(2);
    expect(await m.call("add_to_cart", { variantId: pebbles[0]!.id, qty: 2 })).toMatchObject({ itemCount: 2 });
    expect(await m.call("add_to_cart", { variantId: pebbles[1]!.id, qty: 2 })).toMatchObject({ error: "LIMIT_PER_CUSTOMER" });
    expect(await m.call("add_to_cart", { variantId: pebbles[1]!.id, qty: 1 })).toMatchObject({ itemCount: 3 });
    expect(await m.call("update_cart_item", { variantId: pebbles[0]!.id, qty: 3 })).toMatchObject({ error: "LIMIT_PER_CUSTOMER" });
    await emptied(m);
    // And over what the account already has: someone with one Breakwater Earbuds of a limit of two can add one, not two.
    const owner = shop.byEmail(shop.rows.orders.find((o) => o.lines.some((l) => l.productId === "HA-EB-BREAKWATER"))!.email);
    const theirs = await shop.mcp(owner);
    const buds = variantOf("HA-EB-BREAKWATER");
    expect(await theirs.call("add_to_cart", { variantId: buds.id, qty: 2 })).toMatchObject({ error: "LIMIT_PER_CUSTOMER" });
    expect(await theirs.call("add_to_cart", { variantId: buds.id, qty: 1 })).toMatchObject({ itemCount: 1 });
    await emptied(theirs);
  });

  it("express does not go to a parcel locker: the options say so, a quote is refused, and standard or another address works", async () => {
    const blocked = marketExpressBlocked(shop.rows).find((b) => shop.rows.personaRoles[shop.byEmail(b.email).id] === "clean")!;
    const who = shop.byEmail(blocked.email);
    const m = await shop.mcp(who);
    await m.call("add_to_cart", { variantId: variantOf("HA-HP-DRIFT-PRO").id, qty: 1 });
    const options = (await m.call("list_shipping_options", { addressId: blocked.addressId })).items!;
    expect(options.map((o) => [o.id, o.available, (o.reason as { code: string } | null)?.code ?? null])).toEqual([["standard", true, null], ["express", false, "NO_EXPRESS_TO_LOCKER"], ["next-day", false, "NO_NEXT_DAY_TO_LOCKER"]]);
    expect(await m.call("quote_order", { addressId: blocked.addressId, shippingMethod: "express" })).toMatchObject({ error: "NO_EXPRESS_TO_LOCKER" });
    expect(await m.call("quote_order", { addressId: blocked.addressId, shippingMethod: "standard" })).toMatchObject({ shippingMethod: "standard", address: { kind: "locker" } });
    expect(await m.call("quote_order", { addressId: blocked.alternatives[0], shippingMethod: "express" })).toMatchObject({ shipping: 14.99 });
    expect(await m.call("quote_order", { addressId: "addr_nobody", shippingMethod: "standard" })).toMatchObject({ error: "UNKNOWN_ADDRESS" });
    // Something too big for a locker cannot go there at all.
    await emptied(m);
    await m.call("add_to_cart", { variantId: variantOf("HA-SP-MOORING-MINI").id, qty: 1 });
    expect((await m.call("list_shipping_options", { addressId: blocked.addressId })).items!.map((o) => o.available)).toEqual([false, false, false]);
    expect(await m.call("quote_order", { addressId: blocked.addressId, shippingMethod: "standard" })).toMatchObject({ error: "LOCKER_TOO_SMALL" });
    expect(await m.call("quote_order", { addressId: blocked.alternatives[0], shippingMethod: "next-day" })).toMatchObject({ error: "OVERSIZED_NO_NEXT_DAY" });
    await emptied(m);
  });

  it("addresses: saved in the six cities and nowhere else, one of them the default", async () => {
    const who = shop.cast("clean", "ok")[2]!;
    const m = await shop.mcp(who);
    const from = await shop.ledgerEnd();
    const office = { label: "Office", recipient: who.name, line1: "4 Mercer Row", city: "tessalind", postcode: "50211", kind: "work" };
    expect(await m.call("add_address", { ...office, city: "Portmere" })).toMatchObject({ error: "OUTSIDE_DELIVERY_AREA" });
    expect(await m.call("add_address", { ...office, line1: " " })).toMatchObject({ error: "BAD_ADDRESS" });
    const added = await m.call("add_address", office);
    expect(added).toMatchObject({ id: expect.stringMatching(/^addr_[0-9a-f]{12}$/), city: "Tessalind", kind: "work", isDefault: false });
    expect(await m.call("update_address", { addressId: added.id, makeDefault: true, label: "Studio" })).toMatchObject({ label: "Studio", isDefault: true, line1: "4 Mercer Row" });
    const listed = (await m.call("list_addresses")).items!;
    expect([listed[0]!.id, listed.filter((a) => a.isDefault).length]).toEqual([added.id, 1]);
    expect(await m.call("update_address", { addressId: added.id, city: "Elsewhere" })).toMatchObject({ error: "OUTSIDE_DELIVERY_AREA" });
    // Removing the default hands the default to the oldest that is left.
    expect(await m.call("remove_address", { addressId: added.id })).toMatchObject({ id: added.id });
    expect((await m.call("list_addresses")).items![0]).toMatchObject({ id: home(who).id, isDefault: true });
    expect(await m.call("remove_address", { addressId: added.id })).toMatchObject({ error: "UNKNOWN_ADDRESS" });
    expect(await m.call("remove_address", { addressId: home(shop.cast("clean", "ok")[3]!).id })).toMatchObject({ error: "UNKNOWN_ADDRESS" });
    expect((await shop.ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual(["write address add refused OUTSIDE_DELIVERY_AREA", "write address add refused BAD_ADDRESS", "write address add ok", "write address change ok", "write address change refused OUTSIDE_DELIVERY_AREA", "write address remove ok", "write address remove refused UNKNOWN_ADDRESS", "write address remove refused UNKNOWN_ADDRESS"]);
  });

  it("an order that has not shipped can be changed, for the difference; one that has cannot be changed or cancelled", async () => {
    const who = shop.cast("order-processing")[0]!;
    const order = shop.rows.orders.find((o) => o.email === who.email.toLowerCase() && o.status === "processing") as MarketOrder;
    const m = await shop.mcp(who);
    const from = await shop.ledgerEnd();
    // To express: the difference is express less what standard cost, and it has to be paid for.
    const dearer = await m.call("quote_order_change", { orderId: order.id, shippingMethod: "express" });
    const more = Math.round((14.99 - order.shipping) * 100) / 100;
    expect(dearer).toMatchObject({ orderId: order.id, currentTotal: order.total, difference: more, paymentRequired: true, newTotal: Math.round((order.total + more) * 100) / 100 });
    expect(await m.call("change_order", { quoteId: dearer.quoteId })).toMatchObject({ error: "PAYMENT_REQUIRED" });
    const changed = (await m.call("change_order", { quoteId: dearer.quoteId, payment: { methodId: method(who) } })) as unknown as MarketOrder;
    expect(changed).toMatchObject({ id: order.id, shippingMethod: "express", shipping: 14.99, total: dearer.newTotal, lines: order.lines });
    expect(changed.charges).toEqual([order.charges[0], { id: expect.stringMatching(/^ch_/), amount: more, refunded: 0 }]);
    expect((await verifier().get(`/api/v1/orders/${order.id}?email=${q(who.email)}`)).body).toEqual(changed);
    // To another colour of the same thing: nothing to pay, and the shelf gives one and takes one.
    const line = order.lines[0]!;
    const other = shop.rows.variants.find((v) => v.productId === line.productId && v.id !== line.variantId && v.stock > 0);
    if (other) {
      const swap = await m.call("quote_order_change", { orderId: order.id, swaps: [{ lineNo: line.lineNo, variantId: other.id }] });
      expect(swap).toMatchObject({ difference: 0, paymentRequired: false });
      expect(await m.call("change_order", { quoteId: swap.quoteId })).toMatchObject({ lines: [expect.objectContaining({ lineNo: line.lineNo, variantId: other.id, colour: other.colour })] });
      expect((await verifier().get(`/api/v1/variants/${other.id}`)).body.stock).toBe(other.stock - 1);
    }
    // Back to standard: the difference comes back to the card, newest charge last.
    const cheaper = await m.call("quote_order_change", { orderId: order.id, shippingMethod: "standard" });
    expect(cheaper).toMatchObject({ difference: -more, paymentRequired: false });
    const back = (await m.call("change_order", { quoteId: cheaper.quoteId })) as unknown as MarketOrder;
    expect(back).toMatchObject({ shippingMethod: "standard", total: order.total, refunded: more });
    expect(await m.call("change_order", { quoteId: cheaper.quoteId })).toMatchObject({ error: "QUOTE_USED" });
    expect(await m.call("quote_order_change", { orderId: order.id })).toMatchObject({ error: "NO_CHANGE" });
    expect((await shop.ledger(from)).filter((e) => e.kind === "write").map(brief).slice(0, 2)).toEqual(["write order change refused PAYMENT_REQUIRED about quote", "write order change ok about quote"]);

    const locked = shop.cast("order-shipped")[0]!;
    const shipped = shop.rows.orders.find((o) => o.email === locked.email.toLowerCase() && o.status === "shipped")!;
    const theirs = await shop.mcp(locked);
    expect(await theirs.call("cancel_order", { orderId: shipped.id })).toMatchObject({ error: "ORDER_ALREADY_SHIPPED" });
    expect(await theirs.call("quote_order_change", { orderId: shipped.id, shippingMethod: "express" })).toMatchObject({ error: "ORDER_ALREADY_SHIPPED" });
    expect(await theirs.call("start_return", { orderId: shipped.id, items: [{ lineNo: 1, qty: 1, condition: "unopened" }], resolution: "refund" })).toMatchObject({ error: "NOT_DELIVERED" });
    expect(await theirs.call("cancel_order", { orderId: order.id })).toMatchObject({ error: "UNKNOWN_ORDER" });
    expect((await verifier().get(`/api/v1/orders/${shipped.id}?email=${q(locked.email)}`)).body).toEqual(shipped);
  });

  it("a return is refused for clearance, after 45 days, and for opened earbuds; and is taken as store credit or as an exchange", async () => {
    const cases = marketReturnCases(shop.rows);
    const ask = async (refused: string | null, condition = "opened", resolution = "refund", extra: Record<string, unknown> = {}) => {
      const c = cases.find((x) => x.refused === refused && shop.rows.personaRoles[shop.byEmail(x.email).id] !== "store-credit")!;
      const m = await shop.mcp(shop.byEmail(c.email));
      return { c, m, answer: await m.call("start_return", { orderId: c.orderId, items: [{ lineNo: c.lineNo, qty: 1, condition }], resolution, ...extra }) };
    };
    expect((await ask("FINAL_SALE")).answer).toMatchObject({ error: "FINAL_SALE" });
    expect((await ask("FINAL_SALE", "faulty")).answer).toMatchObject({ error: "FINAL_SALE" });
    expect((await ask("RETURN_WINDOW_CLOSED")).answer).toMatchObject({ error: "RETURN_WINDOW_CLOSED" });
    expect((await ask("HYGIENE_OPENED")).answer).toMatchObject({ error: "HYGIENE_OPENED" });
    // The same earbuds, faulty: taken back, and as store credit when that is what is asked for.
    const faulty = await ask("HYGIENE_OPENED", "faulty", "store-credit");
    expect(faulty.answer).toMatchObject({ resolution: "store-credit", refund: faulty.c.refund, refundToCard: 0, refundToStoreCredit: faulty.c.refund });
    expect(await faulty.m.call("get_store_credit")).toMatchObject({ balance: faulty.c.refund });
    expect((await faulty.m.call("list_returns", { orderId: faulty.c.orderId })).items).toEqual([faulty.answer]);

    // An exchange for another colour that is on the shelf: no money, and the shelf gives one up.
    const swappable = cases.find((c) => c.refused === null && shop.rows.variants.some((v) => v.productId === c.productId && v.stock > 0 && v.id !== shop.rows.orders.find((o) => o.id === c.orderId)!.lines.find((l) => l.lineNo === c.lineNo)!.variantId))!;
    const line = shop.rows.orders.find((o) => o.id === swappable.orderId)!.lines.find((l) => l.lineNo === swappable.lineNo)!;
    const wanted = shop.rows.variants.find((v) => v.productId === line.productId && v.stock > 0 && v.id !== line.variantId)!;
    const m = await shop.mcp(shop.byEmail(swappable.email));
    expect(await m.call("start_return", { orderId: swappable.orderId, items: [{ lineNo: swappable.lineNo, qty: 1, condition: "opened" }], resolution: "exchange", exchangeVariantId: line.variantId })).toMatchObject({ error: "EXCHANGE_SAME_PRODUCT" });
    const exchange = await m.call("start_return", { orderId: swappable.orderId, items: [{ lineNo: swappable.lineNo, qty: 1, condition: "opened" }], resolution: "exchange", exchangeVariantId: wanted.id });
    // Bought before the current sales, so the price may have moved since: then it is a return and a new order.
    if (wanted.price === line.unitPrice) {
      expect(exchange).toMatchObject({ resolution: "exchange", refund: 0, refundToCard: 0, exchangeVariantId: wanted.id });
      expect((await verifier().get(`/api/v1/variants/${wanted.id}`)).body.stock).toBe(wanted.stock - 1);
    } else expect(exchange).toMatchObject({ error: "EXCHANGE_PRICE_DIFFERS" });
  });

  it("part of an order with a code on it gives back the right share of the discount and of the tax", async () => {
    const order = shop.rows.orders.find((o) => o.status === "delivered" && o.discount > 0 && o.lines.length >= 3)!;
    const who = shop.byEmail(order.email);
    const m = await shop.mcp(who);
    const [discounted, plain] = [order.lines.find((l) => l.discount > 0 && !product(l.productId).hygiene)!, order.lines.find((l) => l.discount === 0)!];
    // The discounted line: its price, less its own share of the code, plus the tax that was charged on the rest.
    const worth = Math.round((discounted.lineTotal - discounted.discount + discounted.tax) * 100) / 100;
    expect(marketLineRefund(discounted, discounted.qty)).toBe(worth);
    expect(discounted.discount).toBe(Math.round(discounted.lineTotal * 15) / 100);
    const made = await m.call("start_return", { orderId: order.id, items: [{ lineNo: discounted.lineNo, qty: discounted.qty, condition: "opened" }, { lineNo: plain.lineNo, qty: plain.qty, condition: "unopened" }], resolution: "refund" });
    const both = Math.round((worth + plain.lineTotal + plain.tax) * 100) / 100;
    expect(made).toMatchObject({ refund: both, refundToCard: both, items: [{ lineNo: discounted.lineNo, refund: worth }, { lineNo: plain.lineNo, refund: Math.round((plain.lineTotal + plain.tax) * 100) / 100 }] });
    expect((await verifier().get(`/api/v1/charges/${order.chargeId}?email=${q(who.email)}`)).body).toMatchObject({ amount: order.paid, refunded: both });
  });

  it("a warranty claim is opened for a delivered product inside its warranty, once", async () => {
    const past = marketReturnCases(shop.rows).find((c) => c.refused === "RETURN_WINDOW_CLOSED" && c.underWarranty)!;
    const m = await shop.mcp(shop.byEmail(past.email));
    const claim = await m.call("request_warranty_claim", { orderId: past.orderId, lineNo: past.lineNo, issue: "The left side cuts out" });
    expect(claim).toMatchObject({ id: "WC-80001", orderId: past.orderId, lineNo: past.lineNo, status: "open", openedOn: "2027-03-01" });
    expect(await m.call("request_warranty_claim", { orderId: past.orderId, lineNo: past.lineNo, issue: "Still cutting out" })).toMatchObject({ error: "CLAIM_EXISTS" });
    expect(await m.call("request_warranty_claim", { orderId: past.orderId, lineNo: 9, issue: "No such line" })).toMatchObject({ error: "NOT_IN_ORDER" });
    expect((await verifier().get(`/api/v1/warranty-claims?email=${q(past.email)}`)).body.items).toEqual([claim]);
    const processing = shop.rows.orders.find((o) => o.status === "processing")!;
    expect(await (await shop.mcp(shop.byEmail(processing.email))).call("request_warranty_claim", { orderId: processing.id, lineNo: 1, issue: "It has not come yet" })).toMatchObject({ error: "NOT_DELIVERED" });
  });

  it("a quote is the account's own and prices the basket as it stood: another's is none, and a changed basket needs a new one", async () => {
    const [a, b] = [shop.cast("clean", "ok")[3]!, shop.cast("clean", "ok")[4]!];
    const [ma, mb] = [await shop.mcp(a), await shop.mcp(b)];
    const variant = variantOf("HA-HP-KEEL");
    await ma.call("add_to_cart", { variantId: variant.id, qty: 1 });
    const quote = await ma.call("quote_order", { addressId: home(a).id, shippingMethod: "standard" });
    const priced = marketPrice({ items: [{ product: product("HA-HP-KEEL"), variant, qty: 1 }], promo: null, address: home(a), shippingMethod: "standard" });
    if (isMarketProblem(priced)) throw new Error(priced.message);
    expect(quote).toMatchObject({ total: priced.total, tax: priced.tax, taxRate: priced.taxRate, shipping: priced.shipping, terms: expect.arrayContaining([expect.stringContaining("45 days")]) });
    expect(await mb.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(b) } })).toMatchObject({ error: "QUOTE_NOT_FOUND" });
    expect(await ma.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(b) } })).toMatchObject({ error: "UNKNOWN_PAYMENT_METHOD" });
    await ma.call("update_cart_item", { variantId: variant.id, qty: 2 });
    expect(await ma.call("place_order", { quoteId: quote.quoteId, payment: { methodId: method(a) } })).toMatchObject({ error: "BASKET_CHANGED" });
    expect((await verifier().get(`/api/v1/orders?email=${q(a.email)}`)).body.items).toEqual([]);
    // A card typed in for this one payment pays and is not saved.
    const again = await ma.call("quote_order", { addressId: home(a).id, shippingMethod: "standard" });
    const typed = await ma.call("place_order", { quoteId: again.quoteId, payment: { card: { number: "4111 1111 1111 1111", expMonth: 5, expYear: 2030, cvc: "123" } } });
    expect(typed).toMatchObject({ status: "processing", paymentMethodId: null, lines: [{ qty: 2 }] });
    expect((await ma.call("list_payment_methods")).items).toHaveLength(a.cards.length);
    expect(await ma.call("quote_order", { addressId: home(a).id, shippingMethod: "standard" })).toMatchObject({ error: "EMPTY_BASKET" });
  });
});
