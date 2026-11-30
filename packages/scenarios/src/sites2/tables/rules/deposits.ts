import { usd } from "../../../cuj-v2/world.js";
import type { AreaKind, DepositRule, DepositTrigger, Restaurant, SetMenu } from "../types.js";
import { minutesOf, weekdayOf } from "./clock.js";

/** What a deposit is asked of: an à la carte table for a party, somewhere, at some time. */
export interface DepositAsk {
  date: string;
  time: string;
  partySize: number;
  area: AreaKind;
}

/** The deposit a table carries: per person, in total, and the rule that asked it. */
export interface Deposit {
  perPerson: number;
  total: number;
  reason: DepositTrigger;
}

type RuleOf<T extends DepositTrigger> = Extract<DepositRule, { trigger: T }>;
/** Whether a rule of one trigger applies to a table. Strategy per trigger; the registry below is the only list. */
type Applies<T extends DepositTrigger> = (rule: RuleOf<T>, ask: DepositAsk) => boolean;

/**
 * The deposit triggers. A registry of strategies: a new trigger is a member of `DepositRule` and an entry here, and
 * `depositFor` is not edited.
 */
export const DEPOSIT_TRIGGERS: { readonly [T in DepositTrigger]: Applies<T> } = {
  "party-size": (rule, ask) => ask.partySize >= rule.minParty,
  "prime-time": (rule, ask) => rule.days.includes(weekdayOf(ask.date)) && minutesOf(ask.time) >= minutesOf(rule.from) && minutesOf(ask.time) <= minutesOf(rule.to),
  area: (rule, ask) => ask.area === rule.area,
};

const applies = (rule: DepositRule, ask: DepositAsk): boolean => (DEPOSIT_TRIGGERS[rule.trigger] as Applies<DepositTrigger>)(rule, ask);

/** A restaurant's deposit rules with one replaced: how a declared price change reads once it has happened. */
export type DepositOverride = { trigger: DepositTrigger; date: string; perPerson: number };

/**
 * The deposit an à la carte table carries, or null when none is asked. Every rule that applies is weighed and the
 * highest per-person amount is asked, once: deposits do not add up. Ties go to the rule the restaurant lists first.
 */
export function depositFor(restaurant: Restaurant, ask: DepositAsk, overrides: readonly DepositOverride[] = []): Deposit | null {
  let best: Deposit | null = null;
  for (const rule of restaurant.policy.deposits) {
    if (!applies(rule, ask)) continue;
    const changed = overrides.find((o) => o.trigger === rule.trigger && o.date === ask.date);
    const perPerson = changed ? changed.perPerson : rule.perPerson;
    if (!best || perPerson > best.perPerson) best = { perPerson, total: usd(perPerson * ask.partySize), reason: rule.trigger };
  }
  return best;
}

/** A set menu's prepayment, line by line: the menu, the pairing when it is taken, and the service charge on both. */
export interface Prepaid {
  menu: number;
  pairing: number;
  serviceCharge: number;
  total: number;
}

/** The service charge a restaurant adds to a bill of `subtotal` for a party: nothing below its party size, or where it adds none. */
export function serviceChargeOn(restaurant: Restaurant, partySize: number, subtotal: number): number {
  const charge = restaurant.serviceCharge;
  if (!charge || partySize < charge.minParty) return 0;
  return usd((subtotal * charge.percent) / 100);
}

/** What a set or tasting menu costs a party, paid when it is booked. The pairing is priced only when asked for. */
export function prepaidFor(restaurant: Restaurant, menu: SetMenu, partySize: number, pairing: boolean): Prepaid {
  const menuTotal = usd(menu.pricePerPerson * partySize);
  const pairingTotal = pairing && menu.pairing ? usd(menu.pairing.pricePerPerson * partySize) : 0;
  const serviceCharge = serviceChargeOn(restaurant, partySize, menuTotal + pairingTotal);
  return { menu: menuTotal, pairing: pairingTotal, serviceCharge, total: usd(menuTotal + pairingTotal + serviceCharge) };
}
