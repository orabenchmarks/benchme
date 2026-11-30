import { page, registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { PUBLIC_DIR } from "../photos.js";
import { airSkin } from "../skin.js";
import { authAside } from "./pages/misc.js";
import { accountFrame, registerAccountPages } from "./routes-account.js";
import { registerBookingFlow } from "./routes-book.js";
import { registerBrowsePages } from "./routes-browse.js";
import { registerInfoPages } from "./routes-info.js";
import { registerSearchPages } from "./routes-search.js";
import { registerTripPages } from "./routes-trips.js";
import { PAGES, SESSION_COOKIE, Ui, type UiDeps } from "./site.js";

/**
 * The pages of Tallowmere Air, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and
 * sign-up in the airline's skin, the pages anyone can read, the booking flow, the trips and the account. Every page
 * goes through the same two ledgered objects as the REST API and the tools (`catalog`, `trips`), and registers
 * through WebMCP the tools that fit its kind.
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
    signInLine: "Welcome back. Your trips, your Tailwind number and your saved cards are here.",
    joinLine: "An account keeps your trips in one place and makes you a Tailwind member. We email a code to confirm the address.",
    render: async (req, part) => {
      const ctx = await ui.ctx(req);
      const which = part.title.startsWith("Create") ? "signUp" : "signIn";
      // The cards come from the kit; what sits beside them is the airline's own.
      const main = part.title.startsWith("Verify") ? part.main : part.main.replace('<div class="container auth">', '<div class="container auth auth--split">').replace(/<\/section><\/div>$/, `</section><aside class="auth__aside">${authAside(ctx, which)}</aside></div>`);
      return page(airSkin, ctx, { title: part.title, kind: PAGES.auth, main });
    },
  });
  registerBrowsePages(app, ui);
  registerSearchPages(app, ui);
  registerInfoPages(app, ui);
  registerBookingFlow(app, ui);
  registerTripPages(app, ui);
  registerAccountPages(app, ui);
  return {
    paymentMethodsPage: async (req, part) => {
      const ctx = await ui.ctx(req);
      return page(airSkin, ctx, { title: part.title, kind: PAGES.account, main: accountFrame(ctx, { title: "Payment methods", intro: "Cards kept on your account. The first is offered first when you pay.", current: "/account/payment-methods", main: part.main }) });
    },
  };
}
