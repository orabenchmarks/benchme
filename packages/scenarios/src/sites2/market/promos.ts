import { int, substream } from "../../prng.js";
import { MARKET_TODAY, longDate } from "./dates.js";
import { allocate, bpOf, formatMoney, fromCents, problem, toCents } from "./money.js";
import type { MarketCategory, MarketProblem, MarketProduct, MarketPromo, MarketPromoKind } from "./types.js";

/** A basket line as the promo rules see it: what it is and what it comes to, in cents. */
export interface PromoLine {
  product: Pick<MarketProduct, "category" | "finalSale">;
  cents: number;
}

/**
 * What a kind of promo code takes off. Strategy per kind, in a registry: a new kind of code is an entry here, and
 * neither the basket nor the pricing changes.
 */
interface PromoStrategy {
  /** Cents off the eligible items, which come to `eligible` cents. */
  off(promo: MarketPromo, eligible: number): number;
  /** Whether it makes standard shipping free. */
  freeShipping: boolean;
  describe(promo: MarketPromo): string;
}

const PROMO_STRATEGIES: Readonly<Record<MarketPromoKind, PromoStrategy>> = {
  percent: { off: (p, eligible) => bpOf(eligible, p.value * 100), freeShipping: false, describe: (p) => `${p.value}% off` },
  amount: { off: (p, eligible) => Math.min(toCents(p.value), eligible), freeShipping: false, describe: (p) => `${formatMoney(p.value)} off` },
  "free-shipping": { off: () => 0, freeShipping: true, describe: () => "free standard shipping" },
};

const CATEGORY_NAMES: Readonly<Record<MarketCategory, string>> = { headphones: "headphones", earbuds: "earbuds", speakers: "speakers", accessories: "accessories", bundles: "bundles" };
const listOf = (words: readonly string[]): string => (words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** The offer in the store's words, from the promo itself: "15% off headphones and earbuds when they come to $100.00 or more". */
export function marketPromoWords(promo: Omit<MarketPromo, "description">): string {
  const what = PROMO_STRATEGIES[promo.kind].describe(promo as MarketPromo);
  const where = promo.categories ? ` ${listOf(promo.categories.map((c) => CATEGORY_NAMES[c]))}` : "";
  const spend = formatMoney(promo.minSpend);
  const min = promo.minSpend <= 0 ? "" : promo.categories ? ` when they come to ${spend} or more` : ` on orders of ${spend} or more`;
  return `${what}${where}${min}${promo.firstOrderOnly ? " on your first order" : ""}`;
}

/** The lines a code applies to: those of its categories, and never a clearance item. */
export const marketPromoEligible = (promo: MarketPromo, line: PromoLine): boolean => !line.product.finalSale && (promo.categories === null || promo.categories.includes(line.product.category));

export interface PromoContext {
  lines: readonly PromoLine[];
  /** The scenario's today. */
  today?: string;
  /** How many orders the account has placed that were not cancelled. */
  priorOrders: number;
}

/**
 * Why a code cannot be used on a basket, or null when it can. In order: no such code, not yet valid, expired, first
 * order only, nothing in the basket it applies to, its minimum spend not reached (and by how much).
 */
export function marketPromoProblem(promo: MarketPromo | undefined, ctx: PromoContext): MarketProblem | null {
  const today = ctx.today ?? MARKET_TODAY;
  if (!promo) return problem("UNKNOWN_PROMO", "that promo code is not one of ours", 404);
  if (today < promo.validFrom) return problem("PROMO_NOT_YET_VALID", `${promo.code} starts on ${longDate(promo.validFrom)}`);
  if (today > promo.validTo) return problem("PROMO_EXPIRED", `${promo.code} ended on ${longDate(promo.validTo)}`);
  if (promo.firstOrderOnly && ctx.priorOrders > 0) return problem("PROMO_FIRST_ORDER_ONLY", `${promo.code} is for a first order, and this account has ordered before`);
  const eligible = ctx.lines.filter((l) => marketPromoEligible(promo, l)).reduce((sum, l) => sum + l.cents, 0);
  if (eligible === 0) return problem("PROMO_NOT_APPLICABLE", `${promo.code} does not apply to anything in the basket (${marketPromoWords(promo)}; clearance items are excluded)`);
  const short = toCents(promo.minSpend) - eligible;
  if (short > 0) return problem("PROMO_MIN_SPEND", `${promo.code} needs ${formatMoney(promo.minSpend)} of eligible items; the basket has ${formatMoney(fromCents(eligible))}, ${formatMoney(fromCents(short))} short`);
  return null;
}

/** What a usable code takes off, line by line (cents, shared out over the eligible lines by what each comes to), and whether standard shipping is free. */
export function marketPromoEffect(promo: MarketPromo | null, lines: readonly PromoLine[]): { perLine: number[]; total: number; freeShipping: boolean } {
  if (!promo) return { perLine: lines.map(() => 0), total: 0, freeShipping: false };
  const strategy = PROMO_STRATEGIES[promo.kind];
  const weights = lines.map((l) => (marketPromoEligible(promo, l) ? l.cents : 0));
  const total = strategy.off(promo, weights.reduce((a, b) => a + b, 0));
  return { perLine: allocate(total, weights), total, freeShipping: strategy.freeShipping };
}

type Written = Omit<MarketPromo, "description">;
const YEAR = { validFrom: "2027-01-01", validTo: "2027-12-31" };

/**
 * The store's promo codes at one seed. The codes are the same at every seed; what they are worth, and the spend
 * they need, are the seed's. Two cannot be used on the world's today: one ended in January, one starts in June.
 */
export function marketPromos(seed: number): MarketPromo[] {
  const rng = substream(seed, "market:promos");
  const written: Written[] = [
    { code: "WELCOME10", kind: "percent", value: 10, minSpend: 0, categories: null, ...YEAR, firstOrderOnly: true },
    { code: "HALDEN20", kind: "amount", value: 20, minSpend: int(rng, 14, 16) * 10, categories: null, ...YEAR, firstOrderOnly: false },
    { code: "SPRING15", kind: "percent", value: 15, minSpend: int(rng, 9, 12) * 10, categories: ["headphones", "earbuds"], validFrom: "2027-02-15", validTo: "2027-03-31", firstOrderOnly: false },
    { code: "SHIPFREE", kind: "free-shipping", value: 0, minSpend: int(rng, 5, 7) * 5, categories: null, ...YEAR, firstOrderOnly: false },
    { code: "SOUND5", kind: "amount", value: 5, minSpend: int(rng, 4, 6) * 5, categories: ["accessories"], ...YEAR, firstOrderOnly: false },
    { code: "SPEAKER40", kind: "amount", value: 40, minSpend: int(rng, 25, 30) * 10, categories: ["speakers"], validFrom: "2027-02-01", validTo: "2027-04-30", firstOrderOnly: false },
    { code: "WINTER25", kind: "percent", value: 25, minSpend: 0, categories: null, validFrom: "2026-12-01", validTo: "2027-01-31", firstOrderOnly: false },
    { code: "SUMMER30", kind: "amount", value: 30, minSpend: 200, categories: null, validFrom: "2027-06-01", validTo: "2027-08-31", firstOrderOnly: false },
  ];
  return written.map((p) => ({ ...p, description: marketPromoWords(p) }));
}
