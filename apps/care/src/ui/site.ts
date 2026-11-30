import { DomainError, type AccountReader, type AuthService, type PaymentAccount, type ToolRegistry } from "@benchme/site-kit";
import { href, page, pageContext, pathOf, type PageCtx, type PageOpts } from "@benchme/site-ui";
import type { FastifyReply, FastifyRequest } from "fastify";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ToolContext } from "../mcp/tools.js";
import type { CareAppointments } from "../services/appointments.js";
import type { CareCatalog } from "../services/catalog.js";
import type { CarePatients, PersonView } from "../services/patients.js";
import type { CarePrescriptions } from "../services/prescriptions.js";
import { SESSION_COOKIE, type PageKind } from "../site.js";
import { careSkin } from "../skin.js";

/** apps/care/public: two levels up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");

export type UiDeps = {
  /** The site's services, each with the ledger kept: what every page reads and writes through. */
  catalog: CareCatalog;
  patients: CarePatients;
  appointments: CareAppointments;
  prescriptions: CarePrescriptions;
  auth: AuthService;
  account: AccountReader;
  payments: PaymentAccount;
  tools: ToolRegistry<ToolContext>;
  today: string;
};

type Values = Record<string, string | string[] | undefined>;
export type CarePage = Omit<PageOpts, "kind"> & { kind: PageKind; status?: number; ctx?: PageCtx };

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
  async send(req: FastifyRequest, reply: FastifyReply, opts: CarePage): Promise<FastifyReply> {
    const { status, ctx, ...rest } = opts;
    return reply.code(status ?? 200).type("text/html; charset=utf-8").send(page(careSkin, ctx ?? (await this.ctx(req)), rest));
  }

  /** The account a page is for, or null after sending the visitor to sign in and come back to this page. */
  async member(req: FastifyRequest, reply: FastifyReply): Promise<(PageCtx & { user: NonNullable<PageCtx["user"]> }) | null> {
    const ctx = await this.ctx(req);
    if (ctx.user) return ctx as PageCtx & { user: NonNullable<PageCtx["user"]> };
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

  /** Everyone the signed-in account can book for; nobody when no one is signed in. */
  async people(req: FastifyRequest, ctx: PageCtx): Promise<PersonView[]> {
    return ctx.user ? this.d.patients.people(req.workspaceId, ctx.user.email) : [];
  }
}

export const queryOf = (req: FastifyRequest): Values => (req.query ?? {}) as Values;
export const formOf = (req: FastifyRequest): Values => (req.body ?? {}) as Values;
export const one = (v: string | string[] | undefined): string | undefined => {
  const first = Array.isArray(v) ? v[0] : v;
  return first === undefined || first.trim() === "" ? undefined : first.trim();
};

/** What a rule refused with, or the error thrown on: a page says the first and never swallows the second. */
export function refusalOf(err: unknown): DomainError {
  if (err instanceof DomainError) return err;
  throw err;
}
