import { z } from "zod";
import { accountShape } from "../../accounts/account-tools.js";
import type { AccountReader } from "../../accounts/profiles.js";
import { DomainError } from "../../domain-error.js";
import type { CallerScope } from "../../doors/caller.js";
import { SIGN_IN_REQUIRED_CODE } from "../../doors/sign-in.js";
import { signedIn, writerOf } from "../../doors/signed-in.js";
import { paginate } from "../../paging.js";
import type { PaymentAccount } from "../../payments/payments.js";
import type { PaymentMethod } from "../../payments/repo.js";
import { EVERY_PAGE, type ToolRegistry } from "../../tool-registry.js";
import { commonListShape, listed, listedShape } from "./shapes.js";

export type CommonKitToolsDeps = {
  callers: CallerScope;
  /** The site's account read, ledgered. */
  account: AccountReader;
  /** The site's payments account, ledgered. */
  payments: PaymentAccount;
};

/** The reason a commit is refused for when the account has no saved payment method to charge. */
export const NO_PAYMENT_METHOD_CODE = "NO_PAYMENT_METHOD";

/** A saved payment method as a `common` toolset answers it: its id, a name a person knows it by, and nothing of its number but the masked end. */
export const savedPaymentMethodShape = () => ({
  paymentMethodId: z.string(),
  name: z.string().describe('e.g. "Visa ending 4242".'),
  brand: z.string(),
  cardNumberMasked: z.string(),
  expires: z.string().describe("YYYY-MM"),
  isDefault: z.boolean().describe("The one a payment uses when none is named: the first saved."),
});

const methodOf = (m: PaymentMethod, i: number) => ({ paymentMethodId: m.id, name: m.label, brand: m.brand, cardNumberMasked: `•••• ${m.last4}`, expires: `${m.expYear}-${String(m.expMonth).padStart(2, "0")}`, isDefault: i === 0 });

/**
 * The saved payment method a commit charges: the one named, else the account's first. Refuses (NO_PAYMENT_METHOD) an
 * account with none saved, in words that say where a person adds one: a card's number and code are typed into the
 * site's own page, never handed to a tool.
 *
 * Nobody signed in has no method, and is not refused here: the commit goes on to the site's ledgered rules with
 * none, which is where a write by nobody is refused and recorded.
 */
export async function paymentMethodFor(d: Pick<CommonKitToolsDeps, "callers" | "payments">, ws: string, named: string | undefined): Promise<{ methodId: string }> {
  if (named !== undefined) return { methodId: named };
  const email = await writerOf(d.callers);
  if (email === "") return { methodId: "" };
  const first = (await d.payments.listMethods(ws, email))[0];
  if (!first) throw new DomainError(NO_PAYMENT_METHOD_CODE, "No payment method is saved on this account. The person adds a card on the site's payment methods page (Account, Payment methods); then make the call again.", 402);
  return { methodId: first.id };
}

/**
 * The tools every site's `common` toolset carries besides its own: the signed-in person's account, their saved
 * payment methods, and removing one. What they leave out is the point: no tool signs anybody up or in, verifies a
 * mailed code, or takes a card. Those are a person's to type into the site's own pages (sign-in, sign-up, payment
 * methods), and an agent in the person's browser works in the session those pages made.
 */
export function registerCommonKitTools<C extends { workspaceId: string }>(tools: ToolRegistry<C>, d: CommonKitToolsDeps): ToolRegistry<C> {
  return tools
    .register({
      name: "get_account",
      title: "Get my account",
      description: "The signed-in person's profile on this site: name, email, phone, address and, where the site keeps them, the people they live with. Use it for the name a reservation is under or a detail the user did not give.",
      schemaOrg: { action: null, object: "Person" },
      nounRationale: "'account' is every site's word for the signed-in Person's profile.",
      effect: "read",
      hints: { readOnly: true, destructive: false, idempotent: true },
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: {},
      output: accountShape(),
      examples: [{ input: {}, output: { email: "maren.okafor@inbox.example", name: "Maren Okafor", phone: null, birthDate: "1988-04-12", address: { line1: "14 Tanner Row", city: "Ostrand", postcode: "OS4 2LD" } } }],
      handler: async (_a, c) => {
        const account = await d.account.getAccount(c.workspaceId, await signedIn(d.callers));
        if (!account) throw new DomainError("NOT_FOUND", "this account has no profile on this site", 404);
        return account;
      },
    })
    .register({
      name: "list_payment_methods",
      title: "List my payment methods",
      description: "The cards saved on the signed-in account, the default first, each with the id a reservation or an order can be paid with (paymentMethodId). Card numbers are masked. A new card is added on the site's payment methods page, not through a tool.",
      schemaOrg: { action: null, object: "PaymentMethod" },
      effect: "read",
      hints: { readOnly: true, destructive: false, idempotent: true },
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: commonListShape(),
      output: listedShape("paymentMethods", savedPaymentMethodShape()),
      examples: [{ input: {}, output: { paymentMethods: [{ paymentMethodId: "pm_p014c1", name: "Visa ending 4242", brand: "visa", cardNumberMasked: "•••• 4242", expires: "2029-08", isDefault: true }] } }],
      handler: async (a, c) => listed("paymentMethods", paginate((await d.payments.listMethods(c.workspaceId, await signedIn(d.callers))).map(methodOf), a)),
    })
    .register({
      name: "remove_payment_method",
      title: "Remove a payment method",
      description: "Remove a saved card from the signed-in account (paymentMethodId from list_payment_methods). Payments already made with it are not affected. Only when the user asked to remove it.",
      schemaOrg: { action: "DeleteAction", object: "PaymentMethod" },
      effect: "account",
      hints: { readOnly: false, destructive: true, idempotent: true },
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_PAYMENT_METHOD"],
      pages: [EVERY_PAGE],
      input: { paymentMethodId: z.string().min(1) },
      output: { paymentMethodId: z.string(), removed: z.boolean() },
      examples: [{ input: { paymentMethodId: "pm_p014c2" }, output: { paymentMethodId: "pm_p014c2", removed: true } }],
      handler: async (a, c) => {
        const removed = await d.payments.removeMethod(c.workspaceId, await writerOf(d.callers), a.paymentMethodId);
        return { paymentMethodId: removed.id, removed: true };
      },
    });
}

/** The names of the kit's `common` tools, in the order every site lists them. */
export const COMMON_KIT_TOOLS = ["get_account", "list_payment_methods", "remove_payment_method"] as const;
