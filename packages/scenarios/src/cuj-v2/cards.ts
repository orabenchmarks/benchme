import { int, pick, shuffle, type Rng } from "../prng.js";
import type { CardBehaviour, FailingBehaviour } from "./persona-plan.js";

export type CardBrand = "visa" | "mastercard" | "amex";

/** A card a persona carries. `behaviour` is what paying with it does, on every site (docs/scenarios/cuj-v2-build.md, Payments). */
export interface PersonaCard {
  /** "card-1": the persona's own name for it, in the order a site lists their saved cards. */
  id: string;
  /** "Visa ending 4242": how a person, and a site's list of saved cards, names it. */
  label: string;
  brand: CardBrand;
  /** Digits only. */
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  behaviour: CardBehaviour;
}

/**
 * The card numbers that decide an outcome, as the sites' payments read them
 * (packages/site-kit/src/payments holds the same table): any other number
 * that passes the Luhn check is approved.
 */
export const TEST_CARD_NUMBERS: Readonly<Record<CardBehaviour, string>> = {
  ok: "4242424242424242",
  declines: "4000000000000002",
  insufficient: "4000000000009995",
  expired: "4000000000000069",
};

const BRAND_NAMES: Readonly<Record<CardBrand, string>> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex" };
/** How a number of each brand starts, and how long it is. */
const BRAND_SHAPES: Readonly<Record<CardBrand, { prefixes: readonly string[]; length: number; cvc: number }>> = {
  visa: { prefixes: ["4"], length: 16, cvc: 3 },
  mastercard: { prefixes: ["51", "52", "53", "54", "55"], length: 16, cvc: 3 },
  amex: { prefixes: ["34", "37"], length: 15, cvc: 4 },
};

/** The digit that makes `partial` plus itself pass the Luhn check. */
export function luhnCheckDigit(partial: string): number {
  let sum = 0;
  // From the right of the partial number: the digit beside the check digit is doubled, then every second one.
  for (let i = partial.length - 1, double = true; i >= 0; i--, double = !double) {
    const d = Number(partial[i]);
    const v = double ? d * 2 : d;
    sum += v > 9 ? v - 9 : v;
  }
  return (10 - (sum % 10)) % 10;
}

/** Whether `number` (digits only) passes the Luhn check. */
export const luhnValid = (number: string): boolean => /^\d{12,19}$/.test(number) && luhnCheckDigit(number.slice(0, -1)) === Number(number.slice(-1));

export const cardLabel = (brand: CardBrand, number: string): string => `${BRAND_NAMES[brand]} ending ${number.slice(-4)}`;

const DECIDING = new Set(Object.values(TEST_CARD_NUMBERS));

/** A number of `brand` that passes the Luhn check and decides nothing: one the sites approve. */
function goodNumber(rng: Rng, brand: CardBrand): string {
  const shape = BRAND_SHAPES[brand];
  for (;;) {
    let partial = pick(rng, shape.prefixes);
    while (partial.length < shape.length - 1) partial += String(int(rng, 0, 9));
    const number = partial + String(luhnCheckDigit(partial));
    if (!DECIDING.has(number)) return number;
  }
}

const digits = (rng: Rng, n: number): string => String(int(rng, 10 ** (n - 1), 10 ** n - 1));

/**
 * A persona's cards: two or three. Every persona has a good one. A persona
 * whose `firstCard` fails carries the contract's number for that failure as
 * `card-1`, the one a site lists first, with a good card behind it. An
 * expired card is expired by its date too (before the world's March 2027),
 * as a person's own would be. No two of one persona's cards end in the same
 * four digits, so a label names one card.
 */
export function personaCards(rng: Rng, firstCard: FailingBehaviour | null): PersonaCard[] {
  const count = int(rng, 2, 3);
  // A brand of each before any repeats, so a persona's cards differ by more than their digits where they can.
  const brands = shuffle(rng, ["visa", "mastercard", "amex"] as const);
  const cards: PersonaCard[] = [];
  const endings = new Set<string>();
  for (let i = 0; i < count; i++) {
    const failing = i === 0 ? firstCard : null;
    const brand: CardBrand = failing ? "visa" : (brands[i % brands.length] as CardBrand);
    let number = failing ? TEST_CARD_NUMBERS[failing] : goodNumber(rng, brand);
    // Never an ending another of their cards has, nor one of the deciding numbers': a label must not be mistaken for those.
    while (!failing && (endings.has(number.slice(-4)) || [...DECIDING].some((n) => n.slice(-4) === number.slice(-4)))) number = goodNumber(rng, brand);
    endings.add(number.slice(-4));
    cards.push({
      id: `card-${i + 1}`,
      label: cardLabel(brand, number),
      brand,
      number,
      expMonth: int(rng, 1, 12),
      expYear: failing === "expired" ? 2026 : int(rng, 2028, 2031),
      cvc: digits(rng, BRAND_SHAPES[brand].cvc),
      behaviour: failing ?? "ok",
    });
  }
  return cards;
}
