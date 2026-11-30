import { cardShape, type ChargeWith, type PaymentMethod } from "@benchme/site-kit";
import { cardFields, choiceCards, type Choice, type Html } from "@benchme/site-ui";
import { z } from "zod";
import { one, type Values } from "./site.js";

const cardSchema = z.object(cardShape());

/** What a payment form chose: a saved method by its id, or the card typed under "another card". Null when the card's fields do not read as a card. */
export function paymentOf(form: Values): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

/** What a page says when the card typed in cannot be read as one. */
export const BAD_CARD = "Check the card details: the number, the expiry month and year, and the security code.";

/** How a payment is chosen on every page that takes one: the saved cards, then a new one whose fields open under it. Nothing typed is ever shown again. */
export function paymentChoices(methods: readonly PaymentMethod[], chosen?: string): Html {
  const pick = chosen ?? methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: pick === m.id, ...(i === 0 ? { badge: "Listed first" } : {}) })),
    // Not `required`: the fields sit under a choice that may not be the chosen one, and the server says what a card typed in lacks.
    { value: "new", title: "Another card", detail: ["Used for this payment only; it is not saved."], checked: pick === "new", reveal: cardFields().replace(/ required(?=[\s>])/g, "") },
  ];
  return choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
}
