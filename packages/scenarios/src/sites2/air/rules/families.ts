import type { AirPolicy } from "../policy.js";
import type { Cabin, FareFamilyId, TierId } from "../types.js";
import { AirRefusal, cents } from "./clock.js";

/** What changing one direction of a trip comes to, in cents. */
export interface ChangeCost {
  /** The fare family's fee for the change. */
  fee: number;
  /** The part of a dearer new fare that is paid. */
  pay: number;
  /** The part of a cheaper new fare that comes back as travel credit. */
  credit: number;
  /** The part of a cheaper new fare that is lost. */
  forfeit: number;
}

/** What cancelling a trip gives back outside the free window, in cents. */
export interface FamilyRefund {
  method: "card" | "credit" | "none";
  amount: number;
}

/** What a trip has cost so far, in cents, by what it was for. */
export interface PaidFor {
  /** Fares, taxes and fees of the flights the trip now holds. */
  transport: number;
  seats: number;
  bags: number;
  extras: number;
  insurance: number;
  /** Change fees and fare differences that were not refunded. */
  sunk: number;
}

/**
 * A fare family: the rules a fare was bought under. Strategy, not a switch: the price, change and cancellation rules
 * ask the family, and a family added here is one the whole site sells.
 */
export interface FareFamily {
  readonly id: FareFamilyId;
  readonly cabin: Cabin;
  /** What moving one direction to flights that cost `next` instead of `value` comes to, for `seated` passengers; a refusal when the fare cannot be changed. */
  change(policy: AirPolicy, seated: number, value: number, next: number): ChangeCost;
  /** What cancelling gives back once the 24 hours are over and nothing has been disrupted. */
  refund(policy: AirPolicy, seated: number, paid: PaidFor): FamilyRefund;
}

/** Free changes: a dearer fare is paid for, a cheaper one comes back as credit. Everything but insurance is refunded to the card. */
const flexible = (id: FareFamilyId, cabin: Cabin): FareFamily => ({
  id,
  cabin,
  change: (_policy, _seated, value, next) => ({ fee: 0, pay: Math.max(0, next - value), credit: Math.max(0, value - next), forfeit: 0 }),
  refund: (_policy, _seated, paid) => ({ method: "card", amount: paid.transport + paid.seats + paid.bags + paid.extras + paid.sunk }),
});

export const FARE_FAMILIES: Readonly<Record<FareFamilyId, FareFamily>> = {
  basic: {
    id: "basic",
    cabin: "economy",
    change: () => {
      throw new AirRefusal("FARE_NOT_CHANGEABLE", "a Basic fare cannot be changed");
    },
    refund: () => ({ method: "none", amount: 0 }),
  },
  standard: {
    id: "standard",
    cabin: "economy",
    change: (policy, seated, value, next) => ({ fee: cents(policy.changeFee.standard ?? 0) * seated, pay: Math.max(0, next - value), credit: 0, forfeit: Math.max(0, value - next) }),
    // Fare and taxes come back as credit, less the fee per passenger; seats, bags and extras are not refunded.
    refund: (policy, seated, paid) => {
      const amount = Math.max(0, paid.transport - cents(policy.cancellationFee) * seated);
      return { method: amount > 0 ? "credit" : "none", amount };
    },
  },
  flex: flexible("flex", "economy"),
  business: flexible("business", "business"),
};

export const fareFamilyOf = (id: string): FareFamily => {
  const family = (FARE_FAMILIES as Record<string, FareFamily | undefined>)[id];
  if (!family) throw new AirRefusal("UNKNOWN_FARE_FAMILY", `no fare family ${id}: basic, standard, flex or business`);
  return family;
};

/** The families sold in a cabin, cheapest first. */
export const familiesIn = (cabin: Cabin): FareFamily[] => Object.values(FARE_FAMILIES).filter((f) => f.cabin === cabin);

/** What a loyalty tier is worth, by tier; nothing for no membership. */
export function tierBenefits(policy: AirPolicy, tier: TierId | null | undefined): { freeFirstBag: boolean; freeStandardSeats: boolean } {
  const held = tier ? policy.tiers[tier] : undefined;
  return { freeFirstBag: held?.freeFirstBag ?? false, freeStandardSeats: held?.freeStandardSeats ?? false };
}

/** Checked bags a passenger brings free: the fare family's, and one at least for a tier that gives the first bag. */
export function includedBags(policy: AirPolicy, family: FareFamilyId, tier: TierId | null | undefined): number {
  return Math.max(policy.includedBags[family], tierBenefits(policy, tier).freeFirstBag ? 1 : 0);
}

/**
 * What a passenger's checked bags cost on one direction, in cents: each bag beyond the included ones at its own
 * price (first, second, third), from the price list of when it is bought. `already` bags were paid for before.
 */
export function bagFee(policy: AirPolicy, family: FareFamilyId, tier: TierId | null | undefined, bags: number, when: "atBooking" | "later", already = 0): number {
  const free = includedBags(policy, family, tier);
  let total = 0;
  for (let bag = already + 1; bag <= bags; bag++) if (bag > free) total += cents(policy.bagFees[when][bag - 1] ?? 0);
  return total;
}
