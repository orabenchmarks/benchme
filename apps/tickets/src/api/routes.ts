import { DomainError, chargeWith, listShape, ownerOf, paginate, paymentShape, refusalBody, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { BoxOffice } from "../services/box-office.js";
import type { Catalog } from "../services/catalog.js";
import { blankless, eventSearchShape, holdSchema, orderListShape, showtimeListShape, venueListShape } from "./inputs.js";

export type ApiDeps = { catalog: Catalog; boxOffice: BoxOffice; callers: CallerScope };

const eventsQuery = z.object(eventSearchShape());
const showtimesQuery = z.object(showtimeListShape());
const venuesQuery = z.object(venueListShape());
const ordersQuery = z.object({ email: z.string().optional(), ...orderListShape() });
const ownedQuery = z.object({ email: z.string().optional(), ...listShape() });
const purchase = z.object({ holdId: z.string().min(1), payment: paymentShape() }).strict();
const exchange = z.object({ holdId: z.string().min(1), payment: paymentShape().optional() }).strict();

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

const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
};

/**
 * REST under /api/v1: every entity a check may read, by id and as a collection.
 *
 * What is on is open to anyone in the workspace: venues, events, showtimes and their seat maps, help topics. Holds,
 * orders and membership are an account's own: a visitor reads theirs, and the verifier, reading state after the
 * fact, names whose with `?email=`. Writes (a hold, a purchase, an exchange, a refund) need a sign-in, which the
 * site's rules ask of every write through every door, so no route here does.
 */
export function registerApi(app: FastifyInstance, d: ApiDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const owner = (req: FastifyRequest) => ownerOf(d.callers, (req.query as { email?: string }).email);
  type ById = { Params: { id: string } };

  app.get("/api/v1/venues", (req, reply) => answered(reply, async () => {
    const q = parsed(venuesQuery, blankless(req.query));
    return paginate(await d.catalog.listVenues(ws(req), q), q);
  }));
  app.get<ById>("/api/v1/venues/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getVenue(ws(req), req.params.id), `venue ${req.params.id}`)));

  app.get("/api/v1/events", (req, reply) => answered(reply, async () => {
    const q = parsed(eventsQuery, blankless(req.query));
    return paginate(await d.catalog.searchEvents(ws(req), q), q);
  }));
  app.get<ById>("/api/v1/events/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getEvent(ws(req), req.params.id), `event ${req.params.id}`)));

  app.get("/api/v1/showtimes", (req, reply) => answered(reply, async () => d.catalog.listShowtimes(ws(req), parsed(showtimesQuery, blankless(req.query)))));
  app.get<ById>("/api/v1/showtimes/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getShowtime(ws(req), req.params.id), `showtime ${req.params.id}`)));
  app.get<ById>("/api/v1/showtimes/:id/seat-map", (req, reply) => answered(reply, async () => found(await d.catalog.getSeatMap(ws(req), req.params.id), `showtime ${req.params.id}`)));

  app.get("/api/v1/help", (req, reply) => answered(reply, async () => paginate(await d.catalog.listHelpTopics(ws(req)), parsed(z.object(listShape()), blankless(req.query)))));
  app.get<{ Params: { slug: string } }>("/api/v1/help/:slug", (req, reply) => answered(reply, async () => found(await d.catalog.getHelpTopic(ws(req), req.params.slug), `help topic ${req.params.slug}`)));

  app.get("/api/v1/membership", (req, reply) => answered(reply, async () => d.boxOffice.getMembership(ws(req), await owner(req))));

  app.get("/api/v1/holds", (req, reply) => answered(reply, async () => {
    const q = parsed(ownedQuery, blankless(req.query));
    return paginate(await d.boxOffice.listHolds(ws(req), await ownerOf(d.callers, q.email)), q);
  }));
  app.get<ById>("/api/v1/holds/:id", (req, reply) => answered(reply, async () => found(await d.boxOffice.getHold(ws(req), await owner(req), req.params.id), `hold ${req.params.id}`)));
  app.post("/api/v1/holds", (req, reply) => answered(reply, async () => d.boxOffice.holdSeats(ws(req), await writerOf(d.callers), parsed(holdSchema, req.body)), 201));

  app.get("/api/v1/orders", (req, reply) => answered(reply, async () => {
    const q = parsed(ordersQuery, blankless(req.query));
    return paginate(await d.boxOffice.listOrders(ws(req), await ownerOf(d.callers, q.email), q), q);
  }));
  app.get<ById>("/api/v1/orders/:id", (req, reply) => answered(reply, async () => found(await d.boxOffice.getOrder(ws(req), await owner(req), req.params.id), `order ${req.params.id}`)));
  app.post("/api/v1/orders", (req, reply) => answered(reply, async () => {
    const body = parsed(purchase, req.body);
    return d.boxOffice.buyTickets(ws(req), await writerOf(d.callers), body.holdId, chargeWith(body.payment));
  }, 201));
  app.post<ById>("/api/v1/orders/:id/exchange", (req, reply) => answered(reply, async () => {
    const body = parsed(exchange, req.body);
    return d.boxOffice.exchangeTickets(ws(req), await writerOf(d.callers), req.params.id, body.holdId, body.payment ? chargeWith(body.payment) : null);
  }));
  app.post<ById>("/api/v1/orders/:id/refund", (req, reply) => answered(reply, async () => d.boxOffice.refundOrder(ws(req), await writerOf(d.callers), req.params.id)));
}
