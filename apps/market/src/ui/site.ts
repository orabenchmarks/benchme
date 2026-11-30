import { DomainError, type AccountReader, type AuthService, type PaymentAccount, type ToolRegistry } from "@benchme/site-kit";
import { assetHref, esc, href, page, pageContext, pathOf, type PageCtx, type PageOpts, type Skin } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountRepo } from "../db/account-repo.js";
import type { AfterSalesRepo } from "../db/after-sales-repo.js";
import type { BasketRepo } from "../db/basket-repo.js";
import type { CatalogRepo } from "../db/catalog-repo.js";
import type { CheckoutRepo } from "../db/checkout-repo.js";
import type { OrdersRepo } from "../db/orders-repo.js";
import type { ToolContext } from "../mcp/tools.js";
import { haldenHeader, haldenSkin } from "../skin.js";

export const SESSION_COOKIE = "mk_session";

/** The page kinds of the store: what a page says it is, and so which tools its WebMCP bridge registers (mcp/context.ts `PAGES`). */
export const KIND = {
  home: "home",
  collection: "collection",
  search: "search",
  product: "product",
  basket: "basket",
  checkout: "checkout",
  order: "order",
  returns: "returns",
  account: "account",
  /** A help or policy page, the 404: the site-wide tools and nothing else. */
  help: "help",
  /** Sign-in, sign-up, verify: the site-wide tools, the sign-in tools among them. */
  auth: "auth",
} as const;

export type UiDeps = {
  /** The store's rules, each with the ledger kept: what every page reads and writes through, as REST and the tools do. */
  catalog: CatalogRepo;
  basket: BasketRepo;
  checkout: CheckoutRepo;
  orders: OrdersRepo;
  afterSales: AfterSalesRepo;
  storeAccount: AccountRepo;
  auth: AuthService;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
  today: string;
};

type Values = Record<string, string | string[] | undefined>;

/** A rule's refusal as a page says it: a sentence. */
export const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;

/** What every page route of the store needs: who is asking, the page's context, and how a page is sent. */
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

  /** The skin for one request: Halden's, with the header that carries this visitor's basket count. */
  private async skin(req: FastifyRequest, ctx: PageCtx): Promise<Skin> {
    const basketCount = ctx.user ? await this.d.basket.countItems(req.workspaceId, ctx.user.email) : 0;
    return { ...haldenSkin, header: (c, skin) => haldenHeader(c, skin, { basketCount }) };
  }

  /** A page in the store's skin, as a document, with the store's own script beside the kit's (public/js/market.js: it registers its parts before the kit starts them). */
  async render(req: FastifyRequest, opts: PageOpts & { ctx?: PageCtx }): Promise<string> {
    const { ctx: given, ...rest } = opts;
    const ctx = given ?? (await this.ctx(req));
    const script = `<script src="${esc(assetHref(ctx, "js/market.js"))}" defer></script>`;
    return page(await this.skin(req, ctx), ctx, { ...rest, head: `${rest.head ?? ""}${script}` });
  }

  /** Sends a page in the store's skin. */
  async send(req: FastifyRequest, reply: FastifyReply, opts: PageOpts & { status?: number; ctx?: PageCtx }): Promise<FastifyReply> {
    const { status, ...rest } = opts;
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(await this.render(req, rest));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<(PageCtx & { user: { email: string; name: string } }) | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx as PageCtx & { user: { email: string; name: string } };
    reply.redirect(this.signIn(req, pathOf(req)), 302);
    return null;
  }

  /** The sign-in page, coming back to `next` (a path of this site). */
  signIn(req: FastifyRequest, next: string): string {
    return href(req.prefix, `/login?next=${encodeURIComponent(next)}`);
  }

  at(req: FastifyRequest, path: string): string {
    return href(req.prefix, path);
  }

  /** Goes on to another page of the site after a form post: a reload never posts again. */
  go(req: FastifyRequest, reply: FastifyReply, path: string): FastifyReply {
    return reply.redirect(this.at(req, path), 303);
  }
}

/** Runs a rule; a refusal comes back as its sentence and status, anything else is thrown on. */
export async function attempt<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string; code: string; status: number }> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return { ok: false, error: sentence(err.message), code: err.code, status: err.status };
  }
}

export const queryOf = (req: FastifyRequest): Values => (req.query ?? {}) as Values;
export const formOf = (req: FastifyRequest): Values => (req.body ?? {}) as Values;
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
/** A trimmed field of a form, or undefined when it was left empty. */
export const text = (v: string | string[] | undefined): string | undefined => one(v)?.trim() || undefined;
/** A box that was ticked: forms send "1", "on" or "true". */
export const ticked = (v: string | string[] | undefined): boolean => ["1", "on", "true"].includes(one(v) ?? "");
/** A whole number a form or an address carried, or undefined. */
export const whole = (v: string | string[] | undefined): number | undefined => (/^\d{1,6}$/.test(one(v) ?? "") ? Number(one(v)) : undefined);
