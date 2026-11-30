import { esc, registerAuthRoutes, sessionUser, shell, webmcpBridge, type AuthService, type ShellCtx, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PageKind, ToolContext } from "../mcp/tools.js";
import { SESSION_COOKIE, SITE_NAME } from "../site.js";

export type UiDeps = { auth: AuthService; tools: ToolRegistry<ToolContext> };

const ACCENT = "#4b1f3a";
const NAV = [{ href: "/", label: "What's on" }];

/**
 * The pages, for now: a plain placeholder shell with what signing up and in needs. The real pages (home, listings,
 * event, seats, checkout, orders, help) are phase B's, on the shared UI kit; they are added here and in files beside
 * this one, and reach the site only through the `Catalog` and `BoxOffice` the composition root hands in. No rule and
 * no query lives in a page.
 *
 * `page(kind)` is what phase B keeps: a page says which kind it is and registers exactly that kind's tools.
 */
export function registerUi(app: FastifyInstance, d: UiDeps): { ctx: (req: FastifyRequest, kind: PageKind, flash?: string) => Promise<ShellCtx> } {
  const user = sessionUser(d.auth, SESSION_COOKIE);
  const ctx = async (req: FastifyRequest, kind: PageKind, flash?: string): Promise<ShellCtx> => ({ site: SITE_NAME, accent: ACCENT, prefix: req.prefix, nav: NAV, user: await user(req), flash, scripts: [webmcpBridge(req, d.tools, kind)] });
  registerAuthRoutes(app, { auth: d.auth, cookie: SESSION_COOKIE, shellCtx: (req, flash) => ctx(req, "account", flash) });

  app.get("/", async (req, reply) => {
    const body = `<h1>${esc(SITE_NAME)}</h1><p>Cinema and live-event tickets in six cities.</p><p class="muted">The site's pages are being built. Its catalogue, seat maps, holds and orders are served at <code>${esc(req.prefix)}/api/v1/</code> and through its tools.</p>`;
    return reply.type("text/html; charset=utf-8").send(shell(await ctx(req, "home"), "What's on", body));
  });
  return { ctx };
}
