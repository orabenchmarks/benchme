import { CARE_SPECIALTIES, CARE_VISIT_TYPES, CARE_WEEKDAYS, careRules, type CareAppointmentTypeId, type CareSpecialty, type CareVisitType, type CareWeekday } from "@benchme/scenarios";
import { PAGE_SIZE, pageOf } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PriceGuideLine } from "../services/appointment-views.js";
import type { ProviderSummary, SlotView } from "../services/catalog.js";
import type { PersonView } from "../services/patients.js";
import { clinicsPage, homePage } from "./pages/home.js";
import { findPage, findTitle, type Search } from "./pages/find.js";
import { POLICY_PAGES, helpIndexPage, helpTopicPage, insurancePage, notFoundPage, pharmaciesPage, policyPage } from "./pages/help.js";
import { clinicPage, providerPage } from "./pages/provider.js";
import { specialtyNamed, titled, whoOf } from "./parts.js";
import { one, queryOf, refusalOf, type Ui } from "./site.js";
import { weekOf } from "./week.js";

const isOneOf = <T extends string>(set: readonly T[], v: string | undefined): v is T => v !== undefined && (set as readonly string[]).includes(v);
const flag = (v: string | undefined): boolean | undefined => (v === "1" || v === "true" || v === "on" ? true : undefined);

/** A find-care search as the address spells it: anything that is not a value the search knows is left out, never an error. */
export function searchOf(q: Record<string, string | string[] | undefined>): Search & { clinicId?: string | undefined } {
  const typed = one(q.q);
  const specialty = isOneOf(CARE_SPECIALTIES, one(q.specialty)) ? (one(q.specialty) as CareSpecialty) : typed ? (specialtyNamed(typed) ?? undefined) : undefined;
  const name = one(q.name) ?? (typed && !specialtyNamed(typed) ? typed : undefined);
  return {
    specialty,
    name,
    city: one(q.city),
    visitType: isOneOf(CARE_VISIT_TYPES, one(q.visitType)) ? (one(q.visitType) as CareVisitType) : undefined,
    planId: one(q.planId),
    newPatients: flag(one(q.newPatients)),
    noReferral: flag(one(q.noReferral)),
    for: one(q.for),
    language: one(q.language),
    weekday: isOneOf(CARE_WEEKDAYS, one(q.weekday)) ? (one(q.weekday) as CareWeekday) : undefined,
    partOfDay: isOneOf(careRules.CARE_DAY_PARTS, one(q.partOfDay)) ? (one(q.partOfDay) as careRules.CareDayPart) : undefined,
    sort: isOneOf(careRules.CARE_PROVIDER_SORTS, one(q.sort)) ? (one(q.sort) as careRules.CareProviderSort) : "name",
    clinicId: one(q.clinicId),
  };
}

/** The kind of visit a profile shows times for: the one asked for, else the one this patient can book first, the way they asked. */
export function chosenVisit(guide: readonly PriceGuideLine[], asked: string | undefined, visitType: string | undefined, established: boolean | null): { type: CareAppointmentTypeId; visitType: CareVisitType } {
  const [t, v] = (asked ?? "").split("~");
  const hit = guide.find((g) => g.appointmentType === t && g.visitType === v);
  if (hit) return { type: hit.appointmentType, visitType: hit.visitType };
  const way = isOneOf(CARE_VISIT_TYPES, visitType) ? visitType : undefined;
  const order: CareAppointmentTypeId[] = established ? ["video-consult", "follow-up", "annual-check", "vaccination"] : ["new-patient", "vaccination"];
  const fits = (g: PriceGuideLine) => !way || g.visitType === way;
  const first = order.flatMap((id) => guide.filter((g) => g.appointmentType === id && fits(g)))[0] ?? guide.find(fits) ?? guide[0];
  return { type: first?.appointmentType ?? "new-patient", visitType: first?.visitType ?? "in-person" };
}

/** The pages anyone can read: home, find care, a clinician, the clinics, insurance, pharmacies, the help centre. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { catalog, appointments, prescriptions, patients } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;
  const missing = async (req: FastifyRequest, reply: FastifyReply, what?: string) => ui.send(req, reply, { title: "Not found", kind: "help", main: notFoundPage(await ui.ctx(req), what), status: 404 });

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [facts, clinics, clinicians, plans, topics, people] = await Promise.all([catalog.about(ws(req)), catalog.clinics(ws(req), {}), catalog.searchProviders(ws(req), {}), catalog.plans(ws(req)), catalog.topics(ws(req)), ui.people(req, ctx)]);
    const email = ctx.user?.email;
    const upcoming = email ? await appointments.list(ws(req), email, { scope: "upcoming" }) : [];
    const refillable = email ? (await prescriptions.list(ws(req), email, {})).filter((rx) => rx.refill.allowed) : [];
    const main = homePage(ctx, { facts, clinics, clinicians, plans, topics, people, upcoming, refillable, credentials: new Map(clinicians.map((c) => [c.id, c.credentials])), subscribed: one(queryOf(req).subscribed) === "1" });
    return ui.send(req, reply, { ctx, title: "Book a clinician in person or by video", kind: "home", main });
  });

  app.get("/find", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const search = searchOf(queryOf(req));
    const [facts, clinics, plans, people, all] = await Promise.all([catalog.about(ws(req)), catalog.clinics(ws(req), {}), catalog.plans(ws(req)), ui.people(req, ctx), catalog.searchProviders(ws(req), {})]);
    const who = whoOf(search.for, people, facts.policy.adultAge);
    const query: careRules.CareProviderQuery = {
      ...(search.city ? { city: search.city } : {}),
      ...(search.specialty ? { specialty: search.specialty } : {}),
      ...(search.name ? { name: search.name } : {}),
      ...(search.visitType ? { visitType: search.visitType } : {}),
      ...(search.planId ? { planId: search.planId } : {}),
      ...(search.newPatients ? { acceptingNewPatients: true } : {}),
      ...(search.noReferral ? { noReferral: true } : {}),
      ...(who ? { seesAge: who.age } : {}),
      ...(search.language ? { language: search.language } : {}),
      ...(search.weekday ? { weekday: search.weekday } : {}),
      ...(search.partOfDay ? { partOfDay: search.partOfDay } : {}),
      ...(search.clinicId ? { clinicId: search.clinicId } : {}),
      sort: search.sort,
    };
    const found: ProviderSummary[] = await catalog.searchProviders(ws(req), query);
    const myPlan = ctx.user ? await patients.planOf(ws(req), ctx.user.email) : null;
    // Whether each clinician found is in the account's plan: the same search, asked again with the plan added.
    const networked = myPlan && !search.planId ? new Set((await catalog.searchProviders(ws(req), { ...query, planId: myPlan.id })).map((c) => c.id)) : new Set<string>();
    const clinic = search.clinicId ? clinics.find((c) => c.id === search.clinicId) : undefined;
    const main = findPage(ctx, {
      search,
      slice: pageOf(found, one(queryOf(req).page), PAGE_SIZE),
      cities: [...new Set(clinics.map((c) => c.city))],
      languages: [...new Set(all.flatMap((c) => c.languages))].sort((a, b) => (a === "English" ? -1 : b === "English" ? 1 : a.localeCompare(b))),
      plans,
      people,
      who,
      myPlan,
      inMyNetwork: networked,
      clinic: clinic ? { id: clinic.id, name: clinic.name } : null,
    });
    return ui.send(req, reply, { ctx, title: findTitle(search), kind: "results", main });
  });

  app.get<{ Params: { id: string } }>("/clinicians/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const provider = await catalog.getProvider(ws(req), req.params.id);
    if (!provider) return missing(req, reply, "That clinician");
    const q = queryOf(req);
    const [facts, people] = await Promise.all([catalog.about(ws(req)), ui.people(req, ctx)]);
    const email = ctx.user?.email ?? null;
    const wanted = one(q.for);
    const patient: PersonView | null = email ? (people.find((p) => p.id !== null && p.id === wanted) ?? people[0] ?? null) : null;
    const history = email && patient ? await appointments.list(ws(req), email, { scope: "all", patientId: patient.id ?? "self" }) : [];
    const established = email && patient ? history.some((a) => a.clinicianId === provider.id && a.status === "completed") : null;
    const guide = await appointments.priceGuide(ws(req), email, provider.id);
    const chosen = chosenVisit(guide, one(q.visit), one(q.visitType), established);
    const referrals = email && patient && provider.referralRequired ? (await patients.referrals(ws(req), email)).filter((r) => r.patientId === patient.id && r.specialty === provider.specialty) : [];
    let slots: SlotView[] | null = null;
    let diaryProblem: string | undefined;
    try {
      slots = await catalog.slots(ws(req), provider.id, { appointmentType: chosen.type, visitType: chosen.visitType });
    } catch (err) {
      diaryProblem = refusalOf(err).message.replace(/: ask again$/, ". Ask again in a moment.");
    }
    const week = weekOf(facts, one(q.week), slots ?? []);
    const myPlan = guide[0]?.plan ?? null;
    const main = providerPage(ctx, { provider, facts, guide, chosen, people, patient, established, myPlan, referrals, slots, diaryProblem, week });
    return ui.send(req, reply, { ctx, title: `${titled(provider)}, ${provider.city}`, description: provider.bio, kind: "provider", main });
  });

  app.get("/clinics", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [clinics, clinicians] = await Promise.all([catalog.clinics(ws(req), {}), catalog.searchProviders(ws(req), {})]);
    return ui.send(req, reply, { ctx, title: "Our clinics", kind: "clinic", main: clinicsPage(ctx, { clinics, clinicians }) });
  });

  app.get<{ Params: { id: string } }>("/clinics/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const clinic = await catalog.getClinic(ws(req), req.params.id);
    if (!clinic) return missing(req, reply, "That clinic");
    const [clinicians, facts] = await Promise.all([catalog.searchProviders(ws(req), { clinicId: clinic.id }), catalog.about(ws(req))]);
    return ui.send(req, reply, { ctx, title: clinic.name, description: clinic.about, kind: "clinic", main: clinicPage(ctx, { clinic, clinicians, facts }) });
  });

  app.get("/insurance", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [plans, facts] = await Promise.all([catalog.plans(ws(req)), catalog.about(ws(req))]);
    return ui.send(req, reply, { ctx, title: "Insurance and costs", kind: "help", main: insurancePage(ctx, { plans, facts }) });
  });

  app.get("/pharmacies", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [pharmacies, plans] = await Promise.all([catalog.pharmacies(ws(req), {}), catalog.plans(ws(req))]);
    return ui.send(req, reply, { ctx, title: "Pharmacies", kind: "help", main: pharmaciesPage(ctx, { pharmacies, plans }) });
  });

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [topics, facts] = await Promise.all([catalog.topics(ws(req)), catalog.about(ws(req))]);
    return ui.send(req, reply, { ctx, title: "Help centre", kind: "help", main: helpIndexPage(ctx, { topics, facts }) });
  });

  app.get<{ Params: { id: string } }>("/help/:id", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const topics = await catalog.topics(ws(req));
    const policy = POLICY_PAGES[req.params.id];
    if (policy) return ui.send(req, reply, { ctx, title: policy.title, description: policy.summary, kind: "help", main: policyPage(ctx, { id: req.params.id, topics }) });
    const topic = await catalog.getTopic(ws(req), req.params.id);
    if (!topic) return missing(req, reply, "That help page");
    return ui.send(req, reply, { ctx, title: topic.title, description: topic.summary, kind: "help", main: helpTopicPage(ctx, { topic, topics }) });
  });

  // Anything else that is not the API's: the site's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    return missing(req, reply);
  });
}
