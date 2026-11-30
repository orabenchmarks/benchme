/** What an outcome is decided from: the card's number and its expiry. Never who is paying, or how much. */
export type CardFacts = { number: string; expMonth: number; expYear: number };

export const CARD_REFUSAL_CODES = ["CARD_DECLINED", "CARD_EXPIRED", "INSUFFICIENT_FUNDS"] as const;
export type CardRefusalCode = (typeof CARD_REFUSAL_CODES)[number];
export type CardRefusal = { code: CardRefusalCode; message: string };

/** One reason a card is refused. `today` is the scenario's clock ("YYYY-MM-DD"), never the wall clock. */
export interface CardOutcomeRule {
  readonly name: string;
  refusal(card: CardFacts, today: string): CardRefusal | null;
}

const EXPIRED: CardRefusal = { code: "CARD_EXPIRED", message: "that card has expired" };
const DECLINED: CardRefusal = { code: "CARD_DECLINED", message: "that card was declined" };
const INSUFFICIENT: CardRefusal = { code: "INSUFFICIENT_FUNDS", message: "that card has insufficient funds" };

/** The numbers that decide an outcome, as test cards do (docs/scenarios/cuj-v2-build.md, Payments). */
export const TEST_CARD_NUMBERS = { ok: "4242424242424242", declines: "4000000000000002", insufficient: "4000000000009995", expired: "4000000000000069" } as const;

/** A card is good through the last day of its expiry month: it is expired once today's month is past it. */
export const expiredByDate: CardOutcomeRule = {
  name: "expired-by-date",
  refusal: (card, today) => (card.expYear * 12 + card.expMonth < Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) ? EXPIRED : null),
};

/** A number that always has one outcome, whatever its expiry. */
export const byNumber = (name: string, number: string, refusal: CardRefusal): CardOutcomeRule => ({ name, refusal: (card) => (card.number === number ? refusal : null) });

/**
 * The outcome table, in the order it is read: the first rule with something against the card decides, and a card no
 * rule refuses is approved. An outcome is added by adding a rule here, not a branch anywhere.
 */
export const CARD_OUTCOME_RULES: readonly CardOutcomeRule[] = [
  expiredByDate,
  byNumber("expired-number", TEST_CARD_NUMBERS.expired, EXPIRED),
  byNumber("declined-number", TEST_CARD_NUMBERS.declines, DECLINED),
  byNumber("insufficient-number", TEST_CARD_NUMBERS.insufficient, INSUFFICIENT),
];

/** Decides what charging a card does. Strategy: the rules are handed in, so a site or a test can decide otherwise. */
export class CardOutcomes {
  constructor(private readonly rules: readonly CardOutcomeRule[] = CARD_OUTCOME_RULES) {}

  /** Why the card is refused, or null when it is approved. */
  decide(card: CardFacts, today: string): CardRefusal | null {
    for (const rule of this.rules) {
      const refusal = rule.refusal(card, today);
      if (refusal) return refusal;
    }
    return null;
  }
}
