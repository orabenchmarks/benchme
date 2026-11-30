import "@fastify/cookie";
import { AuthError, CODE_ATTEMPTS, type AuthService } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { button } from "./components/basics.js";
import { field } from "./components/forms.js";
import { authCard } from "./components/layouts.js";
import { esc, href, type Html } from "./html.js";
import { safeNext } from "./site.js";

export type AuthPagesDeps = {
  /** The site's sign-up and sign-in with the ledger kept: `doors.auth`. */
  auth: AuthService;
  /** The site's session cookie: one name per site, so two sites in one browser never share a session. */
  cookie: string;
  /** Wraps a page's main in the site's own document (its skin, its chrome). */
  render: (req: FastifyRequest, part: { title: string; kind: string; main: Html }) => string | Promise<string>;
  /** What the cards say beside the forms, in the site's voice. Markup. */
  aside?: { signIn?: Html; signUp?: Html };
  /** The line under each card's title, in the site's voice: what an account here is for. */
  signInLine?: string;
  joinLine?: string;
};

type Q = Record<string, string | undefined>;
const form = (req: FastifyRequest): Q => (req.body ?? {}) as Q;
const q = (req: FastifyRequest): Q => (req.query ?? {}) as Q;

/**
 * Sign-in, sign-up, verify and sign-out as pages in the site's own skin, the same on every site and through the
 * same AuthService the sign-in tools use: `/login`, `/signup`, `/verify`, `POST /logout`.
 *
 * A sign-in comes back to where it was asked for (`?next=`, a path of this site and nothing else). A sign-up goes
 * on to a verify page of its own that names the email, so a reader who leaves for the inbox comes back to it and a
 * reload does not sign up again; the email there is a field a reader can see and fill. Every form posts with
 * scripts off.
 */
export function registerAuthPages(app: FastifyInstance, d: AuthPagesDeps): void {
  const html = async (req: FastifyRequest, reply: FastifyReply, status: number, title: string, main: Html) => reply.code(status).type("text/html; charset=utf-8").send(await d.render(req, { title, kind: "auth", main }));
  const at = (req: FastifyRequest, path: string) => href(req.prefix, path);
  const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${esc(value)}">`;

  const signIn = (req: FastifyRequest, v: { next: string; email?: string | undefined; error?: string | undefined; notice?: string | undefined }) =>
    authCard({
      title: "Sign in",
      intro: d.signInLine ?? "Welcome back.",
      error: v.error,
      notice: v.notice,
      body: `<form class="form" method="post" action="${esc(at(req, "/login"))}">${hidden("next", v.next)}${field({ label: "Email", name: "email", type: "email", value: v.email, autocomplete: "email", required: true })}${field({ label: "Password", name: "password", type: "password", autocomplete: "current-password", required: true })}${button({ label: "Sign in", block: true, size: "lg" })}</form>`,
      footer: `<p>New here? <a class="link" href="${esc(at(req, `/signup${v.next !== "/" ? `?next=${encodeURIComponent(v.next)}` : ""}`))}">Create an account</a></p>`,
      ...(d.aside?.signIn ? { aside: d.aside.signIn } : {}),
    });
  const signUp = (req: FastifyRequest, v: { next: string; name?: string | undefined; email?: string | undefined; error?: string | undefined }) =>
    authCard({
      title: "Create an account",
      intro: d.joinLine ?? "It takes a minute: we email you a code to confirm the address.",
      error: v.error,
      body: `<form class="form" method="post" action="${esc(at(req, "/signup"))}">${hidden("next", v.next)}${field({ label: "Full name", name: "name", value: v.name, autocomplete: "name", required: true })}${field({ label: "Email", name: "email", type: "email", value: v.email, autocomplete: "email", required: true })}${field({ label: "Password", name: "password", type: "password", autocomplete: "new-password", hint: "8 characters or more.", required: true })}${button({ label: "Create account", block: true, size: "lg" })}</form>`,
      footer: `<p>Already have an account? <a class="link" href="${esc(at(req, "/login"))}">Sign in</a></p>`,
      ...(d.aside?.signUp ? { aside: d.aside.signUp } : {}),
    });
  const verify = (req: FastifyRequest, v: { email: string; error?: string | undefined }) =>
    authCard({
      title: "Check your email",
      intro: v.email ? `We sent a 6-digit code to ${v.email}. Enter it below to finish.` : "Enter the email you signed up with and the 6-digit code we sent to it.",
      error: v.error,
      body: `<form class="form" method="post" action="${esc(at(req, "/verify"))}">${field({ label: "Email", name: "email", type: "email", value: v.email, autocomplete: "email", required: true })}${field({ label: "Verification code", name: "code", inputmode: "numeric", pattern: "[0-9]{6}", autocomplete: "one-time-code", placeholder: "6 digits", required: true })}${button({ label: "Verify email", block: true, size: "lg" })}</form>`,
      footer: `<p>A code can be tried ${CODE_ATTEMPTS} times. Signing up again sends a new code, and the earlier one stops working. <a class="link" href="${esc(at(req, "/signup"))}">Send a new code</a></p>`,
    });
  /** A refusal re-renders the form it came from, with the reason; anything else is not the site saying no. */
  const refused = (err: unknown): AuthError => {
    if (err instanceof AuthError) return err;
    throw err;
  };

  app.get("/login", (req, reply) => html(req, reply, 200, "Sign in", signIn(req, { next: safeNext(q(req).next), email: q(req).email, notice: q(req).verified ? "Email verified. You can sign in now." : undefined })));
  app.post("/login", async (req, reply) => {
    const f = form(req);
    const next = safeNext(f.next);
    try {
      const s = await d.auth.login(req.workspaceId, f.email ?? "", f.password ?? "");
      reply.setCookie(d.cookie, s.token, { path: `${req.prefix || ""}/`, httpOnly: true, sameSite: "lax", expires: s.expiresAt });
      return reply.redirect(at(req, next), 303);
    } catch (err) {
      const no = refused(err);
      return html(req, reply, no.status, "Sign in", signIn(req, { next, email: f.email, error: no.code === "BAD_CREDENTIALS" ? "That email and password do not match an account." : no.message }));
    }
  });
  app.get("/signup", (req, reply) => html(req, reply, 200, "Create an account", signUp(req, { next: safeNext(q(req).next) })));
  app.post("/signup", async (req, reply) => {
    const f = form(req);
    try {
      await d.auth.signup(req.workspaceId, f.email ?? "", f.password ?? "", f.name ?? "");
      return reply.redirect(at(req, `/verify?email=${encodeURIComponent((f.email ?? "").trim().toLowerCase())}`), 303);
    } catch (err) {
      const no = refused(err);
      return html(req, reply, no.status, "Create an account", signUp(req, { next: safeNext(f.next), name: f.name, email: f.email, error: no.message }));
    }
  });
  app.get("/verify", (req, reply) => html(req, reply, 200, "Verify your email", verify(req, { email: q(req).email ?? "" })));
  app.post("/verify", async (req, reply) => {
    const f = form(req);
    try {
      await d.auth.verify(req.workspaceId, f.email ?? "", f.code ?? "");
      return reply.redirect(at(req, `/login?verified=1&email=${encodeURIComponent((f.email ?? "").trim().toLowerCase())}`), 303);
    } catch (err) {
      const no = refused(err);
      return html(req, reply, no.status, "Verify your email", verify(req, { email: f.email ?? "", error: no.message }));
    }
  });
  app.post("/logout", async (req, reply) => {
    const token = req.cookies[d.cookie];
    if (token) await d.auth.logout(req.workspaceId, token);
    reply.clearCookie(d.cookie, { path: `${req.prefix || ""}/` });
    return reply.redirect(at(req, "/"), 303);
  });
}
