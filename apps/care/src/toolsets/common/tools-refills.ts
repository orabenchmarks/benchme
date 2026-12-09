import { careRules } from "@benchme/scenarios";
import { EVERY_PAGE, SIGN_IN_REQUIRED_CODE, commonListShape, given, listed, listedShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { READS, WRITES, type ToolContext } from "../../mcp/context.js";
import { EXAMPLES } from "./examples.js";
import { WEEKDAY_OF, pharmacyOf, prescriptionOf, refillOf } from "./map.js";
import { placeOf } from "./place.js";
import { planFor } from "./reads.js";
import { DAYS_OF_WEEK, pharmacyListShape, prescriptionShape, refillShape } from "./shapes.js";

/**
 * Prescriptions, in the catalog's names: the account's prescriptions, each with the refill already asked for when
 * one is open; asking a pharmacy for a refill; and the pharmacies one can be collected from. The first two act as
 * whoever is signed in, for themself and the children on the account; the pharmacies are anyone's to search.
 */
export function registerCommonRefillTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "list_prescriptions",
      title: "List my prescriptions",
      description: "List the signed-in user's prescriptions and their children's with refills remaining, whether a refill is allowed now (when not: why, and what to do instead), and the fill status and pharmacy of a refill already requested. Answers 'is my prescription ready?' and supplies prescriptionId for request_refill.",
      schemaOrg: { action: null, object: "Prescription" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: { query: z.string().max(120).optional().describe("Drug name, or the patient's."), refillableOnly: z.boolean().default(false), ...commonListShape() },
      output: listedShape("prescriptions", prescriptionShape()),
      examples: EXAMPLES.list_prescriptions,
      handler: async ({ limit, cursor, ...a }, c) => {
        const email = await signedIn(c.callers);
        const [all, requests] = [await c.prescriptions.list(c.workspaceId, email, {}), await c.prescriptions.refills(c.workspaceId, email, {})];
        const query = a.query?.trim().toLowerCase();
        const says = (text: string): boolean => query === undefined || text.toLowerCase().includes(query) || query.includes(text.toLowerCase());
        const kept = all.filter((rx) => (!a.refillableOnly || rx.refill.allowed) && (says(rx.medicationName) || says(rx.patientName)));
        return listed("prescriptions", paginate(kept.map((rx) => prescriptionOf(rx, requests.find((r) => r.id === rx.openRequestId))), { limit, cursor }));
      },
    })
    .register({
      name: "request_refill",
      title: "Request a prescription refill",
      description: "Submit a refill of one prescription (prescriptionId from list_prescriptions) for collection at a pharmacy (pharmacyId from search_pharmacies). Only call when the user asked to refill; returns status, the first day it can be collected and what the pharmacy will charge.",
      schemaOrg: { action: "OrderAction", object: "Prescription" },
      nounRationale: "A refill is a new dispensing of an existing Prescription.",
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "UNKNOWN_PHARMACY", ...careRules.REFILL_ERRORS, "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: { prescriptionId: z.string().min(1), pharmacyId: z.string().min(1) },
      output: refillShape(),
      examples: EXAMPLES.request_refill,
      handler: async (a, c) => refillOf(await c.prescriptions.requestRefill(c.workspaceId, await writerOf(c.callers), a.prescriptionId, a.pharmacyId)),
    })
    .register({
      name: "search_pharmacies",
      title: "Find a pharmacy",
      description: "Find pharmacies by location, with address and opening hours, filtered by insurance plan and by a day they are open. pharmacyId says where request_refill is collected. inNetwork (for the plan named, else the one on the signed-in account) says a refill there is at the plan's copay.",
      schemaOrg: { action: "SearchAction", object: "Pharmacy" },
      nounRationale: "Plural of Pharmacy.",
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: false,
      errors: ["BAD_CURSOR", "UNKNOWN_PLAN"],
      pages: [EVERY_PAGE],
      input: {
        location: z.string().max(120).optional().describe("City, neighbourhood or pharmacy name."),
        insurancePlan: z.string().max(80).optional().describe("Plan name as the site lists it: only pharmacies in its network."),
        dayOfWeek: z.enum(DAYS_OF_WEEK).optional().describe("Only pharmacies open that day."),
        ...commonListShape(),
      },
      output: pharmacyListShape(),
      examples: EXAMPLES.search_pharmacies,
      handler: async ({ limit, cursor, ...a }, c) => {
        const ws = c.workspaceId;
        // A search is anyone's: nobody has no plan on file, and is told of none.
        const plan = await planFor(c, await writerOf(c.callers), a.insurancePlan);
        const place = placeOf(a.location, await c.catalog.pharmacies(ws, {}));
        const inPlace = place.known ? await c.catalog.pharmacies(ws, given({ city: place.city, neighbourhood: place.neighbourhood, planId: plan?.asked ? plan.id : undefined, openOn: a.dayOfWeek ? WEEKDAY_OF[a.dayOfWeek] : undefined })) : [];
        const named = place.named.length > 0 ? inPlace.filter((p) => place.named.some((own) => own.id === p.id)) : inPlace;
        return { ...listed("items", paginate(named.map((p) => pharmacyOf(p, plan?.id)), { limit, cursor })), ...given({ insurancePlan: plan?.name }) };
      },
    });
}
