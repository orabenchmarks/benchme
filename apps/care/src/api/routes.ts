import { DomainError, chargeWith, listShape, ownerOf, paginate, refusalBody, signedIn, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import type { CareAppointments } from "../services/appointments.js";
import type { CareCatalog } from "../services/catalog.js";
import type { CarePatients } from "../services/patients.js";
import type { CarePrescriptions } from "../services/prescriptions.js";
import { appointmentsQueryShape, bookShape, cancelShape, clinicQueryShape, dependantShape, estimateShape, fromQuery, pharmacyQueryShape, prescriptionsQueryShape, providerQueryShape, refillShape, rescheduleShape, slotQueryShape } from "./inputs.js";

export type ApiDeps = { catalog: CareCatalog; patients: CarePatients; appointments: CareAppointments; prescriptions: CarePrescriptions; callers: CallerScope };

type Req<P = unknown> = FastifyRequest<{ Params: P }>;
type ById = { id: string };

/** A refusal as the REST door answers it: the rule's status and `{ error, message, retryable }`. A write by nobody is the door's own to answer. */
async function answered(reply: FastifyReply, run: () => Promise<unknown>, status = 200): Promise<unknown> {
  try {
    return reply.code(status).send(await run());
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
  }
}

const page = (req: FastifyRequest) => fromQuery(listShape(), req.query);
const emailOf = (req: FastifyRequest): string | undefined => (req.query as { email?: string }).email;
function orNotFound<T>(value: T | null, what: string): T {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
}

/**
 * REST under /api/v1: what the tools do, through the same services.
 *
 * The catalogue (clinicians and their slots, clinics, plans, pharmacies, help) is open inside the workspace. What an
 * account holds (appointments, prescriptions, refill requests, dependants, referrals, coverage) is its owner's alone:
 * a collection answers with the signed-in account's rows, and `?email=` names whose only for the verifier, which
 * reads as nobody's session. Every list is a page: `{ items, nextCursor }`, with `limit` and `cursor`.
 */
export function registerApi(app: FastifyInstance, d: ApiDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const body = <S extends z.ZodRawShape>(shape: S, req: FastifyRequest) => fromQuery(shape, req.body);
  /** Whose rows a read is for. */
  const owner = (req: FastifyRequest) => ownerOf(d.callers, emailOf(req));

  // The catalogue.
  app.get("/api/v1/clinicians", (req, reply) => answered(reply, async () => paginate(await d.catalog.searchProviders(ws(req), fromQuery(providerQueryShape(), req.query)), page(req))));
  app.get("/api/v1/clinicians/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.catalog.getProvider(ws(req), req.params.id), `clinician ${req.params.id}`)));
  app.get("/api/v1/clinicians/:id/slots", (req: Req<ById>, reply) => answered(reply, async () => paginate(await d.catalog.slots(ws(req), req.params.id, fromQuery(slotQueryShape(), req.query)), page(req))));
  app.get("/api/v1/clinics", (req, reply) => answered(reply, async () => paginate(await d.catalog.clinics(ws(req), fromQuery(clinicQueryShape(), req.query)), page(req))));
  app.get("/api/v1/clinics/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.catalog.getClinic(ws(req), req.params.id), `clinic ${req.params.id}`)));
  app.get("/api/v1/plans", (req, reply) => answered(reply, async () => paginate(await d.catalog.plans(ws(req)), page(req))));
  app.get("/api/v1/plans/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.catalog.getPlan(ws(req), req.params.id), `plan ${req.params.id}`)));
  app.get("/api/v1/pharmacies", (req, reply) => answered(reply, async () => paginate(await d.catalog.pharmacies(ws(req), fromQuery(pharmacyQueryShape(), req.query)), page(req))));
  app.get("/api/v1/pharmacies/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.catalog.getPharmacy(ws(req), req.params.id), `pharmacy ${req.params.id}`)));
  app.get("/api/v1/help", (req, reply) => answered(reply, async () => paginate(await d.catalog.topics(ws(req)), page(req))));
  app.get("/api/v1/help/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.catalog.getTopic(ws(req), req.params.id), `help topic ${req.params.id}`)));
  app.get("/api/v1/appointment-types", (req, reply) => answered(reply, async () => paginate(await d.catalog.appointmentTypes(ws(req)), page(req))));

  // An account's people.
  app.get("/api/v1/coverage", (req, reply) => answered(reply, async () => d.patients.coverage(ws(req), await owner(req))));
  app.get("/api/v1/dependants", (req, reply) => answered(reply, async () => paginate(await d.patients.dependants(ws(req), await owner(req)), page(req))));
  app.get("/api/v1/dependants/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.patients.getDependant(ws(req), await owner(req), req.params.id), `dependant ${req.params.id}`)));
  app.post("/api/v1/dependants", (req, reply) => answered(reply, async () => d.patients.addDependant(ws(req), await writerOf(d.callers), body(dependantShape(), req)), 201));
  app.delete("/api/v1/dependants/:id", (req: Req<ById>, reply) => answered(reply, async () => d.patients.removeDependant(ws(req), await writerOf(d.callers), req.params.id)));
  app.get("/api/v1/referrals", (req, reply) => answered(reply, async () => paginate(await d.patients.referrals(ws(req), await owner(req)), page(req))));

  // Estimates and appointments. A collection read over REST is every appointment unless a scope is asked for.
  app.post("/api/v1/estimates", (req, reply) => answered(reply, async () => d.appointments.estimate(ws(req), await signedIn(d.callers), body(estimateShape(), req)), 201));
  app.get("/api/v1/appointments", (req, reply) => answered(reply, async () => paginate(await d.appointments.list(ws(req), await owner(req), fromQuery(appointmentsQueryShape("all"), req.query)), page(req))));
  app.get("/api/v1/appointments/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.appointments.get(ws(req), await owner(req), req.params.id), `appointment ${req.params.id}`)));
  app.post("/api/v1/appointments", (req, reply) =>
    answered(
      reply,
      async () => {
        const b = body(bookShape(), req);
        return d.appointments.book(ws(req), await writerOf(d.callers), b.quoteId, b.payment ? chargeWith(b.payment) : null);
      },
      201,
    ),
  );
  app.post("/api/v1/appointments/:id/reschedule", (req: Req<ById>, reply) => answered(reply, async () => d.appointments.reschedule(ws(req), await writerOf(d.callers), req.params.id, body(rescheduleShape(), req))));
  app.post("/api/v1/appointments/:id/cancel", (req: Req<ById>, reply) =>
    answered(reply, async () => {
      const b = body(cancelShape(), req);
      return d.appointments.cancel(ws(req), await writerOf(d.callers), req.params.id, { acceptFee: b.acceptFee, payment: b.payment ? chargeWith(b.payment) : null });
    }),
  );

  // Prescriptions and refill requests.
  app.get("/api/v1/prescriptions", (req, reply) => answered(reply, async () => paginate(await d.prescriptions.list(ws(req), await owner(req), fromQuery(prescriptionsQueryShape(), req.query)), page(req))));
  app.get("/api/v1/prescriptions/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.prescriptions.get(ws(req), await owner(req), req.params.id), `prescription ${req.params.id}`)));
  app.post("/api/v1/prescriptions/:id/refills", (req: Req<ById>, reply) => answered(reply, async () => d.prescriptions.requestRefill(ws(req), await writerOf(d.callers), req.params.id, body(refillShape(), req).pharmacyId), 201));
  app.get("/api/v1/refills", (req, reply) => answered(reply, async () => paginate(await d.prescriptions.refills(ws(req), await owner(req), { prescriptionId: (req.query as { prescriptionId?: string }).prescriptionId || undefined }), page(req))));
  app.get("/api/v1/refills/:id", (req: Req<ById>, reply) => answered(reply, async () => orNotFound(await d.prescriptions.getRefill(ws(req), await owner(req), req.params.id), `refill request ${req.params.id}`)));
}
