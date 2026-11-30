import { CARE_APPOINTMENT_TYPE_IDS, CARE_VISIT_TYPES, careRules, type CareAppointmentTypeId, type CareVisitType } from "@benchme/scenarios";
import { DomainError, cardShape, type ChargeWith } from "@benchme/site-kit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { EstimateView } from "../services/appointment-views.js";
import { askedQuery, confirmationPage, notHeldPage, paymentPage, reviewPage, type Asked } from "./pages/book.js";
import { notFoundPage } from "./pages/help.js";
import { dated, providerHref, sentence } from "./parts.js";
import { formOf, one, queryOf, refusalOf, type Ui } from "./site.js";

const cardSchema = z.object(cardShape());

/** What a payment form chose: a saved method by its id, or the card typed under "another card". Null when the card's fields do not read as a card. */
export function paymentOf(form: Record<string, string | string[] | undefined>): ChargeWith | null {
  const method = one(form.method);
  if (method && method !== "new") return { id: method };
  const card = cardSchema.safeParse({ number: one(form.number), expMonth: one(form.expMonth), expYear: one(form.expYear), cvc: one(form.cvc) });
  return card.success ? { card: card.data } : null;
}

/** "2027-03-08T09:20" (a slot button's value), or a date and a time given apart. */
export function slotOf(values: Record<string, string | string[] | undefined>): { date: string; time: string } | null {
  const slot = one(values.slot);
  const [d, t] = slot ? slot.split("T") : [one(values.date), one(values.time)];
  return d && t && careRules.isDate(d) && careRules.isTime(t) ? { date: d, time: t } : null;
}

/** The visit the review step's address asks for, or null when it does not name one. */
export function askedOf(q: Record<string, string | string[] | undefined>): Asked | null {
  const at = slotOf(q);
  const [clinicianId, appointmentType, visitType] = [one(q.clinicianId), one(q.appointmentType), one(q.visitType)];
  if (!at || !clinicianId || !(CARE_APPOINTMENT_TYPE_IDS as readonly string[]).includes(appointmentType ?? "") || !(CARE_VISIT_TYPES as readonly string[]).includes(visitType ?? "")) return null;
  return { clinicianId, appointmentType: appointmentType as string, visitType: visitType as string, ...at, patientId: one(q.patientId), joiningFrom: visitType === "video" ? one(q.joiningFrom) : undefined };
}

const estimateAsked = (e: EstimateView): Asked => ({ clinicianId: e.clinician.id, appointmentType: e.appointmentType, visitType: e.visitType, date: e.date, time: e.time, patientId: e.patient.id ?? undefined, joiningFrom: e.joiningFrom ?? undefined });

/**
 * The booking flow: choose a time on a clinician's profile → review (the estimate) → payment, for a visit paid when
 * it is booked → booked. Every step is a link or a form; the estimate is made when the review step is opened, as the
 * estimate tool makes one, and a booking takes it by its id.
 */
export function registerBookingFlow(app: FastifyInstance, ui: Ui): void {
  const { catalog, appointments, payments } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;
  const typeName = async (req: FastifyRequest, id: string) => (await catalog.about(ws(req))).appointmentTypes.find((t) => t.id === id)?.name ?? id;

  /** The review step for a visit, estimated now; `error` says why the last thing asked of it was not done. */
  async function review(req: FastifyRequest, reply: FastifyReply, asked: Asked, error?: string, status = 200) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const provider = await catalog.getProvider(ws(req), asked.clinicianId);
    if (!provider) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That clinician"), status: 404 });
    const [facts, people] = await Promise.all([catalog.about(ws(req)), ui.people(req, ctx)]);
    let estimate: EstimateView | null = null;
    let refusal: { code: string; message: string } | undefined;
    let code = status;
    try {
      estimate = await appointments.estimate(ws(req), ctx.user.email, { clinicianId: asked.clinicianId, date: asked.date, time: asked.time, appointmentType: asked.appointmentType as CareAppointmentTypeId, visitType: asked.visitType as CareVisitType, patientId: asked.patientId, joiningFrom: asked.joiningFrom });
    } catch (err) {
      const no = refusalOf(err);
      refusal = { code: no.code, message: sentence(dated(no.message)) };
      code = no.status;
    }
    const main = reviewPage(ctx, { asked, provider, facts, people, typeName: facts.appointmentTypes.find((t) => t.id === asked.appointmentType)?.name ?? asked.appointmentType, estimate, refusal, error });
    return ui.send(req, reply, { ctx, title: "Review your appointment", kind: "review", chrome: "flow", back: { label: "Back to the clinician", href: `/clinicians/${encodeURIComponent(asked.clinicianId)}` }, main, status: code });
  }

  app.get("/book", async (req, reply) => {
    const asked = askedOf(queryOf(req));
    if (!asked) {
      const id = one(queryOf(req).clinicianId);
      return reply.redirect(ui.at(req, id ? `/clinicians/${encodeURIComponent(id)}#times` : "/find"), 303);
    }
    return review(req, reply, asked);
  });

  /** An estimate that is no longer held, said plainly, with the way back to the clinician's times. */
  async function notHeld(req: FastifyRequest, reply: FastifyReply, err: DomainError, back = "/find") {
    const ctx = await ui.ctx(req);
    return ui.send(req, reply, { ctx, title: "Estimate no longer held", kind: "review", chrome: "flow", main: notHeldPage(ctx, sentence(err.message), ui.at(req, back)), status: err.status });
  }

  /** Confirming a visit paid at the clinic: the estimate by its id, nothing to pay now. */
  app.post("/book", async (req, reply) => {
    const quoteId = one(formOf(req).quote) ?? "";
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, "/find"), 303);
    let estimate: EstimateView;
    try {
      estimate = await appointments.peekEstimate(ws(req), user.email, quoteId);
    } catch (err) {
      return notHeld(req, reply, refusalOf(err));
    }
    try {
      const booked = await appointments.book(ws(req), user.email, quoteId, null);
      return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(booked.id)}/booked`), 303);
    } catch (err) {
      const no = refusalOf(err);
      if (no.code === "PAYMENT_REQUIRED") return reply.redirect(ui.at(req, `/book/pay?quote=${encodeURIComponent(quoteId)}`), 303);
      if (no.code.startsWith("QUOTE_")) return notHeld(req, reply, no, `/clinicians/${encodeURIComponent(estimate.clinician.id)}`);
      // Anything else (the time went, the price changed): the review again, estimated afresh, with why.
      return review(req, reply, estimateAsked(estimate), sentence(dated(no.message)), no.status);
    }
  });

  async function pay(req: FastifyRequest, reply: FastifyReply, quoteId: string, error?: string, chosen?: string, status = 200) {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    let estimate: EstimateView;
    try {
      estimate = await appointments.peekEstimate(ws(req), ctx.user.email, quoteId);
    } catch (err) {
      return notHeld(req, reply, refusalOf(err));
    }
    // A visit with nothing to pay now is confirmed on the review step.
    if (estimate.dueNow <= 0) return reply.redirect(ui.at(req, `/book${askedQuery(estimateAsked(estimate))}`), 303);
    const provider = await catalog.getProvider(ws(req), estimate.clinician.id);
    if (!provider) return notHeld(req, reply, new DomainError("NOT_FOUND", "that clinician is no longer listed", 404));
    const methods = await payments.listMethods(ws(req), ctx.user.email);
    const main = paymentPage(ctx, { estimate, provider, typeName: await typeName(req, estimate.appointmentType), methods, error, chosen });
    return ui.send(req, reply, { ctx, title: "Payment", kind: "payment", chrome: "flow", back: { label: "Back to the clinician", href: `/clinicians/${encodeURIComponent(estimate.clinician.id)}` }, main, status });
  }

  app.get("/book/pay", (req, reply) => pay(req, reply, one(queryOf(req).quote) ?? ""));

  app.post("/book/pay", async (req, reply) => {
    const form = formOf(req);
    const quoteId = one(form.quote) ?? "";
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/book/pay?quote=${encodeURIComponent(quoteId)}`), 303);
    const payment = paymentOf(form);
    if (!payment) return pay(req, reply, quoteId, "Check the card details: the number, the expiry month and year, and the security code.", "new", 422);
    try {
      const booked = await appointments.book(ws(req), user.email, quoteId, payment);
      return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(booked.id)}/booked`), 303);
    } catch (err) {
      const no = refusalOf(err);
      if (no.code.startsWith("QUOTE_")) return notHeld(req, reply, no);
      if (no.code === "SLOT_TAKEN" || no.code === "PRICE_CHANGED") {
        // The estimate no longer stands: the review again, estimated afresh, with why.
        const estimate = await appointments.peekEstimate(ws(req), user.email, quoteId).catch(() => null);
        if (estimate) return review(req, reply, estimateAsked(estimate), sentence(dated(no.message)), no.status);
      }
      return pay(req, reply, quoteId, sentence(dated(no.message)), one(form.method), no.status);
    }
  });

  app.get<{ Params: { id: string } }>("/appointments/:id/booked", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const appointment = await appointments.get(ws(req), ctx.user.email, req.params.id);
    const provider = appointment ? await catalog.getProvider(ws(req), appointment.clinicianId) : null;
    if (!appointment || !provider) return ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, "That appointment"), status: 404 });
    const paidWith = appointment.chargeId ? ((await payments.listCharges(ws(req), ctx.user.email)).find((c) => c.id === appointment.chargeId)?.method.label ?? null) : null;
    const main = confirmationPage(ctx, { appointment, provider, typeName: await typeName(req, appointment.appointmentType), paidWith });
    return ui.send(req, reply, { ctx, title: `Appointment ${appointment.id} booked`, kind: "appointment", chrome: "flow", back: { label: "Your appointments", href: "/appointments" }, main });
  });
}

export { providerHref };
