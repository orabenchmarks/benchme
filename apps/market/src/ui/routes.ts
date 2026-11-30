import { CUJ2_TODAY } from "@benchme/scenarios";
import { esc, registerAuthRoutes, registerPaymentRoutes, sessionUser, shell, webmcpBridge, type AuthService, type PaymentRoutesDeps, type ShellCtx, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { CatalogRepo } from "../db/catalog-repo.js";
import type { ToolContext } from "../mcp/tools.js";

export const SESSION_COOKIE = "mk_session";
export const SITE_NAME = "Halden Audio";
export type UiDeps = { auth: AuthService; tools: ToolRegistry<ToolContext>; catalog: CatalogRepo; payments: Pick<PaymentRoutesDeps, "account" | "callers"> };

/**
 * The store's pages, for now: what signing in needs, in the kit's plain shell, and a home page that says where the
 * rest is. Phase B replaces this file with the store's own pages on the UI kit; nothing in the rules, the
 * repositories, the REST routes or the tools knows these pages, so that is all it replaces.
 *
 * Each page registers, through WebMCP, the tools of its kind: `home` here, `account` on the account's pages.
 */
export function registerUi(app: FastifyInstance, d: UiDeps): void {
  const user = sessionUser(d.auth, SESSION_COOKIE);
  const ctx = (kind: string) => async (req: FastifyRequest, flash?: string): Promise<ShellCtx> => ({
    site: SITE_NAME,
    accent: "#3B5BFD",
    prefix: req.prefix,
    nav: [{ href: "/", label: "Shop" }, { href: "/account/payment-methods", label: "Cards" }],
    user: await user(req),
    flash,
    scripts: [webmcpBridge(req, d.tools, kind)],
  });

  registerAuthRoutes(app, { auth: d.auth, cookie: SESSION_COOKIE, shellCtx: ctx("account") });
  registerPaymentRoutes(app, { ...d.payments, today: CUJ2_TODAY, page: async (req, part) => shell(await ctx("account")(req), part.title, part.main) });

  app.get("/", async (req, reply) => {
    const store = await d.catalog.store(req.workspaceId);
    const collections = (store?.collections ?? []).map((c) => `<li><strong>${esc(c.name)}</strong>: ${esc(c.blurb)}</li>`).join("");
    const main = `<h1>${esc(SITE_NAME)}</h1><p>${esc(store?.tagline ?? "")}</p><p>${esc(store?.announcement ?? "")}</p><ul>${collections}</ul>`;
    return reply.type("text/html; charset=utf-8").send(shell(await ctx("home")(req), SITE_NAME, main));
  });
}
