import { esc, registerAuthRoutes, type AuthService, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ToolContext } from "../mcp/tools.js";
import { SESSION_COOKIE, SITE } from "../site.js";
import { html, page, shellCtx, type Ctx } from "./shell.js";

export type UiDeps = { auth: AuthService; tools: ToolRegistry<ToolContext> };

/**
 * The pages there are for now: the kit's sign-up, verify, sign-in and account pages, and a home page that says what
 * the site is. The payment methods page is mounted by the composition root through `pageFor`. The site's own pages
 * are added here, each calling the services the composition root hands in; no rule lives in a page.
 */
export function registerUi(app: FastifyInstance, d: UiDeps): Ctx {
  const ctx = shellCtx(d.auth, d.tools);
  registerAuthRoutes(app, { auth: d.auth, cookie: SESSION_COOKIE, shellCtx: (req, flash) => ctx(req, "account", flash) });
  app.get("/", async (req, reply) =>
    html(reply, page(await ctx(req, "home"), SITE, `<h1>${esc(SITE)}</h1><p>Find a clinician, see what a visit costs, book, move or cancel an appointment, and ask for a refill.</p>`)),
  );
  return ctx;
}

/** A section of the kit's (the saved cards) in the site's page: what `registerPaymentRoutes` asks of a site. */
export const pageFor =
  (ctx: Ctx) =>
  async (req: FastifyRequest, part: { title: string; main: string }): Promise<string> =>
    page(await ctx(req, "account"), part.title, part.main);
