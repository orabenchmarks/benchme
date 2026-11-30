import type { AccountReader, AuthService, PaymentAccount, ToolRegistry } from "@benchme/site-kit";
import { DomainError } from "@benchme/site-kit";
import { assetHref, href, page, pageContext, pathOf, type Html, type PageCtx, type PageOpts } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PageKind, ToolContext } from "../mcp/tools.js";
import type { BoxOffice } from "../services/box-office.js";
import type { Catalog } from "../services/catalog.js";
import { SESSION_COOKIE } from "../site.js";
import { ticketsSkin } from "../skin.js";

export type UiDeps = {
  /** What is on, with the ledger kept: every page that shows the catalogue reads through it. */
  catalog: Catalog;
  /** Holds and orders, with the ledger kept. */
  boxOffice: BoxOffice;
  auth: AuthService;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
  /** The scenario's today ("YYYY-MM-DD") and its clock ("YYYY-MM-DDTHH:MM:SSZ"): what "today", "tonight" and "this weekend" are. */
  today: string;
  clock: string;
};

export type Values = Record<string, string | string[] | undefined>;

/** The display faces the first paint needs, preloaded: the kit preloads only the two of the skin's tokens. */
const PRELOAD = ["fonts/anton.woff2", "fonts/oswald.woff2"];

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

  /** The whole document of a page of `kind`: what its WebMCP bridge registers is that kind's tools and the site-wide ones. */
  render(ctx: PageCtx, opts: Omit<PageOpts, "kind"> & { kind: PageKind | "auth" }): string {
    const head = [...PRELOAD.map((f) => `<link rel="preload" as="font" type="font/woff2" href="${assetHref(ctx, f)}" crossorigin>`), `<script src="${assetHref(ctx, "js/tickets.js")}" defer></script>`, opts.head ?? ""].join("\n");
    return page(ticketsSkin, ctx, { ...opts, head });
  }

  /** Sends a page in the site's skin. */
  async send(req: FastifyRequest, reply: FastifyReply, opts: Omit<PageOpts, "kind"> & { kind: PageKind; status?: number; ctx?: PageCtx }): Promise<FastifyReply> {
    const { status, ctx, ...rest } = opts;
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(this.render(ctx ?? (await this.ctx(req)), rest));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<(PageCtx & { user: { email: string; name: string } }) | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx as PageCtx & { user: { email: string; name: string } };
    reply.redirect(this.signIn(req, pathOf(req)), 302);
    return null;
  }

  /** Where a visitor is sent to sign in, to come back to `next` (a path of this site). */
  signIn(req: FastifyRequest, next: string): string {
    return href(req.prefix, `/login?next=${encodeURIComponent(next)}`);
  }

  at(req: FastifyRequest, path: string): string {
    return href(req.prefix, path);
  }
}

export const queryOf = (req: FastifyRequest): Values => (req.query ?? {}) as Values;
export const formOf = (req: FastifyRequest): Values => (req.body ?? {}) as Values;
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
export const many = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter((x) => x !== "");

/** A rule's words as a sentence: a capital first, a full stop last. */
export const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;

/** Runs a read or a write; a refusal of the site's rules comes back as the error to show, anything else is thrown on. */
export async function attempt<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: DomainError }> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err };
    throw err;
  }
}

export type { Html, PageCtx };
