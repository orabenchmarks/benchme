import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import type { AccountReader, AuthService, PaymentAccount, ToolRegistry } from "@benchme/site-kit";
import { assetHref, esc, href, page, pageContext, pathOf, type PageCtx, type PageOpts } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { TablesRepo } from "../db/tables-repo.js";
import type { PageKind, ToolContext } from "../mcp/tools.js";
import { tablesSkin } from "../skin.js";
import { PhotoBook } from "./photos.js";

/** The site's name, as the app catalog has it (packages/scenarios/src/apps.ts): its pages carry it. */
export const SITE = "Thistlecombe Tables";
export const SESSION_COOKIE = "tb_session";

/**
 * The kinds of the pages that are none of the seven the tools name (`PAGE_KINDS`): help and policy pages, the 404,
 * sign-in and sign-up. Such a page registers the site-wide tools and no others.
 */
export const OTHER_KINDS = { help: "help", auth: "auth" } as const;
export type AnyKind = PageKind | (typeof OTHER_KINDS)[keyof typeof OTHER_KINDS];

export type UiDeps = {
  /** The site's rules with the ledger kept: what every page reads and writes through, as REST and the tools do. */
  tables: TablesRepo;
  auth: AuthService;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
};

type Values = Record<string, string | string[] | undefined>;

/** What every page route of the site needs: who is asking, the page's context, and how a page is sent. */
export class Ui {
  readonly today = rules.TABLES_CLOCK.today;

  constructor(readonly d: UiDeps) {}

  /** Who is signed in on this request, by the session cookie; null for a visitor. */
  async user(req: FastifyRequest): Promise<{ email: string; name: string } | null> {
    const u = await this.d.auth.userForSession(req.workspaceId, req.cookies[SESSION_COOKIE]);
    return u ? { email: u.email, name: u.displayName } : null;
  }

  async ctx(req: FastifyRequest): Promise<PageCtx> {
    return pageContext(req, { user: await this.user(req), tools: this.d.tools, today: this.today });
  }

  /** Sends a page in the site's skin. */
  async send(req: FastifyRequest, reply: FastifyReply, opts: Omit<PageOpts, "kind"> & { kind: AnyKind; status?: number; ctx?: PageCtx }): Promise<FastifyReply> {
    const { status, ctx, ...rest } = opts;
    const c = ctx ?? (await this.ctx(req));
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(page(tablesSkin, c, { ...rest, head: siteScript(c) }));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<(PageCtx & { user: { email: string; name: string } }) | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx as PageCtx & { user: { email: string; name: string } };
    reply.redirect(href(req.prefix, `/login?next=${encodeURIComponent(pathOf(req))}`), 302);
    return null;
  }

  /** Sends the visitor to sign in, to come back to `path` (a path of this site). */
  signIn(req: FastifyRequest, reply: FastifyReply, path: string): FastifyReply {
    return reply.redirect(href(req.prefix, `/login?next=${encodeURIComponent(path)}`), 303);
  }

  at(req: FastifyRequest, path: string): string {
    return href(req.prefix, path);
  }

  /** Every restaurant as kept, and the pictures each is shown with: unrecorded, for the pages' own views. */
  async directory(req: FastifyRequest): Promise<{ rows: T.Restaurant[]; byId: Map<string, T.Restaurant>; photos: PhotoBook }> {
    const rows = await this.d.tables.restaurantRows(req.workspaceId);
    return { rows, byId: new Map(rows.map((r) => [r.id, r])), photos: new PhotoBook(rows) };
  }
}

/** The site's own script (public/js/tables.js), after the kit's: a held table's countdown. */
export const siteScript = (ctx: PageCtx): string => `<script src="${esc(assetHref(ctx, "js/tables.js"))}" defer></script>`;

export const queryOf = (req: FastifyRequest): Values => (req.query ?? {}) as Values;
export const formOf = (req: FastifyRequest): Values => (req.body ?? {}) as Values;
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
export const many = (v: string | string[] | undefined): string[] => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean));
