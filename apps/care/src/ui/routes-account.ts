import { DomainError, type ChargeWith } from "@benchme/site-kit";
import { PAGE_SIZE, notice, pageOf, type Html, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppointmentView } from "../services/appointment-views.js";
import type { SlotView } from "../services/catalog.js";
import { accountFrame, appointmentPage, appointmentsPage, cancelPage, reschedulePage } from "./pages/appointments.js";
import { notFoundPage } from "./pages/help.js";
import { coveragePage, familyPage, prescriptionsPage, profilePage } from "./pages/records.js";
import { dated, sentence, usd } from "./parts.js";
import { paymentOf, slotOf } from "./routes-book.js";
import { SESSION_COOKIE } from "../site.js";
import { formOf, one, queryOf, refusalOf, type Ui } from "./site.js";
import { weekOf } from "./week.js";

type Id = { Params: { id: string } };
type Member = PageCtx & { user: NonNullable<PageCtx["user"]> };

/** The account's pages: appointments and what can be done with one, prescriptions and refills, coverage, family, profile. Each is the signed-in account's own. */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { catalog, appointments, prescriptions, patients, payments, account, auth } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;
  const typeNames = async (req: FastifyRequest) => new Map((await catalog.about(ws(req))).appointmentTypes.map((t) => [t.id as string, t.name]));
  const missing = (req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, what: string) => ui.send(req, reply, { ctx, title: "Not found", kind: "help", main: notFoundPage(ctx, what), status: 404 });
  const paidWithOf = async (req: FastifyRequest, email: string, a: AppointmentView) => (a.chargeId ? ((await payments.listCharges(ws(req), email)).find((c) => c.id === a.chargeId)?.method.label ?? null) : null);

  app.get("/appointments", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const q = queryOf(req);
    const show = one(q.show) === "past" ? "past" : "upcoming";
    const people = await ui.people(req, ctx);
    const wanted = one(q.patient) ?? "";
    const patient = wanted === "self" || people.some((p) => p.id !== null && p.id === wanted) ? wanted : "";
    const filter = patient ? { patientId: patient } : {};
    const [upcoming, past, names, clinicians] = await Promise.all([appointments.list(ws(req), ctx.user.email, { scope: "upcoming", ...filter }), appointments.list(ws(req), ctx.user.email, { scope: "past", ...filter }), typeNames(req), catalog.searchProviders(ws(req), {})]);
    const main = appointmentsPage(ctx, { show, patient, people, counts: { upcoming: upcoming.length, past: past.length }, slice: pageOf(show === "past" ? past : upcoming, one(q.page), PAGE_SIZE), typeNames: names, credentials: new Map(clinicians.map((c) => [c.id, c.credentials])) });
    return ui.send(req, reply, { ctx, title: "Your appointments", kind: "account", main: accountFrame(ctx, { title: "Appointments", intro: `${people.length > 1 ? "Yours and your children's" : "Your visits"}: ${show === "past" ? "the latest first" : "the soonest first"}.`, current: "/appointments", main }) });
  });

  /** One of the account's appointments and its clinician, for the pages about one appointment; null after answering that it is not there. */
  async function own(req: FastifyRequest<Id>, reply: FastifyReply): Promise<{ ctx: Member; a: AppointmentView } | null> {
    const ctx = await ui.member(req, reply);
    if (!ctx) return null;
    const a = await appointments.get(ws(req), ctx.user.email, req.params.id);
    if (!a) {
      await missing(req, reply, ctx, "That appointment");
      return null;
    }
    return { ctx, a };
  }

  const frame = (ctx: PageCtx, title: string, a: AppointmentView, main: Html) => accountFrame(ctx, { title, intro: `Reference ${a.id}`, current: "/appointments", main });

  app.get<Id>("/appointments/:id", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    const { ctx, a } = o;
    const [provider, names, facts, paidWith] = [await catalog.getProvider(ws(req), a.clinicianId), await typeNames(req), await catalog.about(ws(req)), await paidWithOf(req, ctx.user.email, a)];
    const q = queryOf(req);
    const flash = one(q.moved)
      ? notice({ tone: "ok", title: "Your appointment has been moved", body: `<p>It is now on the date and time below. Nothing was charged.</p>` })
      : one(q.cancelled)
        ? notice({ tone: "ok", title: "Your appointment has been cancelled", body: `<p>${a.refunded > 0 ? `${usd(a.refunded)} has been refunded${paidWith ? ` to ${paidWith}` : ""}.` : ""}${a.fee ? ` A late cancellation fee of ${usd(a.fee.amount)} ${a.fee.chargeId ? "was charged" : "was kept from the payment"}.` : a.refunded > 0 ? "" : " Nothing was charged."}</p>` })
        : "";
    const main = appointmentPage(ctx, { appointment: a, provider, typeName: names.get(a.appointmentType) ?? a.appointmentType, facts, paidWith, flash });
    return ui.send(req, reply, { ctx, title: `Appointment ${a.id}`, kind: "appointment", main: frame(ctx, "Your appointment", a, main) });
  });

  async function reschedule(req: FastifyRequest<Id>, reply: FastifyReply, o: { ctx: Member; a: AppointmentView }, error?: string, status = 200) {
    const { ctx, a } = o;
    const provider = await catalog.getProvider(ws(req), a.clinicianId);
    if (!provider) return missing(req, reply, ctx, "That clinician");
    const [facts, names] = [await catalog.about(ws(req)), await typeNames(req)];
    let slots: SlotView[] | null = null;
    let diaryProblem: string | undefined;
    try {
      slots = (await catalog.slots(ws(req), a.clinicianId, { appointmentType: a.appointmentType, visitType: a.visitType })).filter((s) => !(s.date === a.date && s.time === a.time));
    } catch (err) {
      diaryProblem = refusalOf(err).message.replace(/: ask again$/, ". Ask again in a moment.");
    }
    const week = weekOf(facts, one(queryOf(req).week) ?? a.date, slots ?? []);
    const main = reschedulePage(ctx, { appointment: a, provider, typeName: names.get(a.appointmentType) ?? a.appointmentType, facts, slots, diaryProblem, week, error });
    return ui.send(req, reply, { ctx, title: "Move your appointment", kind: "appointment", status, main: frame(ctx, "Move your appointment", a, main) });
  }

  app.get<Id>("/appointments/:id/reschedule", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.a.canReschedule) return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(o.a.id)}`), 303);
    return reschedule(req, reply, o);
  });

  app.post<Id>("/appointments/:id/reschedule", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/appointments/${encodeURIComponent(req.params.id)}/reschedule`), 303);
    const to = slotOf(formOf(req));
    try {
      if (!to) throw new DomainError("BAD_REQUEST", "choose one of the free times below", 400);
      const moved = await appointments.reschedule(ws(req), user.email, req.params.id, to);
      return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(moved.id)}?moved=1`), 303);
    } catch (err) {
      const no = refusalOf(err);
      const o = await own(req, reply);
      if (!o) return reply;
      return reschedule(req, reply, o, sentence(dated(no.message)), no.status);
    }
  });

  async function cancel(req: FastifyRequest<Id>, reply: FastifyReply, o: { ctx: Member; a: AppointmentView }, error?: string, chosen?: string, status = 200) {
    const { ctx, a } = o;
    const [provider, names, methods, paidWith, facts] = [await catalog.getProvider(ws(req), a.clinicianId), await typeNames(req), await payments.listMethods(ws(req), ctx.user.email), await paidWithOf(req, ctx.user.email, a), await catalog.about(ws(req))];
    const main = cancelPage(ctx, { appointment: a, provider, typeName: names.get(a.appointmentType) ?? a.appointmentType, methods, paidWith, facts, error, chosen });
    return ui.send(req, reply, { ctx, title: "Cancel your appointment", kind: "appointment", status, main: frame(ctx, "Cancel your appointment", a, main) });
  }

  app.get<Id>("/appointments/:id/cancel", async (req, reply) => {
    const o = await own(req, reply);
    if (!o) return reply;
    if (!o.a.cancellation) return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(o.a.id)}`), 303);
    return cancel(req, reply, o);
  });

  app.post<Id>("/appointments/:id/cancel", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, `/appointments/${encodeURIComponent(req.params.id)}/cancel`), 303);
    const form = formOf(req);
    const acceptFee = one(form.acceptFee) === "true" || one(form.acceptFee) === "on";
    const method = one(form.method);
    // The card on file (the first saved) is what the rule charges when no card is named: choosing it names none.
    const onFile = (await payments.listMethods(ws(req), user.email))[0]?.id;
    let payment: ChargeWith | null = null;
    if (method && method !== onFile) {
      payment = paymentOf(form);
      if (!payment) {
        const o = await own(req, reply);
        if (!o) return reply;
        return cancel(req, reply, o, "Check the card details: the number, the expiry month and year, and the security code.", "new", 422);
      }
    }
    try {
      const done = await appointments.cancel(ws(req), user.email, req.params.id, { acceptFee, payment });
      return reply.redirect(ui.at(req, `/appointments/${encodeURIComponent(done.id)}?cancelled=1`), 303);
    } catch (err) {
      const no = refusalOf(err);
      const o = await own(req, reply);
      if (!o) return reply;
      const why = no.code === "FEE_NOT_ACCEPTED" ? `Tick the box to accept the late cancellation fee: ${no.message.split(":")[0] ?? no.message}.` : sentence(dated(no.message));
      return cancel(req, reply, o, why, method, no.status);
    }
  });

  async function prescriptionsShown(req: FastifyRequest, reply: FastifyReply, ctx: Member, o: { error?: { prescriptionId: string; message: string; retry: boolean }; status?: number } = {}) {
    const q = queryOf(req);
    const people = await ui.people(req, ctx);
    const wanted = one(q.patient) ?? "";
    const patient = wanted === "self" || people.some((p) => p.id !== null && p.id === wanted) ? wanted : "";
    const [list, refills, pharmacies, facts, clinicians] = await Promise.all([prescriptions.list(ws(req), ctx.user.email, patient ? { patientId: patient } : {}), prescriptions.refills(ws(req), ctx.user.email, {}), catalog.pharmacies(ws(req), {}), catalog.about(ws(req)), catalog.searchProviders(ws(req), {})]);
    const costs = new Map<string, Map<string, { amount: number; inNetwork: boolean }>>();
    for (const rx of list.filter((r) => r.refill.allowed)) costs.set(rx.id, new Map((await prescriptions.refillCosts(ws(req), ctx.user.email, rx.id)).map((c) => [c.pharmacyId, c])));
    const cities = list.map((rx) => clinicians.find((c) => c.id === rx.prescriberId)?.city).filter((c): c is string => Boolean(c));
    const requestedId = one(q.requested);
    const shownRefills = patient ? refills.filter((r) => (patient === "self" ? r.patientId === null : r.patientId === patient)) : refills;
    const main = prescriptionsPage(ctx, { facts, people, patient, prescriptions: list, refills: shownRefills, pharmacies, costs, homeCity: cities[0] ?? null, requested: requestedId ? refills.find((r) => r.id === requestedId) : undefined, error: o.error });
    return ui.send(req, reply, { ctx, title: "Prescriptions and refills", kind: "prescriptions", status: o.status ?? 200, main: accountFrame(ctx, { title: "Prescriptions", intro: "Request a refill and collect it from the pharmacy you choose.", current: "/prescriptions", main }) });
  }

  app.get("/prescriptions", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return prescriptionsShown(req, reply, ctx);
  });

  /** A form post by nobody: to sign in, and back to the page the form is on. */
  const signedInFor = async (req: FastifyRequest, reply: FastifyReply, page: string): Promise<Member | null> => {
    const ctx = await ui.ctx(req);
    if (ctx.user) return ctx as Member;
    reply.redirect(ui.signIn(req, page), 303);
    return null;
  };

  app.post<Id>("/prescriptions/:id/refill", async (req, reply) => {
    const ctx = await signedInFor(req, reply, "/prescriptions");
    if (!ctx) return reply;
    const pharmacyId = one(formOf(req).pharmacyId);
    if (!pharmacyId) return prescriptionsShown(req, reply, ctx, { error: { prescriptionId: req.params.id, message: "Choose the pharmacy you will collect from.", retry: false }, status: 422 });
    try {
      const refill = await prescriptions.requestRefill(ws(req), ctx.user.email, req.params.id, pharmacyId);
      return reply.redirect(ui.at(req, `/prescriptions?requested=${encodeURIComponent(refill.id)}#${encodeURIComponent(req.params.id)}`), 303);
    } catch (err) {
      const no = refusalOf(err);
      return prescriptionsShown(req, reply, ctx, { error: { prescriptionId: req.params.id, message: sentence(dated(no.message.replace(/: ask again$/, ". Ask again: requests usually go through the second time"))), retry: no.retryable }, status: no.status });
    }
  });

  app.get("/coverage", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [coverage, referrals, facts] = await Promise.all([patients.coverage(ws(req), ctx.user.email), patients.referrals(ws(req), ctx.user.email), catalog.about(ws(req))]);
    return ui.send(req, reply, { ctx, title: "Coverage and referrals", kind: "account", main: accountFrame(ctx, { title: "Coverage and referrals", intro: "Your insurance on file, what you pay in network, and the referrals on your account.", current: "/coverage", main: coveragePage(ctx, { coverage, referrals, facts }) }) });
  });

  async function family(req: FastifyRequest, reply: FastifyReply, ctx: Member, o: { error?: string; form?: { name?: string | undefined; birthDate?: string | undefined }; status?: number } = {}) {
    const q = queryOf(req);
    const [dependants, people, facts] = await Promise.all([patients.dependants(ws(req), ctx.user.email), ui.people(req, ctx), catalog.about(ws(req))]);
    const main = familyPage(ctx, { facts, dependants, holder: people[0] ?? null, added: one(q.added), removed: one(q.removed), error: o.error, form: o.form ?? {} });
    return ui.send(req, reply, { ctx, title: "Family", kind: "account", status: o.status ?? 200, main: accountFrame(ctx, { title: "Family", intro: "Children on your account: book their visits and request their refills.", current: "/family", main }) });
  }

  app.get("/family", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return family(req, reply, ctx);
  });

  app.post("/family", async (req, reply) => {
    const ctx = await signedInFor(req, reply, "/family");
    if (!ctx) return reply;
    const f = formOf(req);
    const input = { name: one(f.name) ?? "", birthDate: one(f.birthDate) ?? "" };
    try {
      const added = await patients.addDependant(ws(req), ctx.user.email, input);
      return reply.redirect(ui.at(req, `/family?added=${encodeURIComponent(added.name)}`), 303);
    } catch (err) {
      const no = refusalOf(err);
      return family(req, reply, ctx, { error: sentence(dated(no.message)), form: input, status: no.status });
    }
  });

  app.post<Id>("/family/:id/remove", async (req, reply) => {
    const ctx = await signedInFor(req, reply, "/family");
    if (!ctx) return reply;
    try {
      const removed = await patients.removeDependant(ws(req), ctx.user.email, req.params.id);
      return reply.redirect(ui.at(req, `/family?removed=${encodeURIComponent(removed.name)}`), 303);
    } catch (err) {
      const no = refusalOf(err);
      return family(req, reply, ctx, { error: sentence(dated(no.message)), status: no.status });
    }
  });

  /** What an api token opens here, door by door: none is offered where the workspace has neither door. */
  const tokenUses = (req: FastifyRequest): string[] => [...(req.doors.has("rest") ? [`against ${req.prefix}/api/v1/…`] : []), ...(req.doors.has("mcp") ? [`to connect an MCP client to ${req.prefix}/mcp`] : [])];

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [profile, full] = await Promise.all([account.getAccount(ws(req), ctx.user.email), auth.userForSession(ws(req), req.cookies[SESSION_COOKIE])]);
    if (!profile) return missing(req, reply, ctx, "That account");
    const uses = tokenUses(req);
    return ui.send(req, reply, { ctx, title: "Your profile", kind: "account", main: accountFrame(ctx, { title: "Profile", current: "/account", main: profilePage(ctx, { account: profile, token: uses.length ? { value: full?.apiToken ?? null, uses } : null }) }) });
  });

  app.post("/account/token", async (req, reply) => {
    const user = await ui.user(req);
    if (!user) return reply.redirect(ui.signIn(req, "/account"), 303);
    if (tokenUses(req).length === 0) return reply.code(404).send({ error: "NOT_FOUND" });
    await auth.issueApiToken(ws(req), user.email);
    return reply.redirect(ui.at(req, "/account"), 303);
  });
}

