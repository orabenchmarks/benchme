import { COMMON_TOOLS_CATALOG, NO_PAYMENT_METHOD_CODE, registerCommonKitTools, type CommonKitToolsDeps, type ErrorCodeMap, type Toolset } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/context.js";
import { careCommonPerPageToolset } from "./per-page.js";
import { careCommonTools } from "./tools.js";

/** The toolset's id: its first version follows release 0.1.0 of the catalog. */
export const CARE_COMMON_TOOLSET = "common@1";

/**
 * Calvenor Health's reasons for refusing, each as the standard code a `common` tool answers with. Something the call
 * asked wrongly is INVALID_ARGUMENT, with the argument at fault where one tool alone raises it; something the site
 * does not allow this patient is PERMISSION_DENIED; something that was there and is gone is UNAVAILABLE; something
 * the state of an appointment or a prescription rules out is a CONFLICT; something only the person can settle (a fee
 * to accept, a card) is USER_ACTION_REQUIRED. The site's own reason stays in the answer beside the code (`reason`).
 *
 * A time that is wrong (outside the window, past, no such start) names no argument: booking is given it as a slot,
 * and moving as a start.
 */
export const CARE_ERROR_CODES: ErrorCodeMap = {
  UNKNOWN_SLOT: { code: "NOT_FOUND", field: "slotId" },
  UNKNOWN_PLAN: { code: "NOT_FOUND", field: "insurancePlan" },
  UNKNOWN_PATIENT: { code: "NOT_FOUND", field: "patientId" },
  UNKNOWN_PHARMACY: { code: "NOT_FOUND", field: "pharmacyId" },
  OUTSIDE_BOOKING_WINDOW: { code: "INVALID_ARGUMENT" },
  SLOT_IN_PAST: { code: "INVALID_ARGUMENT" },
  NO_SUCH_SLOT: { code: "INVALID_ARGUMENT" },
  TYPE_NOT_OFFERED: { code: "INVALID_ARGUMENT", field: "slotId" },
  VISIT_TYPE_NOT_ALLOWED: { code: "INVALID_ARGUMENT", field: "slotId" },
  VISIT_TYPE_NOT_OFFERED: { code: "INVALID_ARGUMENT", field: "slotId" },
  NEW_PATIENT_VISIT_REQUIRED: { code: "INVALID_ARGUMENT", field: "slotId" },
  NOT_A_NEW_PATIENT: { code: "INVALID_ARGUMENT", field: "slotId" },
  LOCATION_REQUIRED: { code: "INVALID_ARGUMENT", field: "location" },
  OUTSIDE_SERVICE_REGION: { code: "PERMISSION_DENIED", field: "location" },
  PAEDIATRICS_UNDER_18: { code: "PERMISSION_DENIED" },
  AGE_NOT_SEEN: { code: "PERMISSION_DENIED" },
  NOT_ACCEPTING_NEW_PATIENTS: { code: "PERMISSION_DENIED" },
  REFERRAL_REQUIRED: { code: "PERMISSION_DENIED" },
  REFERRAL_EXPIRED: { code: "PERMISSION_DENIED" },
  SLOT_TAKEN: { code: "UNAVAILABLE" },
  OVERLAPPING_APPOINTMENT: { code: "CONFLICT" },
  SPECIALTY_LIMIT: { code: "CONFLICT" },
  PRICE_CHANGED: { code: "CONFLICT" },
  NOT_BOOKED: { code: "CONFLICT" },
  APPOINTMENT_STARTED: { code: "CONFLICT" },
  TOO_LATE_TO_RESCHEDULE: { code: "PERMISSION_DENIED" },
  SAME_SLOT: { code: "INVALID_ARGUMENT", field: "startTime" },
  FEE_NOT_ACCEPTED: { code: "USER_ACTION_REQUIRED", field: "acceptFee" },
  NO_CARD_ON_FILE: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  CONTROLLED_MEDICATION: { code: "PERMISSION_DENIED" },
  PRESCRIPTION_EXPIRED: { code: "UNAVAILABLE" },
  NO_REFILLS_LEFT: { code: "UNAVAILABLE" },
  REFILL_ALREADY_REQUESTED: { code: "CONFLICT" },
  TOO_EARLY: { code: "CONFLICT" },
  [NO_PAYMENT_METHOD_CODE]: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
};

export type CareCommonToolsetDeps = { kit: CommonKitToolsDeps };

/**
 * Calvenor Health's `common@1` toolset: the health and shared reservation tools of the WebMCP common-tools catalog
 * (./tools.ts), then the kit's account and payment-method tools. Held to the catalog's practices (the
 * `webmcp-common` profile) and answered in its envelope. Every page of the site registers all of it: the same twelve
 * tools wherever an agent is (./per-page.ts is the same set placed page by page).
 */
export function careCommonToolset(d: CareCommonToolsetDeps): Toolset<ToolContext> {
  return {
    id: CARE_COMMON_TOOLSET,
    title: "Common tools",
    summary:
      "Calvenor Health in the tool definitions of the WebMCP common-tools catalog: its health and reservation tools by their catalog names, a search that answers with bookable slots and their price, one consequential call to book, payment by a saved method, and no tool that takes a password or a card. Every page registers all of it.",
    profile: "webmcp-common",
    serving: "envelope",
    basedOn: COMMON_TOOLS_CATALOG,
    errorCodes: CARE_ERROR_CODES,
    tools: registerCommonKitTools(careCommonTools({ kit: d.kit }), d.kit),
  };
}

/**
 * Every toolset Calvenor Health publishes from the catalog, in the order a list shows them: the set every page
 * registers whole, then the same set placed page by page. One place builds both, for the site that serves them and
 * for the catalog files written from them.
 */
export function careCommonToolsets(d: CareCommonToolsetDeps): Toolset<ToolContext>[] {
  const common = careCommonToolset(d);
  return [common, careCommonPerPageToolset(common)];
}

export { CARE_COMMON_PER_PAGE_TOOLSET, CARE_COMMON_PLACEMENT } from "./per-page.js";
