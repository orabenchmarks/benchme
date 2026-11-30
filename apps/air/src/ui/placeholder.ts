import { esc, registerAuthRoutes, sessionUser, shell, webmcpBridge, type AuthService, type ShellCtx, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ToolContext } from "../mcp/tools.js";

export const SESSION_COOKIE = "air_session";
export const SITE_NAME = "Tallowmere Air";

export type UiDeps = { auth: AuthService; tools: ToolRegistry<ToolContext> };

/** A page of the placeholder shell, of a page kind: the kind decides which tools the page registers through WebMCP. */
export type PageOf = (req: FastifyRequest, kind: string, part: { title: string; main: string }) => Promise<string>;

/**
 * The pages the site has before phase B: the plain shell, with only what signing in needs (sign-up, verify, sign-in,
 * the account) and a home page that says whose site this is. Every page kind the tools name is registered through
 * WebMCP as it will be, so the tools a page offers are already the ones the catalog says.
 *
 * Phase B replaces this file with the site's own pages on the UI kit. Nothing here knows a rule or a repository:
 * the routes it will add call the same `AirCatalog` and `AirTrips` the REST API and the tools call.
 */
export function registerPlaceholderUi(app: FastifyInstance, d: UiDeps): PageOf {
  const user = sessionUser(d.auth, SESSION_COOKIE);
  const ctx = async (req: FastifyRequest, kind: string, flash?: string): Promise<ShellCtx> => ({
    site: SITE_NAME,
    accent: "#0f4c5c",
    prefix: req.prefix,
    nav: [{ href: "/", label: "Flights" }],
    user: await user(req),
    flash,
    scripts: [webmcpBridge(req, d.tools, kind)],
  });
  registerAuthRoutes(app, { auth: d.auth, cookie: SESSION_COOKIE, shellCtx: (req, flash) => ctx(req, "account", flash) });
  const page: PageOf = async (req, kind, part) => shell(await ctx(req, kind), part.title, part.main);
  app.get("/", async (req, reply) =>
    reply.type("text/html; charset=utf-8").send(await page(req, "home", { title: "Flights", main: `<h1>${esc(SITE_NAME)}</h1><p>Flights between Velmora, Ostrand, Quillhaven, Brenmoor, Tessalind and Karrow.</p>` })),
  );
  return page;
}
