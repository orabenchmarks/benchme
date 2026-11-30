import { DomainError, type AccountReader, type AuthService, type CallerScope, type PaymentAccount, type ToolRegistry } from "@benchme/site-kit";
import { href, page, pageContext, pathOf, type PageCtx, type PageOpts } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AirCatalog, AirTrips } from "../domain/ports.js";
import type { ToolContext } from "../mcp/tools.js";
import { airSkin } from "../skin.js";

export const SESSION_COOKIE = "air_session";

/**
 * The page kinds of the site. The tools name these (mcp/tools.ts, `pages`), and a page's WebMCP bridge registers
 * exactly the tools of its kind. Two steps of the booking flow have no kind of their own and take the one whose
 * tools fit them: the passengers step is still about the itinerary, and the extras step sits with the seats.
 */
export const PAGES = {
  home: "home",
  results: "results",
  itinerary: "itinerary",
  passengers: "itinerary",
  seats: "seats",
  extras: "seats",
  review: "review",
  payment: "payment",
  confirmation: "confirmation",
  trips: "trips",
  trip: "trip",
  change: "change",
  status: "status",
  account: "account",
  help: "help",
  auth: "auth",
} as const;

export type UiDeps = {
  /** The site's rules with the ledger kept: what every page reads and writes through, and nothing else. */
  catalog: AirCatalog;
  trips: AirTrips;
  auth: AuthService;
  callers: CallerScope;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
  today: string;
};

export type Values = Record<string, string | string[] | undefined>;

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
    const c = ctx ?? (await this.ctx(req));
    // The site's own script (the date picker, the seat map) comes before the kit's and registers with it when the page is ready.
    const head = `<script src="${href(c.prefix, `/assets/js/air.js?v=${c.assetVersion}`)}" defer></script>${rest.head ?? ""}`;
    // The footer's fare-alert form comes back to the page it was sent from: that page says it was heard.
    const subscribed = one(queryOf(req).subscribed) === "1" && !rest.flash ? { flash: { tone: "ok" as const, message: "You are on the list: the first fare alert arrives on Monday." } } : {};
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(page(airSkin, c, { ...rest, ...subscribed, head }));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<(PageCtx & { user: { email: string; name: string } }) | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx as PageCtx & { user: { email: string; name: string } };
    reply.redirect(this.signIn(req, pathOf(req)), 303);
    return null;
  }

  /** The sign-in page, coming back to `next` (a path of this site) afterwards. */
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
export const many = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** A rule's refusal as a sentence a page can show: capitalised, with its full stop. */
export const sentence = (message: string): string => `${message[0]?.toUpperCase() ?? ""}${message.slice(1)}${/[.!?]$/.test(message) ? "" : "."}`;

/** Runs a read or a write of the rules; a refusal comes back as a value for the page to show, anything else is thrown on. */
export async function attempt<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: DomainError }> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err };
    throw err;
  }
}
