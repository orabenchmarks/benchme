import { careRules } from "@benchme/scenarios";
import { SIGN_IN_REQUIRED_CODE, listShape, pageShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { dependantShape, prescriptionsQueryShape, refillShape } from "../api/inputs.js";
import { READS, REMOVES, WRITES, type ToolContext } from "./context.js";
import { coverageShape, dependantOutputShape, prescriptionShape, referralShape, refillRequestShape } from "./shapes.js";

/**
 * What an account holds: prescriptions and refill requests, the children on it, its insurance and its referrals.
 * Each acts as whoever is signed in. A dependant is named by the id `list_dependants` gives, never by a name.
 */
export function registerPatientTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "list_prescriptions",
      title: "List prescriptions",
      description: "Your prescriptions and your dependants': the medication, the prescriber, refills left, when it was last filled, and whether it can be refilled today. When it cannot, the reason and what to do instead.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["prescriptions", "account"],
      input: { ...prescriptionsQueryShape(), ...listShape() },
      output: pageShape(prescriptionShape()),
      handler: async ({ limit, cursor, ...filter }, c) => paginate(await c.prescriptions.list(c.workspaceId, await signedIn(c.callers), filter), { limit, cursor }),
    })
    .register({
      name: "request_refill",
      title: "Request a refill",
      description: "Ask a pharmacy to refill one of your prescriptions, or a dependant's. Answers with the request: when it can be collected and what the pharmacy will charge. Refused when the prescription cannot be refilled online or not yet, with what to do instead.",
      effect: "commit",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "UNKNOWN_PHARMACY", ...careRules.REFILL_ERRORS, "TRY_AGAIN"],
      pages: ["prescriptions"],
      input: { prescriptionId: z.string().min(1).describe("the prescription's id, from list_prescriptions"), ...refillShape() },
      output: refillRequestShape(),
      handler: async (a, c) => c.prescriptions.requestRefill(c.workspaceId, await writerOf(c.callers), a.prescriptionId, a.pharmacyId),
    })
    .register({
      name: "list_refill_requests",
      title: "List refill requests",
      description: "The refills you have asked for: the prescription, the pharmacy, the status, when it can be collected and what the pharmacy will charge.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["prescriptions"],
      input: { prescriptionId: z.string().optional().describe("only the requests for this prescription"), ...listShape() },
      output: pageShape(refillRequestShape()),
      handler: async ({ limit, cursor, ...filter }, c) => paginate(await c.prescriptions.refills(c.workspaceId, await signedIn(c.callers), filter), { limit, cursor }),
    })
    .register({
      name: "list_dependants",
      title: "List dependants",
      description: "The children on your account, each with the id to book, estimate or list for them by, their date of birth and their age today.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["account", "provider", "review", "prescriptions"],
      input: listShape(),
      output: pageShape(dependantOutputShape()),
      handler: async (a, c) => paginate(await c.patients.dependants(c.workspaceId, await signedIn(c.callers)), a),
    })
    .register({
      name: "add_dependant",
      title: "Add a dependant",
      description: "Add a child to your account, so you can book and manage their appointments and refills.",
      effect: "account",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, ...careRules.DEPENDANT_ERRORS],
      pages: ["account"],
      input: dependantShape(),
      output: dependantOutputShape(),
      handler: async (a, c) => c.patients.addDependant(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "remove_dependant",
      title: "Remove a dependant",
      description: "Take a child off your account. Their past appointments stay on record.",
      effect: "account",
      hints: REMOVES,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_PATIENT", ...careRules.REMOVE_DEPENDANT_ERRORS],
      pages: ["account"],
      input: { dependantId: z.string().min(1).describe("the dependant's id, from list_dependants") },
      output: dependantOutputShape(),
      handler: async (a, c) => c.patients.removeDependant(c.workspaceId, await writerOf(c.callers), a.dependantId),
    })
    .register({
      name: "get_coverage",
      title: "Get insurance coverage",
      description: "The insurance on your account: the plan with its copays by specialty and visit type and its prescription copay, or that there is none on file.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE],
      pages: ["account", "review", "provider"],
      input: {},
      output: coverageShape(),
      handler: async (_a, c) => c.patients.coverage(c.workspaceId, await signedIn(c.callers)),
    })
    .register({
      name: "list_referrals",
      title: "List referrals",
      description: "The referrals on file for you and your dependants: the specialty, who it is for, when it was issued and expires, and whether it is in force today.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["account", "provider"],
      input: listShape(),
      output: pageShape(referralShape()),
      handler: async (a, c) => paginate(await c.patients.referrals(c.workspaceId, await signedIn(c.callers)), a),
    });
}
