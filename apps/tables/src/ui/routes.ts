import { page, registerAuthPages, registerChromeRoutes, registerSiteAssets, type Html } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PageKind } from "../mcp/tools.js";
import { tablesSkin } from "../skin.js";
import { accountFrame } from "./pages/account.js";
import { HELP_TOPICS, helpIndexPage, helpTopic, helpTopicPage } from "./pages/help.js";
import { authAside, notFoundPage } from "./pages/misc.js";
import { PUBLIC_DIR } from "./photos.js";
import { registerAccountPages } from "./routes-account.js";
import { registerBookingFlow } from "./routes-book.js";
import { registerBrowsePages } from "./routes-browse.js";
import { OTHER_KINDS, SESSION_COOKIE, SITE, Ui, type UiDeps } from "./site.js";

export { SESSION_COOKIE, SITE, type UiDeps };

/** How a page of one kind is put in the site's layout: what the kit's own pages (payment methods) are wrapped with too. */
export type Page = (req: FastifyRequest, kind: PageKind, part: { title: string; main: Html }) => Promise<string>;

/**
 * The pages of Thistlecombe Tables, on the UI kit (packages/site-ui): its assets, the chrome's own forms, sign-in and
 * sign-up in the site's skin, the pages anyone can read, the booking flow, the account and the help centre. Every
 * page calls the same ledgered rules as the REST API and the tools (`TablesRepo`), so a page's reads and writes are
 * recorded with door `page`; and each registers through WebMCP the tools of its kind and the site-wide ones.
 *
 * Returns the wrapper the kit's payment-methods page is mounted with, so that page sits in the account's frame.
 */
export function registerUi(app: FastifyInstance, d: UiDeps): Page {
  const ui = new Ui(d);
  registerSiteAssets(app, { publicDir: PUBLIC_DIR });
  registerChromeRoutes(app);
  registerAuthPages(app, {
    auth: d.auth,
    cookie: SESSION_COOKIE,
    signInLine: "Welcome back. Your reservations and saved cards are waiting.",
    joinLine: "Booking is free. We email you a code to confirm the address.",
    render: async (req, part) => {
      const ctx = await ui.ctx(req);
      const which = part.title.startsWith("Create") ? "signUp" : "signIn";
      // The cards are the kit's; what sits beside them is the site's own.
      const main = part.title.startsWith("Verify") ? part.main : part.main.replace('<div class="container auth">', '<div class="container auth auth--split">').replace(/<\/section><\/div>$/, `</section><aside class="auth__aside">${authAside(ctx, which)}</aside></div>`);
      return page(tablesSkin, ctx, { title: part.title, kind: OTHER_KINDS.auth, main });
    },
  });
  registerBrowsePages(app, ui);
  registerBookingFlow(app, ui);
  registerAccountPages(app, ui);

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Help centre", kind: OTHER_KINDS.help, main: helpIndexPage(ctx) });
  });
  app.get<{ Params: { topic: string } }>("/help/:topic", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const topic = helpTopic(req.params.topic);
    if (!topic) return ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx), status: 404 });
    return ui.send(req, reply, { ctx, title: topic.title, description: topic.intro, kind: OTHER_KINDS.help, main: helpTopicPage(ctx, topic, (await ui.directory(req)).rows) });
  });

  // Anything else that is not the API's: the site's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Not found", kind: OTHER_KINDS.help, main: notFoundPage(ctx), status: 404 });
  });

  return async (req, kind, part) => {
    const ctx = await ui.ctx(req);
    return page(tablesSkin, ctx, { title: part.title, kind, main: accountFrame(ctx, { title: part.title, intro: "Cards kept on your account. The first is offered first when a table takes a payment.", current: "/account/payment-methods", main: part.main }) });
  };
}

export const HELP_SLUGS = HELP_TOPICS.map((t) => t.slug);
