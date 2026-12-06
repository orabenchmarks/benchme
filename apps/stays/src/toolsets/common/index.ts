import { COMMON_TOOLS_CATALOG, NO_PAYMENT_METHOD_CODE, registerCommonKitTools, type CommonKitToolsDeps, type ErrorCodeMap, type Toolset } from "@benchme/site-kit";
import type { StayOps } from "../../api/ops.js";
import type { ToolContext } from "../../mcp/tools.js";
import { stayCommonPerPageToolset } from "./per-page.js";
import { stayCommonTools } from "./tools.js";

/** The toolset's id: its first version follows release 0.1.0 of the catalog. */
export const STAYS_COMMON_TOOLSET = "common@1";

/**
 * Larchmere Stays' reasons for refusing, each as the standard code a `common` tool answers with. Something the call
 * asked wrongly is INVALID_ARGUMENT, with the argument at fault; something the place does not allow is
 * PERMISSION_DENIED; something that was there and is gone is UNAVAILABLE; something the state of a reservation rules
 * out is a CONFLICT. The site's own reason stays in the answer beside the code (`reason`).
 */
export const STAYS_ERROR_CODES: ErrorCodeMap = {
  BAD_DATES: { code: "INVALID_ARGUMENT", field: "checkinTime" },
  PAST_DATE: { code: "INVALID_ARGUMENT", field: "checkinTime" },
  TOO_FAR_AHEAD: { code: "INVALID_ARGUMENT", field: "checkinTime" },
  STAY_TOO_LONG: { code: "INVALID_ARGUMENT", field: "checkoutTime" },
  MIN_STAY: { code: "INVALID_ARGUMENT", field: "checkoutTime" },
  BAD_PARTY: { code: "INVALID_ARGUMENT", field: "numAdults" },
  TOO_MANY_GUESTS: { code: "INVALID_ARGUMENT", field: "numAdults" },
  TOO_MANY_PETS: { code: "INVALID_ARGUMENT", field: "numPets" },
  CHILDREN_NOT_ALLOWED: { code: "PERMISSION_DENIED", field: "numChildren" },
  PETS_NOT_ALLOWED: { code: "PERMISSION_DENIED", field: "numPets" },
  UNKNOWN_STAY: { code: "NOT_FOUND", field: "lodgingId" },
  UNKNOWN_ROOM: { code: "NOT_FOUND", field: "accommodationId" },
  UNKNOWN_RATE_PLAN: { code: "NOT_FOUND", field: "offerId" },
  UNKNOWN_OFFER: { code: "NOT_FOUND", field: "offerId" },
  OFFER_ALREADY_QUOTED: { code: "INVALID_ARGUMENT", field: "offerId" },
  SOLD_OUT: { code: "UNAVAILABLE" },
  EXTRA_NOT_OFFERED: { code: "INVALID_ARGUMENT", field: "extraIds" },
  PROMO_UNKNOWN: { code: "INVALID_ARGUMENT", field: "promoCode" },
  PROMO_EXPIRED: { code: "INVALID_ARGUMENT", field: "promoCode" },
  PROMO_NOT_APPLICABLE: { code: "INVALID_ARGUMENT", field: "promoCode" },
  PRICE_CHANGED: { code: "CONFLICT" },
  NOT_CHANGEABLE: { code: "PERMISSION_DENIED" },
  CHANGE_NOT_ALLOWED: { code: "PERMISSION_DENIED" },
  STAY_STARTED: { code: "CONFLICT" },
  NO_CHANGE: { code: "INVALID_ARGUMENT" },
  ALREADY_CANCELLED: { code: "CONFLICT" },
  FORBIDDEN: { code: "PERMISSION_DENIED" },
  [NO_PAYMENT_METHOD_CODE]: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
};

export type StayCommonToolsetDeps = { ops: StayOps; kit: CommonKitToolsDeps };

/**
 * Larchmere Stays' `common@1` toolset: the lodging and shared reservation tools of the WebMCP common-tools catalog
 * (./tools.ts), then the kit's account and payment-method tools. Held to the catalog's practices (the
 * `webmcp-common` profile) and answered in its envelope. Every page of the site registers all of it: the same twelve
 * tools wherever an agent is (./per-page.ts is the same set placed page by page).
 */
export function stayCommonToolset(d: StayCommonToolsetDeps): Toolset<ToolContext> {
  return {
    id: STAYS_COMMON_TOOLSET,
    title: "Common tools",
    summary:
      "Larchmere Stays in the tool definitions of the WebMCP common-tools catalog: its lodging and reservation tools by their catalog names, a search that answers with bookable offers, one consequential call to reserve, payment by a saved method, and no tool that takes a password or a card. Every page registers all of it.",
    profile: "webmcp-common",
    serving: "envelope",
    basedOn: COMMON_TOOLS_CATALOG,
    errorCodes: STAYS_ERROR_CODES,
    tools: registerCommonKitTools(stayCommonTools({ ops: d.ops, kit: d.kit }), d.kit),
  };
}

/**
 * Every toolset Larchmere Stays publishes from the catalog, in the order a list shows them: the set every page
 * registers whole, then the same set placed page by page. One place builds both, for the site that serves them and
 * for the catalog files written from them.
 */
export function stayCommonToolsets(d: StayCommonToolsetDeps): Toolset<ToolContext>[] {
  const common = stayCommonToolset(d);
  return [common, stayCommonPerPageToolset(common)];
}

export { STAYS_COMMON_PER_PAGE_TOOLSET, STAYS_COMMON_PLACEMENT } from "./per-page.js";
