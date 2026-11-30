import { DomainError, chargeWith, listShape, ownerOf, paginate, refusalBody, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AirCatalog, AirTrips } from "../domain/ports.js";
import { bookShape, changeQuoteShape, changeShape, departureShape, listTripsShape, partyShape, searchShape, tripRequestShape } from "./inputs.js";

export type ApiDeps = { catalog: AirCatalog; trips: AirTrips; callers: CallerScope };

/** A refusal as the REST door answers it: the rule's status, and `{ error, message, retryable }`. Anything else is not a refusal, and is thrown on. */
async function answered(reply: FastifyReply, run: () => Promise<unknown>, status = 200): Promise<unknown> {
  try {
    return reply.code(status).send(await run());
  } catch (err) {
    // A write or a read of one's own things by nobody (SignInRequired) is not caught here: the door it came through answers it.
    if (!(err instanceof DomainError)) throw err;
    return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
  }
}

/** A bad query or body is the caller's to fix: BAD_REQUEST in zod's own words, never a 500. An empty query field counts as not given. */
function parsed<S extends z.ZodRawShape>(shape: S, data: unknown): z.infer<z.ZodObject<S>> {
  const given = Object.fromEntries(Object.entries((data ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v !== undefined));
  const r = z.object(shape).strict().safeParse(given);
  if (r.success) return r.data as z.infer<z.ZodObject<S>>;
  throw new DomainError("BAD_REQUEST", r.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "), 400);
}

const found = <T>(thing: T | null, what: string): T => {
  if (thing === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return thing;
};

const whose = () => ({ email: z.string().optional() });

/**
 * REST under /api/v1: what the tools do, by the same rules, and where the verifier reads state.
 *
 * - What the airline offers, open to anyone in the workspace: `GET /airports`, `/flights/search`, `/itineraries/:id`,
 *   `/flights/:flightNumber/:date/seat-map`, `/flights/:flightNumber/:date/status`, `/policies`, `/policies/:id`.
 * - What an account does, as whoever is signed in: `POST /trip-quotes`, `POST /trips`, `GET /trips`, `GET /trips/:id`,
 *   `POST /trip-change-quotes`, `POST /trip-changes`, `POST /trips/:id/cancel`, `GET /membership`, `GET /travel-credits`.
 *
 * Every read of an account's rows is of the signed-in account's own. `?email=` names whose only for the verifier,
 * which reads state as nobody's session; a visitor who names another account is refused. A write goes to the rules
 * whoever asks, because that is where a write by nobody is refused and recorded.
 */
export function registerApi(app: FastifyInstance, d: ApiDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const owner = (req: FastifyRequest) => ownerOf(d.callers, (req.query as { email?: string }).email);

  app.get("/api/v1/airports", (req, reply) => answered(reply, () => d.catalog.listAirports(ws(req))));
  app.get("/api/v1/flights/search", (req, reply) => answered(reply, async () => d.catalog.search(ws(req), parsed(searchShape(), req.query))));
  app.get<{ Params: { id: string } }>("/api/v1/itineraries/:id", (req, reply) => answered(reply, async () => d.catalog.getItinerary(ws(req), req.params.id, parsed(partyShape(), req.query))));
  app.get<{ Params: { flightNumber: string; date: string } }>("/api/v1/flights/:flightNumber/:date/seat-map", (req, reply) =>
    answered(reply, async () => {
      const at = parsed(departureShape(), req.params);
      return found(await d.catalog.getSeatMap(ws(req), at.flightNumber, at.date), `flight ${at.flightNumber} on ${at.date}`);
    }),
  );
  app.get<{ Params: { flightNumber: string; date: string } }>("/api/v1/flights/:flightNumber/:date/status", (req, reply) =>
    answered(reply, async () => {
      const at = parsed(departureShape(), req.params);
      return found(await d.catalog.getFlightStatus(ws(req), at.flightNumber, at.date), `flight ${at.flightNumber} on ${at.date}`);
    }),
  );
  app.get("/api/v1/policies", (req, reply) => answered(reply, async () => paginate(await d.catalog.listPolicies(ws(req)), parsed(listShape(), req.query))));
  app.get<{ Params: { id: string } }>("/api/v1/policies/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getPolicy(ws(req), req.params.id), `policy page ${req.params.id}`)));

  app.post("/api/v1/trip-quotes", (req, reply) => answered(reply, async () => d.trips.quoteTrip(ws(req), await writerOf(d.callers), parsed(tripRequestShape(), req.body)), 201));
  app.post("/api/v1/trips", (req, reply) =>
    answered(
      reply,
      async () => {
        const body = parsed(bookShape(), req.body);
        return d.trips.bookTrip(ws(req), await writerOf(d.callers), body.quoteId, chargeWith(body.payment));
      },
      201,
    ),
  );
  app.get("/api/v1/trips", (req, reply) =>
    answered(reply, async () => {
      const q = parsed({ ...whose(), ...listTripsShape() }, req.query);
      return paginate(await d.trips.listTrips(ws(req), await ownerOf(d.callers, q.email), q.state), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/trips/:id", (req, reply) => answered(reply, async () => found(await d.trips.getTrip(ws(req), await owner(req), req.params.id), `trip ${req.params.id}`)));
  app.post("/api/v1/trip-change-quotes", (req, reply) =>
    answered(
      reply,
      async () => {
        const { tripId, ...change } = parsed(changeQuoteShape(), req.body);
        return d.trips.quoteTripChange(ws(req), await writerOf(d.callers), tripId, change);
      },
      201,
    ),
  );
  app.post("/api/v1/trip-changes", (req, reply) =>
    answered(reply, async () => {
      const body = parsed(changeShape(), req.body);
      return d.trips.changeTrip(ws(req), await writerOf(d.callers), body.quoteId, body.payment ? chargeWith(body.payment) : null);
    }),
  );
  app.post<{ Params: { id: string } }>("/api/v1/trips/:id/cancel", (req, reply) => answered(reply, async () => d.trips.cancelTrip(ws(req), await writerOf(d.callers), req.params.id)));

  app.get("/api/v1/membership", (req, reply) => answered(reply, async () => found(await d.trips.getMembership(ws(req), await owner(req)), "Tallowmere Tailwind membership on this account")));
  app.get("/api/v1/travel-credits", (req, reply) =>
    answered(reply, async () => {
      const q = parsed({ ...whose(), ...listShape() }, req.query);
      const held = await d.trips.listCredits(ws(req), await ownerOf(d.callers, q.email));
      return { ...paginate(held.credits, q), balance: held.balance };
    }),
  );
}
