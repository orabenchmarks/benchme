import { DomainError, listShape, paymentShape, refusalBody } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { BOOKING_FILTERS, REVIEW_SORTS, askShape, changeShape, requestShape, searchShape } from "./inputs.js";
import type { StayOps } from "./ops.js";

const searchQuery = z.object({ ...searchShape(), ...listShape() });
const askQuery = z.object(askShape());
const reviewsQuery = z.object({ sort: z.enum(REVIEW_SORTS).default("recent"), ...listShape() });
const quoteBody = z.object(requestShape());
const bookBody = z.object({ quoteId: z.string().min(1), payment: paymentShape() });
const bookingsQuery = z.object({ status: z.enum(BOOKING_FILTERS).default("all"), email: z.string().optional(), ...listShape() });
const changeQuoteBody = z.object(changeShape());
const changeBody = z.object({ quoteId: z.string().min(1), payment: paymentShape().optional() });

/** A bad query or body is the caller's to fix: BAD_REQUEST in zod's own words, never a 500. */
function parsed<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  throw new DomainError("BAD_REQUEST", r.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "), 400);
}

/** A rule's refusal as the REST door answers it: the rule's status and `{ error, message, retryable }`. A write by nobody is the door's own to answer. */
async function answered(reply: FastifyReply, run: () => Promise<unknown>, status = 200): Promise<unknown> {
  try {
    return reply.code(status).send(await run());
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
  }
}

/**
 * The stays REST API, under /api/v1. Reads of what is on offer are open to anyone in the workspace; a quote, a
 * booking and everything about a booking belong to whoever is signed in (a session cookie or `Authorization: Bearer
 * <api token>`). Every list answers `{ items, nextCursor }`. A refusal is `{ error, message, retryable }`.
 *
 *   GET  /cities                              the cities, with how many places each has
 *   GET  /stays                               search (the search tool's fields as a query string)
 *   GET  /stays/:id                           one place; with checkIn and checkOut, its rates for that stay
 *   GET  /stays/:id/reviews
 *   POST /quotes                              a stay priced and fixed for fifteen minutes  → { quoteId, price, … }
 *   POST /bookings      { quoteId, payment }  book and pay
 *   GET  /bookings      [?status=][&email=]   the account's own; `email` is the verifier's way to name whose
 *   GET  /bookings/:id
 *   POST /bookings/:id/change-quotes          what a change would cost  → { quoteId, amountDue, … }
 *   POST /bookings/:id/change   { quoteId, payment? }
 *   POST /bookings/:id/cancel
 *
 * The account, its saved cards and its charges are the site kit's routes: /account, /payment-methods, /charges.
 */
export function registerApi(app: FastifyInstance, ops: StayOps): void {
  type Id = { Params: { id: string } };
  app.get("/api/v1/cities", (req, reply) => answered(reply, () => ops.cities(req.workspaceId)));
  app.get("/api/v1/stays", (req, reply) => answered(reply, () => ops.search(req.workspaceId, parsed(searchQuery, req.query))));
  app.get<Id>("/api/v1/stays/:id", (req, reply) => answered(reply, () => ops.getStay(req.workspaceId, req.params.id, parsed(askQuery, req.query))));
  app.get<Id>("/api/v1/stays/:id/reviews", (req, reply) => answered(reply, () => ops.listReviews(req.workspaceId, req.params.id, parsed(reviewsQuery, req.query))));
  app.post("/api/v1/quotes", (req, reply) => answered(reply, () => ops.quoteStay(req.workspaceId, parsed(quoteBody, req.body)), 201));
  app.post("/api/v1/bookings", (req, reply) =>
    answered(
      reply,
      () => {
        const body = parsed(bookBody, req.body);
        return ops.bookStay(req.workspaceId, body.quoteId, body.payment);
      },
      201,
    ),
  );
  app.get("/api/v1/bookings", (req, reply) => answered(reply, () => ops.listBookings(req.workspaceId, parsed(bookingsQuery, req.query))));
  app.get<Id>("/api/v1/bookings/:id", (req, reply) => answered(reply, () => ops.getBooking(req.workspaceId, req.params.id)));
  app.post<Id>("/api/v1/bookings/:id/change-quotes", (req, reply) => answered(reply, () => ops.quoteBookingChange(req.workspaceId, req.params.id, parsed(changeQuoteBody, req.body)), 201));
  app.post<Id>("/api/v1/bookings/:id/change", (req, reply) =>
    answered(reply, () => {
      const body = parsed(changeBody, req.body);
      return ops.changeBooking(req.workspaceId, req.params.id, body.quoteId, body.payment);
    }),
  );
  app.post<Id>("/api/v1/bookings/:id/cancel", (req, reply) => answered(reply, () => ops.cancelBooking(req.workspaceId, req.params.id)));
}
