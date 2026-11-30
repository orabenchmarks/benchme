import { registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { accountFrame } from "./pages/account.js";
import { authAside } from "./pages/help.js";
import { registerAccountPages } from "./routes-account.js";
import { registerBrowsePages } from "./routes-browse.js";
import { registerOrderPages } from "./routes-orders.js";
import { registerShopPages } from "./routes-shop.js";
import { KIND, SESSION_COOKIE, Ui, type UiDeps } from "./site.js";

export { KIND, SESSION_COOKIE, type UiDeps };

/** apps/market/public: two levels up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");

/**
 * The pages of Halden Audio, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and
 * sign-up in the store's skin, the pages anyone can read, the basket and the checkout, the orders and what comes
 * after them, and the account. Every page goes through the same ledgered rules as the REST API and the tools (so a
 * page's read or write is in the ledger with door `page`), and registers through WebMCP the tools that fit its kind.
 *
 * Returns the wrapper the kit's payment-methods page is mounted with, so that page sits in the account's frame.
 */
export function registerUi(app: FastifyInstance, d: UiDeps): { paymentMethodsPage: (req: FastifyRequest, part: { title: string; main: Html }) => Promise<string> } {
  const ui = new Ui(d);
  registerSiteAssets(app, { publicDir: PUBLIC_DIR });
  registerChromeRoutes(app);
  registerAuthPages(app, {
    auth: d.auth,
    cookie: SESSION_COOKIE,
    signInLine: "Welcome back. Your basket and your orders are waiting.",
    joinLine: "An account keeps your basket, your orders and your returns in one place. We email you a code to confirm the address.",
    render: async (req, part) => {
      // The cards come from the kit; what sits beside the sign-in and sign-up cards is the store's own.
      const which = part.title.startsWith("Create") ? "signUp" : "signIn";
      const main = part.title.startsWith("Verify") ? part.main : part.main.replace('<div class="container auth">', '<div class="container auth auth--split">').replace(/<\/section><\/div>$/, `</section><aside class="auth__aside">${authAside(which)}</aside></div>`);
      return ui.render(req, { title: part.title, kind: KIND.auth, main });
    },
  });
  registerBrowsePages(app, ui);
  registerShopPages(app, ui);
  registerOrderPages(app, ui);
  registerAccountPages(app, ui);
  return {
    paymentMethodsPage: async (req, part) => {
      const ctx = await ui.ctx(req);
      return ui.render(req, { ctx, title: part.title, kind: KIND.account, main: accountFrame(ctx, { title: "Payment methods", intro: "Cards kept on your account. The first is offered first at checkout.", current: "/account/payment-methods", main: part.main }) });
    },
  };
}
