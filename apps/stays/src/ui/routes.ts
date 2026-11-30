import { page, registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { PAGES } from "../mcp/tools.js";
import { PUBLIC_DIR } from "../photos.js";
import { staysSkin } from "../skin.js";
import { authAside } from "./pages/misc.js";
import { accountFrame, registerAccountPages } from "./routes-account.js";
import { registerBookingFlow } from "./routes-book.js";
import { registerBrowsePages } from "./routes-browse.js";
import { SESSION_COOKIE, Ui, type UiDeps } from "./site.js";

export { SESSION_COOKIE };

/**
 * The pages of Larchmere Stays, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and
 * sign-up in the site's skin, the pages anyone can read, the booking flow and the account. Every page goes through
 * the same ledgered rules as the REST API and the tools, and registers through WebMCP the tools that fit its kind.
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
    signInLine: "Welcome back. Your trips and saved cards are waiting.",
    joinLine: "Members pay less at participating stays. We email you a code to confirm the address.",
    render: async (req, part) => {
      const ctx = await ui.ctx(req);
      const which = part.title.startsWith("Create") ? "signUp" : "signIn";
      // The cards come from the kit; what sits beside them is the site's own.
      const main = part.title.startsWith("Verify") ? part.main : part.main.replace('<div class="container auth">', '<div class="container auth auth--split">').replace(/<\/section><\/div>$/, `</section><aside class="auth__aside">${authAside(ctx, which)}</aside></div>`);
      return page(staysSkin, ctx, { title: part.title, kind: PAGES.auth, main });
    },
  });
  registerBrowsePages(app, ui);
  registerBookingFlow(app, ui);
  registerAccountPages(app, ui);
  return {
    paymentMethodsPage: async (req, part) => {
      const ctx = await ui.ctx(req);
      return page(staysSkin, ctx, { title: part.title, kind: PAGES.account, main: accountFrame(ctx, { title: "Payment methods", intro: "Cards kept on your account. The first is offered first at checkout.", current: "/account/payment-methods", main: part.main }) });
    },
  };
}
