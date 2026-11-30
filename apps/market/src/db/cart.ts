import { MARKET_SHIPPING, marketAvailability, marketFromCents, marketPromoEffect, marketPromoProblem, marketToCents, type MarketAvailability, type MarketCatalog, type MarketPricedItem, type MarketProduct, type MarketPromo, type MarketVariant } from "@benchme/scenarios";
import type { Basket } from "./store.js";

export type CartItemView = { variantId: string; productId: string; name: string; colour: string | null; size: string | null; qty: number; unitPrice: number; lineTotal: number; availability: MarketAvailability; backOrderShipsOn: string | null; image: string };
/** The promo code on a basket, and whether it does anything for what is in it now. */
export type CartPromoView = { code: string; description: string; applies: boolean; reason: { code: string; message: string } | null; discount: number; freeShipping: boolean };

/** A basket as its owner sees it. Shipping and tax are not here: they depend on where it goes, and a quote fixes them. */
export type CartView = {
  email: string;
  items: CartItemView[];
  /** Units, over every line. */
  itemCount: number;
  subtotal: number;
  promo: CartPromoView | null;
  discount: number;
  /** subtotal − discount */
  itemsTotal: number;
  /** Whether standard shipping is free for this basket. */
  freeStandardShipping: boolean;
};

/** A basket's lines with their products and variants. A line whose variant the catalogue no longer has is dropped. */
export function basketItems(catalog: MarketCatalog, basket: Basket): (MarketPricedItem & { product: MarketProduct; variant: MarketVariant })[] {
  return basket.items.flatMap((i) => {
    const variant = catalog.variants.find((v) => v.id === i.variantId);
    const product = variant && catalog.products.find((p) => p.id === variant.productId);
    return variant && product ? [{ product, variant, qty: i.qty }] : [];
  });
}

/** The lines as the promo rules weigh them. */
export const promoLines = (items: readonly MarketPricedItem[]) => items.map((i) => ({ product: i.product, cents: marketToCents(i.variant.price) * i.qty }));

export function cartView(email: string, catalog: MarketCatalog, basket: Basket, promo: MarketPromo | undefined, priorOrders: number): CartView {
  const items = basketItems(catalog, basket);
  const lines = promoLines(items);
  const subtotal = lines.reduce((sum, l) => sum + l.cents, 0);
  const refused = basket.promoCode ? marketPromoProblem(promo, { lines, priorOrders }) : null;
  const effect = marketPromoEffect(promo && !refused ? promo : null, lines);
  return {
    email,
    items: items.map((i, k) => ({ variantId: i.variant.id, productId: i.product.id, name: i.product.name, colour: i.variant.colour, size: i.variant.size, qty: i.qty, unitPrice: i.variant.price, lineTotal: marketFromCents(lines[k]?.cents ?? 0), availability: marketAvailability(i.variant), backOrderShipsOn: i.variant.backOrderShipsOn, image: i.variant.image })),
    itemCount: items.reduce((n, i) => n + i.qty, 0),
    subtotal: marketFromCents(subtotal),
    promo: basket.promoCode ? { code: basket.promoCode, description: promo?.description ?? "", applies: !refused, reason: refused ? { code: refused.code, message: refused.message } : null, discount: marketFromCents(effect.total), freeShipping: effect.freeShipping } : null,
    discount: marketFromCents(effect.total),
    itemsTotal: marketFromCents(subtotal - effect.total),
    freeStandardShipping: items.length > 0 && (effect.freeShipping || subtotal >= marketToCents(MARKET_SHIPPING.freeStandardOver)),
  };
}
