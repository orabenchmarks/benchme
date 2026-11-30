import { esc, sessionUser, shell, webmcpBridge, type AuthService, type ShellCtx, type ToolRegistry } from "@benchme/site-kit";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ToolContext } from "../mcp/tools.js";
import { SESSION_COOKIE, SITE, type PageKind } from "../site.js";

/**
 * The placeholder shell: the plain page every site had before the UI kit, here only so a person can sign in, sign
 * up and see their saved cards while the site's own pages are built. The pages proper (the skin, the search, the
 * booking flow) replace this file and ./routes.ts; nothing under ../services, ../db or ../api knows of either.
 */
export const ACCENT = "#1f6f6b";
const NAV = [{ href: "/account/payment-methods", label: "Payment methods" }];

/** On every page: what the site is for, and that it gives no medical advice. */
const FOOTER = `<footer style="max-width:64rem;margin:2rem auto;padding:0 1rem" class="muted"><p>${esc(SITE)} books appointments, estimates what they cost and takes refill requests. It gives no medical advice. In an emergency, call your local emergency number.</p></footer>`;

export type Ctx = (req: FastifyRequest, kind?: PageKind, flash?: string) => Promise<ShellCtx>;

/** The shell's context for a request. `kind` is the page's kind: the WebMCP bridge registers the tools that fit it. */
export function shellCtx(auth: AuthService, tools: ToolRegistry<ToolContext>): Ctx {
  const user = sessionUser(auth, SESSION_COOKIE);
  return async (req, kind = "account", flash) => ({ site: SITE, accent: ACCENT, prefix: req.prefix, nav: NAV, user: await user(req), flash, scripts: [FOOTER, webmcpBridge(req, tools, kind)] });
}

export const html = (reply: FastifyReply, body: string, code = 200) => reply.code(code).type("text/html; charset=utf-8").send(body);
export const page = (ctx: ShellCtx, title: string, main: string): string => shell(ctx, title, main);
