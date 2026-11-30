import { DomainError, chargeWith, ownerOf, paginate, refusalBody, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { TablesRepo } from "../db/tables-repo.js";
import { bookInput, changeInput, holdInput, holdRequestOf, menuInput, privateDiningInput, queryOf, reservationsInput, searchInput, slotsInput, waitlistInput } from "./inputs.js";

export type ApiDeps = { tables: TablesRepo; callers: CallerScope };

const owned = z.object({ email: z.string().optional() });
const paged = z.object({ email: z.string().optional(), limit: z.coerce.number().int().min(1).max(50).default(12), cursor: z.string().optional() });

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

const found = <X>(x: X | null, what: string): X => {
  if (x === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return x;
};

/**
 * REST under /api/v1: every entity a check may read has a GET by id, and a collection of someone's own things
 * filters by its owner (docs/scenarios/cuj-v2-build.md, A site). The field names answered here are the contract with
 * the corpus.
 *
 * - restaurants: `GET /restaurants` (search), `/restaurants/:id`, `/restaurants/:id/menu`, `/restaurants/:id/slots`
 * - holds: `POST /holds`, `GET /holds/:id`
 * - reservations: `GET /reservations`, `/reservations/:id`; `POST /reservations`, `/reservations/:id/change`, `/reservations/:id/cancel`
 * - the waitlist: `GET /waitlist`, `/waitlist/:id`; `POST /waitlist`, `/waitlist/:id/cancel`
 * - private dining: `GET /private-dining-requests`, `/private-dining-requests/:id`; `POST /private-dining-requests`
 *
 * What is someone's own (a hold, a reservation, a place in line, a request) is read by them alone: `?email=` names
 * whose only for the verifier, which reads state as nobody's session. A write is made as whoever is signed in, and
 * the rules refuse one by nobody, through every door.
 */
export function registerApi(app: FastifyInstance, d: ApiDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const owner = (req: FastifyRequest) => ownerOf(d.callers, parsed(owned, { email: (req.query as { email?: string }).email }).email);
  type ById = { Params: { id: string } };

  app.get("/api/v1/restaurants", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor, ...query } = parsed(z.object(searchInput()), queryOf(req.query, { lists: ["dietary", "features"], flags: ["availableOnly"] }));
      return paginate(await d.tables.searchRestaurants(ws(req), query), { limit, cursor });
    }),
  );
  app.get<ById>("/api/v1/restaurants/:id", (req, reply) => answered(reply, async () => found(await d.tables.getRestaurant(ws(req), req.params.id), `restaurant ${req.params.id}`)));
  app.get<ById>("/api/v1/restaurants/:id/menu", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor, ...filter } = parsed(z.object(menuInput()), queryOf(req.query));
      return paginate(found(await d.tables.listMenu(ws(req), req.params.id, filter), `restaurant ${req.params.id}`), { limit, cursor });
    }),
  );
  app.get<ById>("/api/v1/restaurants/:id/slots", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor, ...query } = parsed(z.object(slotsInput()), queryOf(req.query));
      const { slots, ...day } = await d.tables.findTables(ws(req), req.params.id, query);
      return { ...day, ...paginate(slots, { limit, cursor }) };
    }),
  );

  app.post("/api/v1/holds", (req, reply) => answered(reply, async () => d.tables.holdTable(ws(req), await writerOf(d.callers), holdRequestOf(parsed(z.object(holdInput()), req.body))), 201));
  app.get<ById>("/api/v1/holds/:id", (req, reply) => answered(reply, async () => found(await d.tables.getHold(ws(req), await owner(req), req.params.id), `hold ${req.params.id}`)));

  app.get("/api/v1/reservations", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor, ...filter } = parsed(z.object(reservationsInput()), queryOf({ ...(req.query as object), email: undefined }));
      return paginate(await d.tables.listReservations(ws(req), await owner(req), filter), { limit, cursor });
    }),
  );
  app.get<ById>("/api/v1/reservations/:id", (req, reply) => answered(reply, async () => found(await d.tables.getReservation(ws(req), await owner(req), req.params.id), `reservation ${req.params.id}`)));
  app.post("/api/v1/reservations", (req, reply) =>
    answered(reply, async () => {
      const { holdId, payment, ...details } = parsed(z.object(bookInput()), req.body);
      return d.tables.bookTable(ws(req), await writerOf(d.callers), holdId, details, payment ? chargeWith(payment) : null);
    }, 201),
  );
  app.post<ById>("/api/v1/reservations/:id/change", (req, reply) =>
    answered(reply, async () => {
      const { payment, ...change } = parsed(z.object(changeInput()), req.body);
      return d.tables.changeReservation(ws(req), await writerOf(d.callers), req.params.id, change, payment ? chargeWith(payment) : null);
    }),
  );
  app.post<ById>("/api/v1/reservations/:id/cancel", (req, reply) => answered(reply, async () => d.tables.cancelReservation(ws(req), await writerOf(d.callers), req.params.id)));

  app.get("/api/v1/waitlist", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor } = parsed(paged, req.query);
      return paginate(await d.tables.listWaitlist(ws(req), await owner(req)), { limit, cursor });
    }),
  );
  app.get<ById>("/api/v1/waitlist/:id", (req, reply) => answered(reply, async () => found(await d.tables.getWaitlistEntry(ws(req), await owner(req), req.params.id), `place in line ${req.params.id}`)));
  app.post("/api/v1/waitlist", (req, reply) => answered(reply, async () => d.tables.joinWaitlist(ws(req), await writerOf(d.callers), parsed(z.object(waitlistInput()), req.body)), 201));
  app.post<ById>("/api/v1/waitlist/:id/cancel", (req, reply) => answered(reply, async () => d.tables.leaveWaitlist(ws(req), await writerOf(d.callers), req.params.id)));

  app.get("/api/v1/private-dining-requests", (req, reply) =>
    answered(reply, async () => {
      const { limit, cursor } = parsed(paged, req.query);
      return paginate(await d.tables.listPrivateDiningRequests(ws(req), await owner(req)), { limit, cursor });
    }),
  );
  app.get<ById>("/api/v1/private-dining-requests/:id", (req, reply) => answered(reply, async () => found(await d.tables.getPrivateDiningRequest(ws(req), await owner(req), req.params.id), `private dining request ${req.params.id}`)));
  app.post("/api/v1/private-dining-requests", (req, reply) => answered(reply, async () => d.tables.requestPrivateDining(ws(req), await writerOf(d.callers), parsed(z.object(privateDiningInput()), req.body)), 201));
}
