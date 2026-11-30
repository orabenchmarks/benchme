import type { AirRows, ExtraId, FareFamilyId, PriceLine } from "../types.js";
import { AirRefusal, cents, dollars } from "./clock.js";
import { indexOf } from "./index-of.js";

/** What an extra is bought for: the trip's directions, and how many passengers have a seat. */
export interface ExtraContext {
  origins: readonly string[];
  seated: number;
  /** Whether this is the booking itself, or an addition to a trip already booked. */
  atBooking: boolean;
}

/**
 * An extra the airline offers on the way to the payment page: what it is counted by, and when it cannot be had.
 * Registry, not a switch: a new extra is an entry here and a price in the policy. None is ever chosen for anybody.
 */
export interface ExtraRule {
  readonly id: ExtraId;
  /** How many of it the trip takes: the price is per one of these. */
  units(ctx: ExtraContext, rows: AirRows): number;
  /** Why it cannot be added, or null. */
  problem(ctx: ExtraContext, rows: AirRows): AirRefusal | null;
}

const loungeOrigins = (ctx: ExtraContext, rows: AirRows) => ctx.origins.filter((code) => indexOf(rows).airport.get(code)?.lounge).length;

export const EXTRA_RULES: Readonly<Record<ExtraId, ExtraRule>> = {
  priority: { id: "priority", units: (ctx) => ctx.seated * ctx.origins.length, problem: () => null },
  lounge: {
    id: "lounge",
    // A pass is for the lounge at the airport a direction leaves from, where there is one.
    units: (ctx, rows) => ctx.seated * loungeOrigins(ctx, rows),
    problem: (ctx, rows) => (loungeOrigins(ctx, rows) > 0 ? null : new AirRefusal("EXTRA_NOT_AVAILABLE", `there is no Tallowmere lounge at ${ctx.origins.join(" or ")}`)),
  },
  insurance: {
    id: "insurance",
    units: (ctx) => ctx.seated,
    problem: (ctx) => (ctx.atBooking ? null : new AirRefusal("EXTRA_AT_BOOKING_ONLY", "travel insurance is sold with the booking and cannot be added afterwards")),
  },
};

/** The line an extra adds to a price: nothing to pay where the fare family includes it. Refuses one that cannot be had. */
export function extraLine(rows: AirRows, extra: ExtraId, family: FareFamilyId, ctx: ExtraContext): PriceLine {
  const rule = EXTRA_RULES[extra];
  const offer = rows.policy.extras[extra];
  const problem = rule.problem(ctx, rows);
  if (problem) throw problem;
  const units = rule.units(ctx, rows);
  const included = offer.includedIn.includes(family);
  return { code: "extra", item: extra, label: included ? `${offer.name} (included in the fare)` : offer.name, amount: included ? 0 : dollars(cents(offer.price) * units), quantity: units };
}

/** The extras an itinerary can be booked with, as a page offers them: each with its price for one, and what one is. */
export function extrasOffered(rows: AirRows, origin: string, family: FareFamilyId): { extra: ExtraId; name: string; price: number; per: string; included: boolean }[] {
  const ctx: ExtraContext = { origins: [origin], seated: 1, atBooking: true };
  return (Object.keys(EXTRA_RULES) as ExtraId[])
    .filter((id) => EXTRA_RULES[id].problem(ctx, rows) === null)
    .map((id) => {
      const offer = rows.policy.extras[id];
      return { extra: id, name: offer.name, price: offer.price, per: offer.per === "trip" ? "passenger" : "passenger, each way", included: offer.includedIn.includes(family) };
    });
}
