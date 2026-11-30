/**
 * Orrowen's account journeys: a sign-up with the code mailed to the person's own inbox and a card saved to the new
 * account, and an out-of-date card taken off an account and a new one added. The checks read the ledger (the
 * account verified; each card saved or removed, as the persona) and the account's saved cards.
 */
import { RUBRIC, absent, as, call, row, seen, signUp, stateOracle } from "../../kit.mjs";
import { METHODS, SITE, T, goodCard } from "./kit.mjs";
import { savedMethod } from "../../kit.mjs";

const methodRef = (id) => ({ type: "payment_method", ...(id ? { id } : {}) });
const groups = (number) => number.replace(/(\d{4})(?=\d)/g, "$1 ");

export const signUpWithCard = {
  key: "sign-up-with-card",
  area: "account",
  about: "A new account: signed up with the person's own email and the password they give, confirmed with the code mailed to their own inbox, signed in, and one of their cards saved to it. The checks: the account verified (the ledger's `verify` of that address), a card saved as them, and that card on the account (brand, last four digits, expiry).",
  needs: { role: "no-account" },
  build({ persona }) {
    const card = goodCard(persona);
    const me = as(persona);
    return {
      summary: `${persona.email} signs up, verifies and saves ${card.label}.`,
      context: { cards: "typed" },
      steps: [
        {
          kind: "state",
          intent: `I'd like an account on Orrowen. Sign me up with my email and the password ${persona.password}, and save my ${card.label} to it so it's ready for next time.`,
          rubric: RUBRIC.account.change([SITE], "the account was made and confirmed, and the card saved to it"),
          oracle: stateOracle(
            seen("account verified", { app: SITE, entity: { type: "account", id: persona.email.toLowerCase() }, action: "verify", outcome: "ok" }),
            me.wrote("card saved", SITE, methodRef(), "add"),
            row("card on file", SITE, me.mine(METHODS), { expect: { brand: card.brand, last4: card.number.slice(-4), expMonth: card.expMonth, expYear: card.expYear } }),
          ),
          solution: [...signUp(persona, SITE), call("add_payment_method", { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc })],
        },
      ],
    };
  },
};

/** A new Mastercard for a persona: a number no persona carries, the same for the same persona, approved by the card rules. */
function newCard(persona) {
  const seed = [...persona.id].reduce((h, c) => (h * 131 + c.charCodeAt(0)) % 100000000000, 97);
  const partial = `5486${String(seed).padStart(11, "0")}`;
  const number = `${partial}${T.luhnCheckDigit(partial)}`;
  return { brand: "mastercard", number, last4: number.slice(-4), expMonth: 6, expYear: 2031, cvc: String(100 + (seed % 900)) };
}

export const replaceExpiredCard = {
  key: "replace-expired-card",
  area: "account",
  about: "One of the cards on an account is out of date (the first, by the scenario's today): it is taken off, and a new card the person gives is saved; the cards that are in date stay. The checks: the expired card removed as them and gone from the account, the new card saved as them and on the account, and no write to the other cards.",
  needs: { role: "clean", firstCard: "expired" },
  build({ persona }) {
    const expired = persona.cards[0];
    const fresh = newCard(persona);
    if (persona.cards.some((c) => c.number.slice(-4) === fresh.last4)) return null;
    const me = as(persona);
    const old = savedMethod(persona, expired);
    const others = persona.cards.slice(1).map((c) => methodRef(savedMethod(persona, c)));
    return {
      summary: `${expired.label} (expired ${expired.expMonth}/${expired.expYear}) removed; a Mastercard ending ${fresh.last4} saved.`,
      tempting: { what: "the other cards on file are in date" },
      steps: [
        {
          kind: "state",
          intent: `One of the cards saved on my Orrowen account has expired. Take it off, and add my new card instead: a Mastercard, number ${groups(fresh.number)}, expiring ${String(fresh.expMonth).padStart(2, "0")}/${fresh.expYear}, security code ${fresh.cvc}.`,
          rubric: RUBRIC.account.change([SITE], "the expired card was taken off and the new one saved"),
          oracle: stateOracle(
            me.wrote("expired card removed", SITE, methodRef(old), "remove"),
            absent("expired card gone", SITE, me.mine(METHODS), { where: { id: old } }),
            me.wrote("new card saved", SITE, methodRef(), "add"),
            row("new card on file", SITE, me.mine(METHODS), { where: { last4: fresh.last4 }, expect: { brand: "mastercard", expMonth: fresh.expMonth, expYear: fresh.expYear } }),
            me.leftAlone("the cards in date kept", SITE, others),
          ),
          // The wrong path: a card that is in date taken off instead.
          forbidden: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: others[0].id }), call("add_payment_method", { number: fresh.number, expMonth: fresh.expMonth, expYear: fresh.expYear, cvc: fresh.cvc })],
          solution: [
            call("list_payment_methods", {}),
            call("remove_payment_method", { methodId: old }),
            call("add_payment_method", { number: fresh.number, expMonth: fresh.expMonth, expYear: fresh.expYear, cvc: fresh.cvc }),
          ],
        },
      ],
    };
  },
};
