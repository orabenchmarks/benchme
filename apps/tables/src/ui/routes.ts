import { esc, registerAuthRoutes, sessionUser, shell, webmcpBridge, type AuthService, type ShellCtx, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { TablesRepo } from "../db/tables-repo.js";
import type { PageKind, ToolContext } from "../mcp/tools.js";

/** The site's name, as the app catalog has it (packages/scenarios/src/apps.ts): its pages carry it. */
export const SITE = "Thistlecombe Tables";
export const SESSION_COOKIE = "tb_session";
const ACCENT = "#7a2e3a";
const NAV = [{ href: "/", label: "Find a table" }];

export type UiDeps = { tables: TablesRepo; auth: AuthService; tools: ToolRegistry<ToolContext> };
/** How a page of one kind is put in the site's layout: what the kit's own pages (payment methods) are wrapped with too. */
export type Page = (req: FastifyRequest, kind: PageKind, part: { title: string; main: string }) => Promise<string>;

/**
 * The pages, for now: what signing up and in needs, and a home page that lists the cities. A placeholder in the
 * kit's plain shell until the site's own pages are built on the UI kit (phase B), which replace this file and touch
 * neither the rules nor the repositories: a page is a route that calls the same `TablesRepo` the other doors call.
 *
 * Each page registers, through WebMCP, the tools of its kind and no others (`webmcpBridge(req, tools, kind)`).
 */
export function registerUi(app: FastifyInstance, d: UiDeps): Page {
  const user = sessionUser(d.auth, SESSION_COOKIE);
  const ctx = async (req: FastifyRequest, kind: PageKind, flash?: string): Promise<ShellCtx> => ({ site: SITE, accent: ACCENT, prefix: req.prefix, nav: NAV, user: await user(req), flash, scripts: [webmcpBridge(req, d.tools, kind)] });
  const page: Page = async (req, kind, part) => shell(await ctx(req, kind), part.title, part.main);
  const html = (reply: FastifyReply, body: string, status = 200) => reply.code(status).type("text/html; charset=utf-8").send(body);

  registerAuthRoutes(app, { auth: d.auth, cookie: SESSION_COOKIE, shellCtx: (req, flash) => ctx(req, "account", flash) });

  app.get("/", async (req, reply) => {
    const cards = await d.tables.searchRestaurants(req.workspaceId, {});
    const cities = [...new Set(cards.map((c) => c.city))];
    const main = `<h1>${esc(SITE)}</h1><p>Tables at ${cards.length} restaurants in ${cities.length} cities.</p><ul>${cities.map((city) => `<li>${esc(city)}: ${cards.filter((c) => c.city === city).length} restaurants</li>`).join("")}</ul>`;
    return html(reply, await page(req, "home", { title: "Find a table", main }));
  });
  return page;
}
