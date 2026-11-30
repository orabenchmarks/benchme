import { registerAccountTools, type AccountToolsDeps } from "./accounts/account-tools.js";
import type { PaymentAccount } from "./payments/payments.js";
import { registerPaymentTools } from "./payments/tools.js";
import type { ToolRegistry } from "./tool-registry.js";

/** What the kit's own tools run on: the site's sign-in, its account read and its payments account, each ledgered. */
export type KitToolsDeps = AccountToolsDeps & { payments: PaymentAccount };

/** The tools every cuj-v2 site carries besides its own, in the order every site lists them. */
export const KIT_TOOLS = ["sign_up", "verify_email", "sign_in", "sign_out", "whoami", "get_account", "list_payment_methods", "add_payment_method", "remove_payment_method"] as const;

/**
 * Adds the kit's tools to a site's own: the account tools, then the payment tools. One function for the two places
 * a site builds its registry (its composition root, with the real dependencies, and its catalog, with
 * `listingOnly()`), so what is served and what the catalog lists cannot come apart.
 */
export function registerKitTools<C extends { workspaceId: string }>(tools: ToolRegistry<C>, d: KitToolsDeps): ToolRegistry<C> {
  registerAccountTools(tools, d);
  return registerPaymentTools(tools, { account: d.payments, callers: d.callers, ...(d.pages ? { pages: d.pages } : {}) });
}

const unserved = <T extends object>(what: string): T =>
  new Proxy({} as T, {
    get() {
      throw new Error(`this registry lists its tools and serves none: it has no ${what}`);
    },
  });

/**
 * The dependencies of a registry that is only listed: what a site's `toolCatalog()` hands `registerKitTools`. A
 * tool's handler that reaches for one throws, so a catalog's registry can never be served by mistake.
 */
export function listingOnly(pages?: readonly string[]): KitToolsDeps {
  return { auth: unserved("sign-in"), callers: unserved("callers"), account: unserved("account read"), payments: unserved("payments account"), ...(pages ? { pages } : {}) };
}
