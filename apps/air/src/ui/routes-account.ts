import { accountLayout, href, type Html, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { accountPage } from "./pages/account.js";
import { notFoundPage } from "./pages/misc.js";
import { PAGES, SESSION_COOKIE, type Ui } from "./site.js";

const NAV = [
  { label: "My trips", href: "/trips", icon: "ticket" },
  { label: "Tailwind and credit", href: "/account", icon: "star" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html; aside?: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), ...(o.aside ? { aside: o.aside } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

/** The account page: Tailwind, travel credit, the profile, and an API token where the workspace has a door one opens. */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { account, trips, auth } = ui.d;
  /** What an api token opens here, door by door: none is offered where the workspace has neither door. */
  const tokenUses = (req: FastifyRequest): string[] => [...(req.doors.has("rest") ? [`against ${req.prefix}/api/v1/…`] : []), ...(req.doors.has("mcp") ? [`to connect an MCP client to ${req.prefix}/mcp`] : [])];

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const ws = req.workspaceId;
    const [profile, membership, credits, full] = await Promise.all([account.getAccount(ws, ctx.user.email), trips.getMembership(ws, ctx.user.email), trips.listCredits(ws, ctx.user.email), auth.userForSession(ws, req.cookies[SESSION_COOKIE])]);
    if (!profile) return ui.send(req, reply, { ctx, title: "Not found", kind: PAGES.help, status: 404, main: notFoundPage(ctx) });
    const uses = tokenUses(req);
    const main = accountPage(ctx, { account: profile, membership, credits, token: uses.length ? { value: full?.apiToken ?? null, uses } : null });
    return ui.send(req, reply, { ctx, title: "Tailwind and credit", kind: PAGES.account, main: accountFrame(ctx, { title: "Your account", intro: `Signed in as ${ctx.user.email}.`, current: "/account", main }) });
  });

  app.post("/account/token", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, "/account"), 303);
    if (tokenUses(req).length === 0) return reply.code(404).send({ error: "NOT_FOUND" });
    await auth.issueApiToken(req.workspaceId, user.email);
    return reply.redirect(ui.at(req, "/account"), 303);
  });
}
