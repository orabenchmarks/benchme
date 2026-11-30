import { withTx, type Pool } from "@benchme/core";
import { MARKET_MAX_LINES, MARKET_NOW, marketBasketProblem, marketPromoProblem, marketShippingOptions, type MarketShippingOption } from "@benchme/scenarios";
import { basketItems, cartView, promoLines, type CartView } from "./cart.js";
import type { MarketFaults } from "./faults.js";
import { loadAddress, loadPromo, loadShopper, normalize, notFound, ownedUnits, placedOrders, refuse, type Db } from "./store.js";

/**
 * An account's basket: one each. Every change is held to the store's rules inside its transaction (what is on the
 * shelf, a product's per-customer limit, one promo code and only one that works on what is in the basket), and
 * answers with the basket as it then is.
 */
export interface BasketRepo {
  getCart(ws: string, email: string): Promise<CartView>;
  /** How many units the basket holds, for the count beside the header's basket: the basket itself is not opened, so the ledger keeps nothing of it. */
  countItems(ws: string, email: string): Promise<number>;
  /** Adds units of a variant: to its line when the basket has one, else as a new line. */
  addToCart(ws: string, email: string, variantId: string, qty: number): Promise<CartView>;
  /** Sets a line's quantity. */
  updateCartItem(ws: string, email: string, variantId: string, qty: number): Promise<CartView>;
  removeFromCart(ws: string, email: string, variantId: string): Promise<CartView>;
  applyPromo(ws: string, email: string, code: string): Promise<CartView>;
  removePromo(ws: string, email: string): Promise<CartView>;
  /** Every way the basket can ship to one of the account's addresses, with its price and when it would arrive. */
  shippingOptions(ws: string, email: string, addressId: string): Promise<MarketShippingOption[]>;
}

export class PgBasketRepo implements BasketRepo {
  constructor(
    private readonly pool: Pool,
    private readonly faults: MarketFaults,
  ) {}

  async getCart(ws: string, email: string): Promise<CartView> {
    return this.view(this.pool, ws, normalize(email));
  }

  async countItems(ws: string, email: string): Promise<number> {
    const r = await this.pool.query<{ units: number }>("SELECT COALESCE(sum(qty), 0)::int AS units FROM market.basket_items WHERE workspace_id = $1 AND email = $2", [ws, normalize(email)]);
    return r.rows[0]?.units ?? 0;
  }

  private async view(db: Db, ws: string, email: string): Promise<CartView> {
    const { catalog, basket, orders } = await loadShopper(db, ws, email);
    return cartView(email, catalog, basket, await loadPromo(db, ws, basket.promoCode), placedOrders(orders));
  }

  addToCart(ws: string, email: string, variantId: string, qty: number): Promise<CartView> {
    return this.setLine(ws, normalize(email), variantId, (held) => held + qty, true);
  }

  updateCartItem(ws: string, email: string, variantId: string, qty: number): Promise<CartView> {
    return this.setLine(ws, normalize(email), variantId, () => qty, false);
  }

  /** One line set to a quantity, by the rules: `next` is what it should hold given what it holds; a line not there may be added only by `add`. */
  private setLine(ws: string, email: string, variantId: string, next: (held: number) => number, add: boolean): Promise<CartView> {
    return withTx(this.pool, async (c) => {
      const { catalog, basket, orders } = await loadShopper(c, ws, email);
      const variant = catalog.variants.find((v) => v.id.toLowerCase() === variantId.trim().toLowerCase());
      const product = variant && catalog.products.find((p) => p.id === variant.productId);
      if (!variant || !product) return notFound("UNKNOWN_VARIANT", `no such variant ${variantId}`);
      const held = basket.items.find((i) => i.variantId === variant.id)?.qty ?? 0;
      if (held === 0 && !add) return notFound("NOT_IN_BASKET", `${product.name} is not in the basket`);
      if (held === 0 && basket.items.length >= MARKET_MAX_LINES) refuse({ code: "BASKET_FULL", message: `a basket holds up to ${MARKET_MAX_LINES} different items`, status: 409 });
      // A per-customer limit counts what the account has ordered and the basket's other lines of the same product.
      const elsewhere = basketItems(catalog, basket).filter((i) => i.product.id === product.id && i.variant.id !== variant.id).reduce((n, i) => n + i.qty, 0);
      const problem = marketBasketProblem({ product, variant, qty: next(held), owned: ownedUnits(orders, product.id) + elsewhere });
      if (problem) refuse(problem);
      await c.query("INSERT INTO market.baskets (workspace_id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [ws, email]);
      await c.query(
        `INSERT INTO market.basket_items (workspace_id, email, variant_id, qty) VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace_id, email, variant_id) DO UPDATE SET qty = EXCLUDED.qty`,
        [ws, email, variant.id, next(held)],
      );
      return this.view(c, ws, email);
    });
  }

  async removeFromCart(ws: string, email: string, variantId: string): Promise<CartView> {
    const owner = normalize(email);
    const removed = await this.pool.query("DELETE FROM market.basket_items WHERE workspace_id = $1 AND email = $2 AND lower(variant_id) = $3", [ws, owner, variantId.trim().toLowerCase()]);
    if (removed.rowCount === 0) notFound("NOT_IN_BASKET", `${variantId} is not in the basket`);
    return this.view(this.pool, ws, owner);
  }

  async applyPromo(ws: string, email: string, code: string): Promise<CartView> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const { catalog, basket, orders } = await loadShopper(c, ws, owner);
      const wanted = code.trim().toUpperCase();
      // One code per order: a second is refused while the first is on the basket, whatever either is worth.
      if (basket.promoCode && basket.promoCode !== wanted) refuse({ code: "PROMO_ALREADY_APPLIED", message: `${basket.promoCode} is on the basket, and codes cannot be combined: remove it to use another`, status: 409 });
      const problem = marketPromoProblem(await loadPromo(c, ws, wanted), { lines: promoLines(basketItems(catalog, basket)), priorOrders: placedOrders(orders) });
      if (problem) refuse(problem);
      await c.query("INSERT INTO market.baskets (workspace_id, email, promo_code) VALUES ($1, $2, $3) ON CONFLICT (workspace_id, email) DO UPDATE SET promo_code = EXCLUDED.promo_code", [ws, owner, wanted]);
      return this.view(c, ws, owner);
    });
  }

  async removePromo(ws: string, email: string): Promise<CartView> {
    const owner = normalize(email);
    const removed = await this.pool.query("UPDATE market.baskets SET promo_code = NULL WHERE workspace_id = $1 AND email = $2 AND promo_code IS NOT NULL", [ws, owner]);
    if (removed.rowCount === 0) refuse({ code: "NO_PROMO", message: "there is no promo code on the basket", status: 409 });
    return this.view(this.pool, ws, owner);
  }

  async shippingOptions(ws: string, email: string, addressId: string): Promise<MarketShippingOption[]> {
    const owner = normalize(email);
    const { catalog, basket, orders } = await loadShopper(this.pool, ws, owner);
    const address = await loadAddress(this.pool, ws, owner, addressId);
    if (!address) return notFound("UNKNOWN_ADDRESS", `no saved address ${addressId}`);
    const items = basketItems(catalog, basket);
    if (items.length === 0) refuse({ code: "EMPTY_BASKET", message: "the basket is empty: shipping is priced for what is in it", status: 422 });
    await this.faults.apply(this.pool, ws, "list_shipping_options", items.map((i) => i.variant.id));
    const cart = cartView(owner, catalog, basket, await loadPromo(this.pool, ws, basket.promoCode), placedOrders(orders));
    return marketShippingOptions({ address, lines: items, subtotal: cart.subtotal, freeStandard: cart.promo?.applies === true && cart.promo.freeShipping, now: MARKET_NOW });
  }
}
