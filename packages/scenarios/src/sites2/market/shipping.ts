import { CUJ2_CITIES } from "../../cuj-v2/world.js";
import { MARKET_NOW, addBusinessDays, addDays, businessDayOnOrAfter, dateOf, timeOf } from "./dates.js";
import { problem, toCents } from "./money.js";
import type { MarketAddress, MarketProblem, MarketProduct, MarketShippingId, MarketVariant } from "./types.js";

/** The store ships from Velmora. The three cities nearest are a business day closer than the three furthest. */
export const MARKET_WAREHOUSE_CITY = "Velmora";
export const MARKET_NEAR_CITIES: readonly string[] = ["Velmora", "Ostrand", "Quillhaven"];
export const MARKET_DELIVERY_CITIES: readonly string[] = CUJ2_CITIES.map((c) => c.name);
export const marketDelivers = (city: string): boolean => MARKET_DELIVERY_CITIES.some((c) => c.toLowerCase() === city.trim().toLowerCase());
const near = (city: string): boolean => MARKET_NEAR_CITIES.includes(city);

/** The numbers the shipping page quotes and the rules charge. */
export const MARKET_SHIPPING = {
  standardFee: 5.99,
  freeStandardOver: 75,
  expressFee: 14.99,
  nextDayFee: 24.99,
  /** An order placed by this time leaves the warehouse the same business day. */
  dispatchCutoff: "15:00",
  /** Next-day delivery needs the order in by this time: earlier for the far cities, whose parcels leave on the morning lorry. */
  nextDayCutoffNear: "14:00",
  nextDayCutoffFar: "08:00",
} as const;

export interface ShippingLine {
  product: Pick<MarketProduct, "oversized" | "name">;
  variant: Pick<MarketVariant, "stock" | "backOrderShipsOn">;
  qty: number;
}
export interface ShippingContext {
  address: Pick<MarketAddress, "city" | "kind">;
  lines: readonly ShippingLine[];
  /** What the items come to before any discount, in dollars: what the free-shipping threshold is measured on. */
  subtotal: number;
  /** A code that makes standard shipping free is on the basket. */
  freeStandard?: boolean;
  /** The moment the order is placed. */
  now?: string;
}

/**
 * A way of shipping an order. Strategy per method, in a registry: the fee, why it cannot be used for a basket and an
 * address (or null), the cut-off an order must make to leave today, and the business days it is in transit.
 */
interface ShippingStrategy {
  id: MarketShippingId;
  label: string;
  fee(ctx: ShippingContext): number;
  problem(ctx: ShippingContext): MarketProblem | null;
  cutoff(ctx: ShippingContext): string;
  transit(ctx: ShippingContext): readonly [earliest: number, latest: number];
}

const toLocker = (ctx: ShippingContext) => ctx.address.kind === "locker";
const oversized = (ctx: ShippingContext) => ctx.lines.find((l) => l.product.oversized)?.product.name;

const SHIPPING_STRATEGIES: Readonly<Record<MarketShippingId, ShippingStrategy>> = {
  standard: {
    id: "standard",
    label: "Standard shipping",
    fee: (ctx) => (ctx.freeStandard || ctx.subtotal >= MARKET_SHIPPING.freeStandardOver ? 0 : MARKET_SHIPPING.standardFee),
    problem: (ctx) => (toLocker(ctx) && oversized(ctx) ? problem("LOCKER_TOO_SMALL", `${oversized(ctx)} is too big for a parcel locker: choose a street address`) : null),
    cutoff: () => MARKET_SHIPPING.dispatchCutoff,
    transit: () => [3, 5],
  },
  express: {
    id: "express",
    label: "Express shipping",
    fee: () => MARKET_SHIPPING.expressFee,
    problem: (ctx) => (toLocker(ctx) ? problem("NO_EXPRESS_TO_LOCKER", "express shipping does not deliver to a parcel locker: choose standard shipping or a street address") : null),
    cutoff: () => MARKET_SHIPPING.dispatchCutoff,
    transit: (ctx) => (near(ctx.address.city) ? [1, 1] : [2, 2]),
  },
  "next-day": {
    id: "next-day",
    label: "Next-day delivery",
    fee: () => MARKET_SHIPPING.nextDayFee,
    problem: (ctx) => {
      if (toLocker(ctx)) return problem("NO_NEXT_DAY_TO_LOCKER", "next-day delivery does not deliver to a parcel locker: choose standard shipping or a street address");
      const big = oversized(ctx);
      return big ? problem("OVERSIZED_NO_NEXT_DAY", `${big} is too big for next-day delivery: choose standard or express shipping`) : null;
    },
    cutoff: (ctx) => (near(ctx.address.city) ? MARKET_SHIPPING.nextDayCutoffNear : MARKET_SHIPPING.nextDayCutoffFar),
    transit: () => [1, 1],
  },
};

export const MARKET_SHIPPING_LABELS: Readonly<Record<MarketShippingId, string>> = { standard: SHIPPING_STRATEGIES.standard.label, express: SHIPPING_STRATEGIES.express.label, "next-day": SHIPPING_STRATEGIES["next-day"].label };

export interface MarketShippingOption {
  id: MarketShippingId;
  label: string;
  price: number;
  available: boolean;
  /** Why not, when it is not: the reason code and the words. */
  reason: { code: string; message: string } | null;
  /** The day the order leaves the warehouse. */
  shipsOn: string;
  /** The window it arrives in: the same day twice for express and next-day. */
  earliestDelivery: string;
  estimatedDelivery: string;
}

/**
 * The day an order leaves the warehouse by a method: today if it is placed on a business day before the method's
 * cut-off, else the next business day; and never before its last back-ordered item is in (an order ships whole).
 */
function shipsOn(strategy: ShippingStrategy, ctx: ShippingContext): string {
  const now = ctx.now ?? MARKET_NOW;
  const today = dateOf(now);
  const made = businessDayOnOrAfter(today) === today && timeOf(now) <= strategy.cutoff(ctx);
  const dispatch = made ? today : businessDayOnOrAfter(addDays(today, 1));
  const waits = ctx.lines.filter((l) => l.variant.stock < l.qty && l.variant.backOrderShipsOn !== null).map((l) => l.variant.backOrderShipsOn as string);
  return businessDayOnOrAfter([dispatch, ...waits].sort().at(-1) as string);
}

/** Every way of shipping, each with its price, whether this basket can go that way to this address, and when it would arrive. */
export function marketShippingOptions(ctx: ShippingContext): MarketShippingOption[] {
  return Object.values(SHIPPING_STRATEGIES).map((s) => {
    const refused = s.problem(ctx);
    const ships = shipsOn(s, ctx);
    const [earliest, latest] = s.transit(ctx);
    return { id: s.id, label: s.label, price: s.fee(ctx), available: refused === null, reason: refused ? { code: refused.code, message: refused.message } : null, shipsOn: ships, earliestDelivery: addBusinessDays(ships, earliest), estimatedDelivery: addBusinessDays(ships, latest) };
  });
}

/** One method for a basket and an address, or why it cannot be used. An address outside the six cities has no method at all. */
export function marketShippingChoice(id: MarketShippingId, ctx: ShippingContext): MarketShippingOption | MarketProblem {
  if (!marketDelivers(ctx.address.city)) return marketAreaProblem(ctx.address.city);
  const strategy = SHIPPING_STRATEGIES[id];
  const refused = strategy.problem(ctx);
  return refused ?? (marketShippingOptions(ctx).find((o) => o.id === id) as MarketShippingOption);
}

export const marketAreaProblem = (city: string): MarketProblem => problem("OUTSIDE_DELIVERY_AREA", `we deliver to ${MARKET_DELIVERY_CITIES.slice(0, -1).join(", ")} and ${MARKET_DELIVERY_CITIES.at(-1)} only, and ${city.trim() || "that"} is not one of them`);

/** Shipping's fee in cents, for the pricing. */
export const shippingCents = (option: MarketShippingOption): number => toCents(option.price);
