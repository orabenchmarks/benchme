import { registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SESSION_COOKIE } from "../site.js";
import { accountFrame } from "./pages/orders.js";
import { authAside } from "./pages/misc.js";
import { registerAccountPages } from "./routes-account.js";
import { registerBrowsePages } from "./routes-browse.js";
import { registerFlow } from "./routes-flow.js";
import { Ui, type UiDeps } from "./site.js";

/** apps/tickets/public: two levels up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");

export type { UiDeps };

/**
 * Orrowen's pages, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and sign-up in the
 * site's skin, the pages anyone can read, the flow from the seats to the e-tickets, and the account. Every page reads
 * and writes through the same ledgered Catalog and BoxOffice as REST and the tools, and registers through WebMCP the
 * tools of its kind (src/mcp/tools.ts, PAGE_KINDS).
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
    signInLine: "Your tickets, your saved cards and your Reel Club membership.",
    joinLine: "Buy and keep your tickets in one place. We email you a code to confirm the address.",
    render: async (req, part) => {
      const ctx = await ui.ctx(req);
      const which = part.title.startsWith("Create") ? "signUp" : "signIn";
      // The cards come from the kit; what sits beside them is the site's own.
      const main = part.title.startsWith("Verify") || part.title.startsWith("Check") ? part.main : part.main.replace('<div class="container auth">', '<div class="container auth auth--split">').replace(/<\/section><\/div>$/, `</section><aside class="auth__aside">${authAside(ctx, which)}</aside></div>`);
      return ui.render(ctx, { title: part.title, kind: "auth", main: `<div class="tk-authwrap">${main}</div>` });
    },
  });
  registerBrowsePages(app, ui);
  registerFlow(app, ui);
  registerAccountPages(app, ui);
  return {
    paymentMethodsPage: async (req, part) => {
      const ctx = await ui.ctx(req);
      return ui.render(ctx, { title: part.title, kind: "account", main: accountFrame(ctx, { title: "Payment methods", intro: "Cards kept on your account. The first is offered first when you pay.", current: "/account/payment-methods", main: part.main }) });
    },
  };
}
