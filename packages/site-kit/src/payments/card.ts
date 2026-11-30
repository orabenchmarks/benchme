import { z } from "zod";
import { DomainError } from "../domain-error.js";

export const CARD_BRANDS = ["visa", "mastercard", "amex"] as const;
export type CardBrand = (typeof CARD_BRANDS)[number];

/** A card as a person types it. */
export type CardInput = { number: string; expMonth: number; expYear: number; cvc: string };
/** A card the site can charge: its number as digits, and the brand the number is of. */
export type Card = CardInput & { brand: CardBrand };

/**
 * A card's fields as a tool, a REST body or a form takes them. A factory: every call gives fresh schema instances, so
 * a tool that uses it twice advertises no "$ref" (tools/mcp-tool-schemas.mjs). Numbers are coerced, so a form's
 * strings read as a body's numbers do.
 */
export const cardShape = () => ({
  number: z.string().min(1).describe("the card number, 15 or 16 digits; spaces are allowed"),
  expMonth: z.coerce.number().int().min(1).max(12).describe("the month the card expires, 1 to 12"),
  expYear: z.coerce.number().int().min(2000).max(2099).describe("the year the card expires, four digits"),
  cvc: z.string().min(1).describe("the security code: 3 digits, or 4 on an Amex card"),
});

const BRAND_NAMES: Readonly<Record<CardBrand, string>> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex" };
/** How a number of each brand starts and how long it and its security code are. A brand is added here and nowhere else. */
const BRAND_SHAPES: readonly { brand: CardBrand; number: RegExp; cvcDigits: number }[] = [
  { brand: "visa", number: /^4\d{15}$/, cvcDigits: 3 },
  { brand: "mastercard", number: /^5[1-5]\d{14}$/, cvcDigits: 3 },
  { brand: "amex", number: /^3[47]\d{13}$/, cvcDigits: 4 },
];

/** A card number as the site keeps it: digits only, whatever spaces or dashes it was typed with. */
export const normalizeCardNumber = (number: string): string => number.replace(/[\s-]/g, "");

/** Whether `number` (digits only) passes the Luhn check. */
export function luhnValid(number: string): boolean {
  if (!/^\d{12,19}$/.test(number)) return false;
  let sum = 0;
  // From the right: every second digit is doubled, starting with the one beside the check digit.
  for (let i = number.length - 1, double = false; i >= 0; i--, double = !double) {
    const d = Number(number[i]);
    const v = double ? d * 2 : d;
    sum += v > 9 ? v - 9 : v;
  }
  return sum % 10 === 0;
}

export const brandOf = (number: string): CardBrand | null => BRAND_SHAPES.find((s) => s.number.test(number))?.brand ?? null;
export const last4Of = (number: string): string => number.slice(-4);
/** "Visa ending 4242": how a person, and the list of saved cards, names a card. */
export const cardLabel = (brand: CardBrand, last4: string): string => `${BRAND_NAMES[brand]} ending ${last4}`;

const badCard = (message: string) => new DomainError("BAD_CARD", message, 422);

/**
 * A typed card as one the site can charge, or BAD_CARD: a number that is not a card number (not digits, the wrong
 * length, failing the Luhn check, or of no brand the site takes), a month or year that is not one, or a security code
 * of the wrong length. Whether the card is good for money is not asked here: that is the outcome's (./outcomes.ts).
 */
export function readCard(input: CardInput): Card {
  const number = normalizeCardNumber(input.number);
  if (!luhnValid(number)) throw badCard("that is not a valid card number");
  const shape = BRAND_SHAPES.find((s) => s.number.test(number));
  if (!shape) throw badCard("we take Visa, Mastercard and Amex cards");
  if (!Number.isInteger(input.expMonth) || input.expMonth < 1 || input.expMonth > 12) throw badCard("the expiry month is 1 to 12");
  if (!Number.isInteger(input.expYear) || input.expYear < 2000 || input.expYear > 2099) throw badCard("the expiry year is four digits");
  const cvc = input.cvc.trim();
  if (!/^\d+$/.test(cvc) || cvc.length !== shape.cvcDigits) throw badCard(`the security code on ${BRAND_NAMES[shape.brand]} cards is ${shape.cvcDigits} digits`);
  return { number, expMonth: input.expMonth, expYear: input.expYear, cvc, brand: shape.brand };
}
