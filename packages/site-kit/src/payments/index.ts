import type { CallerScope } from "../doors/caller.js";
import type { LedgerRules } from "../ledger/rules.js";
import { PaymentAccounts, Payments, type PaymentAccount, type PaymentsDeps } from "./payments.js";
import { PAYMENTS_LEDGER } from "./tools.js";

export { CARD_BRANDS, brandOf, cardLabel, cardShape, last4Of, luhnValid, normalizeCardNumber, readCard, type Card, type CardBrand, type CardInput } from "./card.js";
export { CARD_OUTCOME_RULES, CARD_REFUSAL_CODES, CardOutcomes, TEST_CARD_NUMBERS, byNumber, expiredByDate, type CardFacts, type CardOutcomeRule, type CardRefusal, type CardRefusalCode } from "./outcomes.js";
export { MemoryPaymentsRepo, type Charge, type ChargeMethod, type NewCharge, type NewRefund, type PaymentMethod, type PaymentsRepo, type Refund, type RefundRefusal, type StoredMethod } from "./repo.js";
export { PgPaymentsRepo } from "./pg-repo.js";
export { PAYMENT_MIGRATIONS, paymentsSql, paymentsTablesSql } from "./schema.js";
export {
  CHARGE_ERRORS,
  PAYMENT_METHOD_ERRORS,
  PaymentAccounts,
  Payments,
  REFUND_ERRORS,
  centsOf,
  storedMethodOf,
  type ChargeInput,
  type ChargeReceipt,
  type ChargeWith,
  type PaymentAccount,
  type PaymentsDeps,
  type RefundInput,
  type RefundReceipt,
} from "./payments.js";
export { PAYMENTS_LEDGER, PAYMENT_TOOLS, chargeWith, paymentMethodShape, paymentShape, registerPaymentTools, type PaymentChoice, type PaymentToolsDeps } from "./tools.js";
export { PAYMENT_METHODS_PATH, paymentMethodsSection, type PaymentMethodsView } from "./pages.js";
export { registerPaymentRoutes, type PaymentRoutesDeps } from "./routes.js";

/** What a site's payments are made of once composed: money for its own rules, and the account a person sees, with the ledger kept. */
export type SitePayments = { payments: Payments; account: PaymentAccount; callers: CallerScope };

/**
 * A site's payments, composed: `payments` (charge and refund, called inside the site's own writes) and `account`
 * (saved methods and charges as a person sees them, wrapped with the site's ledger so every door records them and a
 * write asks for a sign-in). Hand `account` and `callers` to `registerPaymentTools` and `registerPaymentRoutes`.
 */
export function sitePayments(doors: { callers: CallerScope; ledgered<R extends object>(repo: R, rules: LedgerRules<R>): R }, d: PaymentsDeps): SitePayments {
  return { payments: new Payments(d), account: doors.ledgered<PaymentAccount>(new PaymentAccounts(d), PAYMENTS_LEDGER), callers: doors.callers };
}
