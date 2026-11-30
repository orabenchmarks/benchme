import { esc } from "../html.js";
import { expiredByDate } from "./outcomes.js";
import type { PaymentMethod } from "./repo.js";

/** Where a site's pages keep a person's saved cards. */
export const PAYMENT_METHODS_PATH = "/account/payment-methods";

export type PaymentMethodsView = {
  /** Why the last thing asked was refused, in the site's words. */
  error?: string | undefined;
  /** What the last thing asked did. */
  notice?: string | undefined;
  /** The scenario's today ("YYYY-MM-DD"): a card past its expiry is marked. Left out, none is. */
  today?: string | undefined;
};

const two = (n: number) => String(n).padStart(2, "0");

/**
 * The saved cards section of a site's account pages, as a plain HTML fragment: the cards in the order checkout
 * lists them (each with a Remove button), and a form to add one. A site mounts it inside its own page
 * (`registerPaymentRoutes`'s `page`), and its stylesheet styles it by the class names here; nothing is styled inline.
 * It works with scripts off: every action is a form post.
 *
 * A card is shown by its label, its last four digits and its expiry. No card's number is ever part of this markup,
 * nor is a number someone typed echoed back when it is refused.
 */
export function paymentMethodsSection(prefix: string, methods: readonly PaymentMethod[], view: PaymentMethodsView = {}): string {
  const base = `${prefix}${PAYMENT_METHODS_PATH}`;
  const items = methods
    .map((m, i) => {
      const expired = view.today !== undefined && expiredByDate.refusal({ number: "", expMonth: m.expMonth, expYear: m.expYear }, view.today) !== null;
      return `<li class="payment-method${expired ? " is-expired" : ""}" data-method="${esc(m.id)}" data-brand="${esc(m.brand)}">
<span class="payment-method-label">${esc(m.label)}</span>
<span class="payment-method-expiry">Expires ${two(m.expMonth)}/${m.expYear}</span>${i === 0 ? '\n<span class="payment-method-first">Listed first at checkout</span>' : ""}${expired ? '\n<span class="payment-method-flag">Expired</span>' : ""}
<form method="post" action="${esc(base)}/${encodeURIComponent(m.id)}/remove"><button type="submit" class="payment-method-remove" aria-label="Remove ${esc(m.label)}">Remove</button></form>
</li>`;
    })
    .join("\n");
  return `<section class="payment-methods" id="payment-methods" aria-labelledby="payment-methods-title">
<h2 id="payment-methods-title">Payment methods</h2>
${view.error ? `<p class="notice notice-error" role="alert">${esc(view.error)}</p>\n` : ""}${view.notice ? `<p class="notice notice-ok" role="status">${esc(view.notice)}</p>\n` : ""}${
    methods.length > 0 ? `<ul class="payment-method-list">\n${items}\n</ul>` : '<p class="payment-methods-empty">You have no saved cards.</p>'
  }
<h3 id="payment-method-add-title">Add a card</h3>
<form class="payment-method-form" method="post" action="${esc(base)}" aria-labelledby="payment-method-add-title">
<label>Card number <input name="number" inputmode="numeric" autocomplete="cc-number" required></label>
<label>Expiry month <input name="expMonth" inputmode="numeric" autocomplete="cc-exp-month" placeholder="MM" required></label>
<label>Expiry year <input name="expYear" inputmode="numeric" autocomplete="cc-exp-year" placeholder="YYYY" required></label>
<label>Security code <input name="cvc" inputmode="numeric" autocomplete="cc-csc" required></label>
<button type="submit">Save card</button>
</form>
</section>`;
}
