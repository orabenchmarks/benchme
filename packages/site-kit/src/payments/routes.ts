import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { CallerScope } from "../doors/caller.js";
import { ownerOf, signedIn, writerOf } from "../doors/signed-in.js";
import { DomainError } from "../domain-error.js";
import { listShape, paginate } from "../paging.js";
import { refusalBody } from "../refusal.js";
import { cardShape } from "./card.js";
import { PAYMENT_METHODS_PATH, paymentMethodsSection, type PaymentMethodsView } from "./pages.js";
import type { PaymentAccount } from "./payments.js";

export type PaymentRoutesDeps = {
  /** The site's payments account, ledgered: `doors.ledgered(new PaymentAccounts(…), PAYMENTS_LEDGER)`. */
  account: PaymentAccount;
  callers: CallerScope;
  /** The scenario's today ("YYYY-MM-DD"), for marking a saved card that is past its expiry on the page. */
  today: string;
  /**
   * Wraps the saved-cards section in the site's own page (its layout, its skin). Left out, the site has no payment
   * methods page of the kit's, and mounts `paymentMethodsSection` itself.
   */
  page?: (req: FastifyRequest, part: { title: string; main: string }) => string | Promise<string>;
};

const owned = z.object({ email: z.string().optional(), ...listShape() });
const card = z.object(cardShape());

/** A refusal as the REST door answers it: the rule's status, and `{ error, message, retryable }`. Anything else is not a refusal, and is thrown on. */
async function answered(reply: FastifyReply, run: () => Promise<unknown>, status = 200): Promise<unknown> {
  try {
    return reply.code(status).send(await run());
  } catch (err) {
    // A write by nobody (SignInRequired) is not caught here: the door it came through answers it.
    if (!(err instanceof DomainError)) throw err;
    return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
  }
}

/** A bad query or body is the caller's to fix: BAD_REQUEST in zod's own words, never a 500. */
function parsed<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  throw new DomainError("BAD_REQUEST", r.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "), 400);
}

/**
 * A person's payments through the REST door and the pages. REST, under /api/v1:
 *
 * - `GET /payment-methods`, `GET /payment-methods/:id`, `POST /payment-methods`, `DELETE /payment-methods/:id`
 * - `GET /charges`, `GET /charges/:id`: money that moved, with its refunds
 *
 * Every read is of the signed-in account's own rows. `?email=` names whose only for the verifier, which reads state
 * as nobody's session; a visitor naming another account is refused. A request by nobody is the door's to answer
 * (401; a page sends the visitor to sign in). No answer carries a card's number.
 *
 * Pages, when the site hands in `page`: `GET /account/payment-methods`, and form posts to add and to remove.
 */
export function registerPaymentRoutes(app: FastifyInstance, d: PaymentRoutesDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;

  app.get("/api/v1/payment-methods", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned, req.query);
      return paginate(await d.account.listMethods(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/payment-methods/:id", (req, reply) =>
    answered(reply, async () => {
      const method = await d.account.getMethod(ws(req), await ownerOf(d.callers, (req.query as { email?: string }).email), req.params.id);
      if (!method) throw new DomainError("NOT_FOUND", `no saved payment method ${req.params.id}`, 404);
      return method;
    }),
  );
  app.post("/api/v1/payment-methods", (req, reply) => answered(reply, async () => d.account.addMethod(ws(req), await writerOf(d.callers), parsed(card, req.body)), 201));
  app.delete<{ Params: { id: string } }>("/api/v1/payment-methods/:id", (req, reply) => answered(reply, async () => d.account.removeMethod(ws(req), await writerOf(d.callers), req.params.id)));

  app.get("/api/v1/charges", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned, req.query);
      return paginate(await d.account.listCharges(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/charges/:id", (req, reply) =>
    answered(reply, async () => {
      const charge = await d.account.getCharge(ws(req), await ownerOf(d.callers, (req.query as { email?: string }).email), req.params.id);
      if (!charge) throw new DomainError("NOT_FOUND", `no charge ${req.params.id}`, 404);
      return charge;
    }),
  );

  const { page } = d;
  if (!page) return;
  const html = (reply: FastifyReply, status: number, body: string) => reply.code(status).type("text/html; charset=utf-8").send(body);
  const shown = async (req: FastifyRequest, reply: FastifyReply, status: number, view: PaymentMethodsView = {}) => {
    const methods = await d.account.listMethods(ws(req), await signedIn(d.callers));
    return html(reply, status, await page(req, { title: "Payment methods", main: paymentMethodsSection(req.prefix, methods, { ...view, today: d.today }) }));
  };
  /** A form post: done, then back to the page (so a reload does not post again); refused, the page again with the reason. */
  const posted = async (req: FastifyRequest, reply: FastifyReply, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      return shown(req, reply, err.status, { error: err.message });
    }
    return reply.redirect(`${req.prefix}${PAYMENT_METHODS_PATH}`, 303);
  };

  app.get(PAYMENT_METHODS_PATH, (req, reply) => shown(req, reply, 200));
  app.post(PAYMENT_METHODS_PATH, (req, reply) => posted(req, reply, async () => d.account.addMethod(ws(req), await writerOf(d.callers), parsed(card, req.body))));
  app.post<{ Params: { id: string } }>(`${PAYMENT_METHODS_PATH}/:id/remove`, (req, reply) => posted(req, reply, async () => d.account.removeMethod(ws(req), await writerOf(d.callers), req.params.id)));
}
