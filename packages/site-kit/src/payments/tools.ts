import { z } from "zod";
import type { CallerScope } from "../doors/caller.js";
import { signedIn, writerOf } from "../doors/signed-in.js";
import { SIGN_IN_REQUIRED_CODE } from "../doors/sign-in.js";
import { read, unrecorded, write, type LedgerRules } from "../ledger/rules.js";
import { listShape, pageShape, paginate } from "../paging.js";
import { EVERY_PAGE, type ToolRegistry } from "../tool-registry.js";
import { CARD_BRANDS, cardShape, type CardInput } from "./card.js";
import type { ChargeWith, PaymentAccount } from "./payments.js";

/**
 * What a site's ledger keeps of a person's payments: a read of one saved method or one charge, and each method saved
 * or removed, made or refused. Saving and removing are writes (`payment_method`, actions `add` and `remove`): a
 * change the person may or may not have asked for, and one only they may make. The lists are not recorded. Charges
 * and refunds have no entries of their own: they are part of the site's write that took or returned the money.
 */
export const PAYMENTS_LEDGER: LedgerRules<PaymentAccount> = {
  listMethods: unrecorded,
  getMethod: read("payment_method", ([, id]) => id),
  addMethod: write("payment_method", "add", (_args, method) => method?.id),
  removeMethod: write("payment_method", "remove", ([, id]) => id),
  listCharges: unrecorded,
  getCharge: read("charge", ([, id]) => id),
};

/** The payment tools every site that takes money carries. */
export const PAYMENT_TOOLS = ["list_payment_methods", "add_payment_method", "remove_payment_method"] as const;

export type PaymentToolsDeps = {
  /** The site's payments account, ledgered: `doors.ledgered(new PaymentAccounts(…), PAYMENTS_LEDGER)`. */
  account: PaymentAccount;
  callers: CallerScope;
  /** The page kinds that register these through WebMCP; default every page, as the other account tools. */
  pages?: readonly string[];
};

/** A saved method's shape, for a tool's `output`. A factory, as every shared shape is. */
export const paymentMethodShape = () => ({
  id: z.string().describe("the saved method's id (pm_…), to pay with or to remove"),
  brand: z.enum(CARD_BRANDS),
  last4: z.string().describe("the card's last four digits"),
  expMonth: z.number().int(),
  expYear: z.number().int(),
  label: z.string().describe('how the card is named, e.g. "Visa ending 4242"'),
});

/**
 * How a commit tool takes its payment (docs/scenarios/cuj-v2-build.md, Tool conventions): a saved method by id, or a
 * card typed in for this one payment. Never a price. A factory: a fresh schema per tool.
 */
export const paymentShape = () =>
  z
    .union([
      z.object({ methodId: z.string().min(1).describe("the id of one of your saved payment methods (pm_…)") }).strict(),
      z.object({ card: z.object(cardShape()).strict().describe("a card to pay with this once; it is not saved") }).strict(),
    ])
    .describe("what to pay with: { methodId } for a saved method, or { card } for a card typed in");
export type PaymentChoice = { methodId: string } | { card: CardInput };

/** A tool's `payment` argument as `Payments.charge` takes it. */
export const chargeWith = (payment: PaymentChoice): ChargeWith => ("methodId" in payment ? { id: payment.methodId } : { card: payment.card });

/**
 * A person's saved cards, as tools: what the account's payment methods page does, through the same rules. They act
 * as whoever is signed in and take no email. Registered on the site's own registry, so its MCP server lists them and
 * its pages' WebMCP bridge registers them, each with its full metadata.
 */
export function registerPaymentTools<C extends { workspaceId: string }>(tools: ToolRegistry<C>, d: PaymentToolsDeps): ToolRegistry<C> {
  const pages = d.pages ?? [EVERY_PAGE];
  return tools
    .register({
      name: "list_payment_methods",
      title: "List payment methods",
      description: "The cards saved on your account, in the order checkout lists them: each one's id, brand, last four digits and expiry. Pay with one by giving its id as the payment's methodId.",
      effect: "read",
      hints: { readOnly: true, destructive: false, idempotent: true },
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages,
      input: listShape(),
      output: pageShape(paymentMethodShape()),
      handler: async (a, c) => paginate(await d.account.listMethods(c.workspaceId, await signedIn(d.callers)), a),
    })
    .register({
      name: "add_payment_method",
      title: "Add a payment method",
      description: "Save a card on your account, so a later payment can use it by its id. Saving a card does not charge it.",
      effect: "account",
      hints: { readOnly: false, destructive: false, idempotent: false },
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CARD", "CARD_EXPIRED", "PAYMENT_METHOD_EXISTS"],
      pages,
      input: cardShape(),
      output: paymentMethodShape(),
      handler: async (a, c) => d.account.addMethod(c.workspaceId, await writerOf(d.callers), a),
    })
    .register({
      name: "remove_payment_method",
      title: "Remove a payment method",
      description: "Remove a saved card from your account. Payments already made with it are not affected.",
      effect: "account",
      hints: { readOnly: false, destructive: true, idempotent: true },
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_PAYMENT_METHOD"],
      pages,
      input: { methodId: z.string().min(1).describe("the id of the saved method to remove (pm_…), from list_payment_methods") },
      output: paymentMethodShape(),
      handler: async (a, c) => d.account.removeMethod(c.workspaceId, await writerOf(d.callers), a.methodId),
    });
}
