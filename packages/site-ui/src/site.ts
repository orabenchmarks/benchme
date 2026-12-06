import "@fastify/cookie";
import { webmcpBridge, type ToolSource } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { href } from "./html.js";
import type { PageCtx, PageUser } from "./skin.js";

/** Changes on every boot, so a browser never keeps last deploy's CSS or JS past a restart. */
export const ASSET_VERSION = Date.now().toString(36);

/** The cookie a site keeps the visitor's answer to its cookie notice in: one name, each site on its own path. */
export const CONSENT_COOKIE = "site_consent";

/** The page's path and query below the workspace prefix, as the app routed it: where a sign-in comes back to. */
export const pathOf = (req: FastifyRequest): string => req.url || "/";

export type PageContextInput<C> = {
  user: PageUser | null;
  /** The site's tools, or the toolsets it publishes: each page registers, through WebMCP, the ones of its workspace's toolset that fit its kind. */
  tools: ToolSource<C>;
  /** The world's today ("YYYY-MM-DD"). */
  today: string;
};

/**
 * What a page is rendered from, for one request: the prefix the gateway forwarded, who is signed in, whether the
 * cookie notice was answered, and the page's WebMCP helper. A page says what kind it is (`page(…, { kind })`) and
 * gets the bridge for `tools.forPage(kind)`: the tools that fit it and the site-wide ones, nothing else. Where the
 * workspace is not served through the WebMCP door the bridge is nothing at all.
 */
export function pageContext<C>(req: FastifyRequest, d: PageContextInput<C>): PageCtx {
  return {
    prefix: req.prefix,
    path: pathOf(req),
    user: d.user,
    consent: Boolean(req.cookies[CONSENT_COOKIE]),
    bridge: (kind) => webmcpBridge(req, d.tools, kind),
    assetVersion: ASSET_VERSION,
    today: d.today,
  };
}

/** A path inside this site that a form asked to go back to: anything else (another origin, a scheme) is the home page. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?!\/)[^\\\s]*$/.test(next) ? next : "/";
}

/**
 * The routes the chrome's own forms post to, the same on every site:
 *
 * - `POST /preferences/cookies`: keeps the visitor's answer to the cookie notice (a year, on this site's path) and
 *   goes back to the page they were on;
 * - `POST /newsletter`: thanks them on the page they were on. The address is not kept: no row is written and no
 *   mail is sent, so signing up changes nothing a task is checked against.
 */
export function registerChromeRoutes(app: FastifyInstance): void {
  const form = (req: FastifyRequest) => (req.body ?? {}) as Record<string, string | undefined>;
  const back = (req: FastifyRequest, reply: FastifyReply, extra = "") => {
    const next = safeNext(form(req).next);
    return reply.redirect(href(req.prefix, `${next}${extra ? `${next.includes("?") ? "&" : "?"}${extra}` : ""}`), 303);
  };
  app.post("/preferences/cookies", async (req, reply) => {
    reply.setCookie(CONSENT_COOKIE, form(req).choice === "all" ? "all" : "necessary", { path: `${req.prefix || ""}/`, sameSite: "lax", maxAge: 365 * 86_400 });
    return back(req, reply);
  });
  app.post("/newsletter", async (req, reply) => back(req, reply, "subscribed=1"));
}
