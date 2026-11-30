import type { Persona } from "../../cuj-v2/personas.js";
import { int, type Rng } from "../../prng.js";
import { MARKET_TODAY, addBusinessDays, addDays, isBusinessDay } from "./dates.js";
import { isMarketProblem, marketPrice } from "./pricing.js";
import { marketMethodId } from "./roles.js";
import { MARKET_NEAR_CITIES } from "./shipping.js";
import type { MarketAddress, MarketOrder, MarketProduct, MarketPromo, MarketShippingId, MarketVariant } from "./types.js";

/** What a seeded order is made from. A delivered one is dated back from its delivery day; the others forward from the day they were placed. */
export interface SeededOrderSpec {
  persona: Persona;
  address: MarketAddress;
  items: { product: MarketProduct; variant: MarketVariant; qty: number }[];
  when: { status: "delivered"; deliveredOn: string } | { status: "shipped" | "processing"; placedOn: string };
  shippingMethod?: MarketShippingId;
  promo?: MarketPromo | null;
  /** A gift card spent on it, with what the card held then. */
  giftCard?: { code: string; balance: number };
  /** Bought before the current sales: at the regular price, not today's. */
  atRegularPrice?: boolean;
}

/** The business day `n` business days before `date`. */
export function businessDaysBefore(date: string, n: number): string {
  let d = date;
  for (let i = 0; i < n; ) {
    d = addDays(d, -1);
    if (isBusinessDay(d)) i++;
  }
  return d;
}

/** The `n`th business day at or before `daysAgo` days before today: a delivery day for a seeded order. */
export function businessDayAgo(daysAgo: number): string {
  let d = addDays(MARKET_TODAY, -daysAgo);
  while (!isBusinessDay(d)) d = addDays(d, -1);
  return d;
}

/** The persona's first card that works: what their earlier orders here were paid with. */
const goodCard = (p: Persona) => (p.cards.find((c) => c.behaviour === "ok") ?? p.cards[0]!).id;

/**
 * Makes seeded orders, priced by the store's own rules as of the day each was placed, so an order in the rows is one
 * the site would have made. Order numbers are drawn without repeats from the seed.
 */
export class SeededOrders {
  private readonly taken = new Set<string>();
  readonly orders: MarketOrder[] = [];

  constructor(private readonly ids: Rng) {}

  private nextId(): string {
    for (;;) {
      const id = `HA-${int(this.ids, 20100, 29999)}`;
      if (!this.taken.has(id)) {
        this.taken.add(id);
        return id;
      }
    }
  }

  add(spec: SeededOrderSpec): MarketOrder {
    const method = spec.shippingMethod ?? "standard";
    const transit = method === "standard" ? 4 : MARKET_NEAR_CITIES.includes(spec.address.city) ? 1 : 2;
    const placedOn = spec.when.status === "delivered" ? businessDaysBefore(spec.when.deliveredOn, transit) : spec.when.placedOn;
    const priced = marketPrice({
      items: spec.items.map((i) => {
        const regular = (i.product.compareAtPrice ?? i.product.price) + (i.variant.price - i.product.price);
        // Bought when it was on the shelf: today's stock and back-orders say nothing about a past order.
        return { product: i.product, variant: { ...i.variant, price: spec.atRegularPrice ? Math.round(regular * 100) / 100 : i.variant.price, stock: 999, backOrderShipsOn: null }, qty: i.qty };
      }),
      promo: spec.promo ?? null,
      address: spec.address,
      shippingMethod: method,
      giftCardBalance: spec.giftCard?.balance ?? 0,
      now: `${placedOn}T08:00:00Z`,
    });
    if (isMarketProblem(priced)) throw new Error(`a seeded order the store's rules refuse: ${priced.code} ${priced.message}`);
    const id = this.nextId();
    const shippedOn = spec.when.status === "processing" ? null : priced.shippingOption.shipsOn;
    const chargeId = priced.amountDue > 0 ? `ch_seed_${id.toLowerCase().replace("-", "")}` : null;
    const { address: a } = spec;
    const order: MarketOrder = {
      id,
      email: spec.persona.email.toLowerCase(),
      status: spec.when.status,
      placedOn,
      shippedOn,
      deliveredOn: spec.when.status === "delivered" ? spec.when.deliveredOn : null,
      cancelledOn: null,
      trackingNumber: shippedOn ? `HLD${int(this.ids, 100000000, 999999999)}` : null,
      estimatedDelivery: spec.when.status === "delivered" && method !== "standard" ? spec.when.deliveredOn : addBusinessDays(priced.shippingOption.shipsOn, method === "standard" ? 5 : transit),
      shippingMethod: method,
      address: { id: a.id, label: a.label, recipient: a.recipient, line1: a.line1, city: a.city, postcode: a.postcode, kind: a.kind },
      lines: priced.lines,
      promoCode: spec.promo?.code ?? null,
      subtotal: priced.subtotal,
      discount: priced.discount,
      shipping: priced.shipping,
      tax: priced.tax,
      total: priced.total,
      giftCardCode: spec.giftCard && priced.giftCardApplied > 0 ? spec.giftCard.code : null,
      giftCardApplied: priced.giftCardApplied,
      storeCreditApplied: 0,
      paid: priced.amountDue,
      refunded: 0,
      paymentMethodId: chargeId ? marketMethodId(spec.persona.id, goodCard(spec.persona)) : null,
      chargeId,
      charges: chargeId ? [{ id: chargeId, amount: priced.amountDue, refunded: 0 }] : [],
    };
    this.orders.push(order);
    return order;
  }
}
