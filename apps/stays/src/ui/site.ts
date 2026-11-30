import type { AccountReader, AuthService, CallerScope, PaymentAccount, ToolRegistry } from "@benchme/site-kit";
import { href, page, pageContext, pathOf, type PageCtx, type PageOpts } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ToolContext } from "../mcp/tools.js";
import type { StaysService } from "../service/stays.js";
import { staysSkin } from "../skin.js";

export const SESSION_COOKIE = "stays_session";

export type UiDeps = {
  /** The site's rules with the ledger kept: what every page reads and writes through. */
  stays: StaysService;
  auth: AuthService;
  callers: CallerScope;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
  today: string;
};

type Values = Record<string, string | string[] | undefined>;

/** What every page route of the site needs: who is asking, the page's context, and how a page is sent. */
export class Ui {
  constructor(readonly d: UiDeps) {}

  /** Who is signed in on this request, by the session cookie; null for a visitor. */
  async user(req: FastifyRequest): Promise<{ email: string; name: string } | null> {
    const u = await this.d.auth.userForSession(req.workspaceId, req.cookies[SESSION_COOKIE]);
    return u ? { email: u.email, name: u.displayName } : null;
  }

  async ctx(req: FastifyRequest): Promise<PageCtx> {
    return pageContext(req, { user: await this.user(req), tools: this.d.tools, today: this.d.today });
  }

  /** Sends a page in the site's skin. */
  async send(req: FastifyRequest, reply: FastifyReply, opts: PageOpts & { status?: number; ctx?: PageCtx }): Promise<FastifyReply> {
    const { status, ctx, ...rest } = opts;
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(page(staysSkin, ctx ?? (await this.ctx(req)), rest));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<PageCtx | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx;
    reply.redirect(href(req.prefix, `/login?next=${encodeURIComponent(pathOf(req))}`), 302);
    return null;
  }

  at(req: FastifyRequest, path: string): string {
    return href(req.prefix, path);
  }
}

export const queryOf = (req: FastifyRequest): Values => (req.query ?? {}) as Values;
export const formOf = (req: FastifyRequest): Values => (req.body ?? {}) as Values;
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
