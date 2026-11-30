import { page, registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { SESSION_COOKIE } from "../site.js";
import { careSkin } from "../skin.js";
import { accountFrame } from "./pages/appointments.js";
import { authAside } from "./pages/help.js";
import { registerAccountPages } from "./routes-account.js";
import { registerBookingFlow } from "./routes-book.js";
import { registerBrowsePages } from "./routes-browse.js";
import { PUBLIC_DIR, Ui, type UiDeps } from "./site.js";

export type { UiDeps };

/**
 * The pages of Calvenor Health, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and
 * sign-up in the site's skin, the pages anyone can read, the booking flow and the account. Every page goes through
 * the same ledgered services as the REST API and the tools, and registers through WebMCP the tools of its kind.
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
    signInLine: "Your appointments, prescriptions and family, in one place.",
    joinLine: "It takes a minute. We email you a code to confirm the address.",
    aside: { signIn: authAside("signIn"), signUp: authAside("signUp") },
    // Sign-in and sign-up are account pages: they register the account's tools.
    render: async (req, part) => page(careSkin, await ui.ctx(req), { title: part.title, kind: "account", main: part.main }),
  });
  registerBrowsePages(app, ui);
  registerBookingFlow(app, ui);
  registerAccountPages(app, ui);
  return {
    paymentMethodsPage: async (req, part) => {
      const ctx = await ui.ctx(req);
      return page(careSkin, ctx, { title: part.title, kind: "account", main: accountFrame(ctx, { title: "Payment methods", intro: "Cards kept on your account. The first is your card on file: offered first when you pay, and charged a late cancellation fee unless you choose another.", current: "/account/payment-methods", main: part.main }) });
    },
  };
}
