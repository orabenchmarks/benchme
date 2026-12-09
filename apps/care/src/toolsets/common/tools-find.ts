import { EVERY_PAGE, commonListShape, given, listed, paginate, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { READS, found, type ToolContext } from "../../mcp/context.js";
import { EXAMPLES } from "./examples.js";
import { SORT_OF, appointmentTypesOf, clinicOf, patientsOf, specialtyOf, summaryOf, visitTypeOf } from "./map.js";
import { placeOf } from "./place.js";
import { planFor, slotsOf } from "./reads.js";
import { MEDICAL_SPECIALTIES, PHYSICIAN_INCLUDES, PHYSICIAN_SORTS, physicianDetailShape, physicianListShape, slotQueryShape } from "./shapes.js";

/** How many open slots a search lists for each clinician, and how many a clinician's own profile does. */
const SEARCH_SLOTS = 3;
const PROFILE_SLOTS = 10;

/**
 * Finding a clinician, in the catalog's names: a search that answers with open slots, and one clinician's profile.
 * Open to anyone. Signed in, an answer says more: whether each clinician is in the network of the plan on the
 * account, what a visit costs that account, and who the account can book for.
 */
export function registerCommonFindTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_physicians",
      title: "Find a doctor",
      description: "Find doctors and other clinicians by name, specialty or location, filtered by insurance plan, language, new-patient acceptance and video visits. With appointmentType, each result lists its earliest open slots from startDate (slotId, price) so schedule_appointment can be called directly. inNetwork is for the plan named, else the one on the signed-in account.",
      schemaOrg: { action: "SearchAction", object: "Physician" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: false,
      errors: ["BAD_CURSOR", "UNKNOWN_PLAN", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: {
        query: z.string().max(120).optional().describe("Provider name, or part of it."),
        medicalSpecialty: z.enum(MEDICAL_SPECIALTIES).optional().describe("PrimaryCare: family medicine. Psychiatric: mental health. Gynecologic: women's health."),
        location: z.string().max(120).optional().describe("City, neighbourhood or clinic name."),
        insurancePlan: z.string().max(80).optional().describe("Plan name as the site lists it: only providers in its network. Never a member ID."),
        isAcceptingNewPatients: z.boolean().optional(),
        knowsLanguage: z.string().max(40).optional().describe("e.g. Spanish."),
        patientAge: z.coerce.number().int().min(0).max(120).optional().describe("Only providers who see this age, in years."),
        ...slotQueryShape(),
        sort: z.enum(PHYSICIAN_SORTS).default("relevance"),
        ...commonListShape(),
      },
      output: physicianListShape(),
      examples: EXAMPLES.search_physicians,
      handler: async ({ limit, cursor, ...a }, c) => {
        const ws = c.workspaceId;
        // A search is anyone's: "" is nobody, who has no plan on file and is quoted self-pay prices.
        const email = await writerOf(c.callers);
        const plan = await planFor(c, email, a.insurancePlan);
        const place = placeOf(a.location, await c.catalog.clinics(ws, {}));
        if (!place.known) return listed("items", paginate([], { limit, cursor }));
        const query = given({
          name: a.query,
          specialty: a.medicalSpecialty ? specialtyOf(a.medicalSpecialty) : undefined,
          city: place.city,
          neighbourhood: place.neighbourhood,
          clinicId: place.named.length === 1 ? place.named[0]?.id : undefined,
          planId: plan?.asked ? plan.id : undefined,
          acceptingNewPatients: a.isAcceptingNewPatients,
          language: a.knowsLanguage,
          seesAge: a.patientAge,
          visitType: visitTypeOf(a.telehealth),
          sort: SORT_OF[a.sort],
        });
        const page = paginate(await c.catalog.searchProviders(ws, query), { limit, cursor });
        // Who is in the plan on the account: the same search asked again with the plan, as the site's own results page asks it.
        const inPlan = plan && !plan.asked ? new Set((await c.catalog.searchProviders(ws, { ...query, planId: plan.id })).map((p) => p.id)) : null;
        const type = a.appointmentType;
        const items = [];
        // One clinician after another: each one's price guide says whether they offer the visit, and only then is their diary read.
        for (const p of page.items) {
          const slots = type ? await slotsOf(c, p.id, await c.appointments.priceGuide(ws, email || null, p.id), { ...a, appointmentType: type }, SEARCH_SLOTS) : undefined;
          items.push(summaryOf(p, { inNetwork: plan?.asked ? (p.inNetwork ?? undefined) : inPlan?.has(p.id), slots }));
        }
        return { ...listed("items", { items, nextCursor: page.nextCursor }), ...given({ insurancePlan: plan?.name }) };
      },
    })
    .register({
      name: "get_physician",
      title: "Get doctor profile",
      description: "Full profile of one clinician: bio, languages, ages seen, accepted insurance, clinics with opening hours and services, the kinds of visit offered with what each costs the signed-in user, and more open slots (give appointmentType). Signed in, it also lists who the account can book for (patientId). Use when the user asks about a doctor, a clinic or a cost beyond search results.",
      schemaOrg: { action: null, object: "Physician" },
      effect: "read",
      hints: READS,
      consequential: false,
      // A profile's bio is the clinician's own text, not the site's.
      untrustedContent: true,
      requiresAuth: false,
      errors: ["NOT_FOUND", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: { physicianId: z.string().min(1), include: z.array(z.enum(PHYSICIAN_INCLUDES)).max(6).optional().describe("Sections to return (default all)."), ...slotQueryShape() },
      output: physicianDetailShape(),
      examples: EXAMPLES.get_physician,
      handler: async (a, c) => {
        const ws = c.workspaceId;
        const want = new Set<string>(a.include ?? PHYSICIAN_INCLUDES);
        const p = found(await c.catalog.getProvider(ws, a.physicianId), `clinician ${a.physicianId}`);
        const email = await writerOf(c.callers);
        const plan = email ? await c.patients.planOf(ws, email) : null;
        const type = want.has("availability") ? a.appointmentType : undefined;
        const guide = type || want.has("appointmentTypes") ? await c.appointments.priceGuide(ws, email || null, p.id) : [];
        const slots = type ? await slotsOf(c, p.id, guide, { ...a, appointmentType: type }, PROFILE_SLOTS) : undefined;
        const clinics = want.has("locations") ? (await c.catalog.clinics(ws, {})).filter((clinic) => p.clinics.some((at) => at.id === clinic.id)) : [];
        const people = want.has("patients") && email ? await c.patients.people(ws, email) : [];
        return {
          physician: summaryOf(p, { inNetwork: plan ? p.networks.includes(plan.id) : undefined, slots }),
          ...given({ insurancePlan: plan?.name }),
          ...(want.has("bio") ? { bio: p.bio, knowsLanguage: p.languages, minAge: p.sees.minAge, ...given({ maxAge: p.sees.maxAge }), referralRequired: p.referralRequired } : {}),
          ...(want.has("insurance") ? { acceptedInsurance: p.plans.map((accepted) => accepted.name) } : {}),
          ...(want.has("locations") ? { locations: clinics.map(clinicOf) } : {}),
          ...(want.has("appointmentTypes") ? { appointmentTypes: appointmentTypesOf(p, guide) } : {}),
          ...(people.length > 0 ? { patients: patientsOf(people) } : {}),
        };
      },
    });
}
