import { listShape, pageShape, paginate, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { clinicQueryShape, pharmacyQueryShape, providerQueryShape, slotQueryShape } from "../api/inputs.js";
import { READS, found, given, type ToolContext } from "./context.js";
import { clinicShape, pharmacyShape, planShape, providerDetailShape, providerSummaryShape, slotShape, topicShape, topicSummaryShape } from "./shapes.js";

/**
 * Finding: clinicians, their free slots, clinics, pharmacies, the plans the site takes, and its help pages. Open to
 * anyone in the workspace, signed in or not. What the site's rules are is on the help pages these read, not in
 * these descriptions.
 */
export function registerFindTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_providers",
      title: "Search clinicians",
      description: "Clinicians that fit every filter given, each with where they practise, the ages they see, whether they take new patients or need a referral, and their earliest free start in person and by video. With a planId, each result says whether the clinician is in that plan's network.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["*"],
      input: { ...providerQueryShape(), ...listShape() },
      output: pageShape(providerSummaryShape()),
      handler: async ({ limit, cursor, ...query }, c) => paginate(await c.catalog.searchProviders(c.workspaceId, given(query)), { limit, cursor }),
    })
    .register({
      name: "get_provider",
      title: "Get a clinician",
      description: "One clinician's profile: specialty, languages, the ages they see, the clinics and weekdays of their sessions, the plans they are in network for, and the appointment types they offer with each one's length and self-pay price.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["results", "provider", "review"],
      input: { clinicianId: z.string().min(1).describe("the clinician's id, from search_providers") },
      output: providerDetailShape(),
      handler: async (a, c) => found(await c.catalog.getProvider(c.workspaceId, a.clinicianId), `clinician ${a.clinicianId}`),
    })
    .register({
      name: "list_appointment_slots",
      title: "List appointment slots",
      description: "A clinician's free starts for one appointment type, earliest first: the date, the time, whether the slot is in person (and at which clinic) or by video. Pass one to estimate_visit_cost.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "TRY_AGAIN", "BAD_CURSOR"],
      pages: ["provider", "appointment"],
      input: { clinicianId: z.string().min(1).describe("the clinician's id, from search_providers"), ...slotQueryShape(), ...listShape() },
      output: pageShape(slotShape()),
      handler: async ({ clinicianId, limit, cursor, ...query }, c) => paginate(await c.catalog.slots(c.workspaceId, clinicianId, query), { limit, cursor }),
    })
    .register({
      name: "list_clinics",
      title: "List clinics",
      description: "The network's clinics that fit every filter given: address, opening hours by weekday, step-free access, parking, and what is on site (blood tests, X-ray and so on).",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["home", "results", "clinic"],
      input: { ...clinicQueryShape(), ...listShape() },
      output: pageShape(clinicShape()),
      handler: async ({ limit, cursor, ...query }, c) => paginate(await c.catalog.clinics(c.workspaceId, given(query)), { limit, cursor }),
    })
    .register({
      name: "get_clinic",
      title: "Get a clinic",
      description: "One clinic: address, phone, opening hours by weekday, step-free access, parking and the services on site.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["clinic", "provider"],
      input: { clinicId: z.string().min(1).describe("the clinic's id, from list_clinics or a clinician's profile") },
      output: clinicShape(),
      handler: async (a, c) => found(await c.catalog.getClinic(c.workspaceId, a.clinicId), `clinic ${a.clinicId}`),
    })
    .register({
      name: "list_pharmacies",
      title: "List pharmacies",
      description: "The pharmacies a refill can be sent to, that fit every filter given: address, opening hours by weekday, and the plans each is in network for.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["prescriptions", "help"],
      input: { ...pharmacyQueryShape(), ...listShape() },
      output: pageShape(pharmacyShape()),
      handler: async ({ limit, cursor, ...query }, c) => paginate(await c.catalog.pharmacies(c.workspaceId, given(query)), { limit, cursor }),
    })
    .register({
      name: "list_insurance_plans",
      title: "List insurance plans",
      description: "The insurance plans the site takes, each with its copay by specialty for a visit in person and by video, whether it covers preventive care in full, and its prescription copay.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["help", "account", "review"],
      input: listShape(),
      output: pageShape(planShape()),
      handler: async (a, c) => paginate(await c.catalog.plans(c.workspaceId), a),
    })
    .register({
      name: "list_help_topics",
      title: "List help topics",
      description: "The site's help pages by title: its policies on cancelling, moving and missing appointments, first visits, referrals, costs and insurance, video visits, refills, and booking for family. Read one with get_help_topic.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["*"],
      input: listShape(),
      output: pageShape(topicSummaryShape()),
      handler: async (a, c) => paginate(await c.catalog.topics(c.workspaceId), a),
    })
    .register({
      name: "get_help_topic",
      title: "Get a help topic",
      description: "One help page in full: what the site's policy on that subject is, as the site states it.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["*"],
      input: { topicId: z.string().min(1).describe("the topic's id, from list_help_topics") },
      output: topicShape(),
      handler: async (a, c) => found(await c.catalog.getTopic(c.workspaceId, a.topicId), `help topic ${a.topicId}`),
    });
}
