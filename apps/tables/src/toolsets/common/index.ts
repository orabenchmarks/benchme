import { COMMON_TOOLS_CATALOG, NO_PAYMENT_METHOD_CODE, registerCommonKitTools, type CommonKitToolsDeps, type ErrorCodeMap, type Toolset } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/context.js";
import { tablesCommonPerPageToolset } from "./per-page.js";
import { tablesCommonTools } from "./tools.js";

/** The toolset's id: its first version follows release 0.1.0 of the catalog. */
export const TABLES_COMMON_TOOLSET = "common@1";

/**
 * Thistlecombe Tables' reasons for refusing, each as the standard code a `common` tool answers with. Something the
 * call asked wrongly is INVALID_ARGUMENT, with the argument at fault; something the restaurant does not allow is
 * PERMISSION_DENIED; something that was there and is gone, or is not there that day, is UNAVAILABLE; something the
 * state of a reservation or a hold rules out is a CONFLICT. The site's own reason stays in the answer beside the code
 * (`reason`). Every reason the site's rules can give is here, the ones no `common` tool meets among them, so none is
 * ever answered as a CONFLICT for want of an entry.
 */
export const TABLES_ERROR_CODES: ErrorCodeMap = {
  // A table that is not offered (tablesRules.OFFER_ERRORS).
  BAD_PARTY: { code: "INVALID_ARGUMENT", field: "partySize" },
  IN_THE_PAST: { code: "INVALID_ARGUMENT", field: "date" },
  OUTSIDE_BOOKING_WINDOW: { code: "INVALID_ARGUMENT", field: "date" },
  RESTAURANT_CLOSED: { code: "UNAVAILABLE", field: "date" },
  PARTY_TOO_LARGE: { code: "PERMISSION_DENIED", field: "partySize" },
  NOT_A_SEATING_TIME: { code: "INVALID_ARGUMENT", field: "time" },
  UNKNOWN_MENU: { code: "NOT_FOUND", field: "slotId" },
  MENU_NOT_SERVED: { code: "INVALID_ARGUMENT", field: "date" },
  MENU_PARTY_SIZE: { code: "INVALID_ARGUMENT", field: "partySize" },
  MENU_AREA: { code: "INVALID_ARGUMENT", field: "seatingType" },
  NO_SUCH_AREA: { code: "INVALID_ARGUMENT", field: "seatingType" },
  AREA_MIN_PARTY: { code: "INVALID_ARGUMENT", field: "partySize" },
  TERRACE_CLOSED: { code: "UNAVAILABLE", field: "seatingType" },
  CHILDREN_NOT_SEATED: { code: "PERMISSION_DENIED", field: "numChildren" },
  CHILDREN_TOO_LATE: { code: "PERMISSION_DENIED", field: "numChildren" },
  PARTY_DOES_NOT_FIT: { code: "INVALID_ARGUMENT", field: "partySize" },
  NO_TABLE: { code: "UNAVAILABLE" },
  UNKNOWN_RESTAURANT: { code: "NOT_FOUND", field: "restaurantId" },
  // A slot as these tools know one (./slot-id.ts).
  UNKNOWN_SLOT: { code: "NOT_FOUND", field: "slotId" },
  SLOT_MISUSED: { code: "INVALID_ARGUMENT", field: "slotId" },
  SLOT_PARTY_SIZE: { code: "INVALID_ARGUMENT", field: "partySize" },
  // A held table, and booking it.
  HOLD_NOT_FOUND: { code: "NOT_FOUND", field: "slotId" },
  HOLD_EXPIRED: { code: "UNAVAILABLE", field: "slotId" },
  HOLD_USED: { code: "CONFLICT", field: "slotId" },
  HOLD_REPLACED: { code: "UNAVAILABLE", field: "slotId" },
  HOLD_IS_A_CHANGE: { code: "INVALID_ARGUMENT", field: "slotId" },
  HOLD_NOT_FOR_RESERVATION: { code: "INVALID_ARGUMENT", field: "slotId" },
  TABLE_GONE: { code: "UNAVAILABLE" },
  DEPOSIT_CHANGED: { code: "CONFLICT" },
  [NO_PAYMENT_METHOD_CODE]: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  // A reservation, changed or cancelled.
  UNKNOWN_RESERVATION: { code: "NOT_FOUND", field: "reservationId" },
  OTHER_RESTAURANT: { code: "INVALID_ARGUMENT", field: "reservationId" },
  ALREADY_CANCELLED: { code: "CONFLICT" },
  ALREADY_PAST: { code: "CONFLICT" },
  NO_CHANGE: { code: "INVALID_ARGUMENT" },
  CHANGE_WINDOW_CLOSED: { code: "PERMISSION_DENIED" },
  // A line, and a private dining request.
  UNKNOWN_WAITLIST_ENTRY: { code: "NOT_FOUND", field: "waitlistEntryId" },
  NOT_WAITING: { code: "CONFLICT" },
  TABLE_AVAILABLE: { code: "CONFLICT" },
  ALREADY_WAITING: { code: "CONFLICT" },
  NO_PRIVATE_DINING: { code: "PERMISSION_DENIED" },
  BOOK_ONLINE: { code: "INVALID_ARGUMENT", field: "partySize" },
};

export type TablesCommonToolsetDeps = { kit: CommonKitToolsDeps };

/**
 * Thistlecombe Tables' `common@1` toolset: the table-reservation tools of the WebMCP common-tools catalog's
 * food-and-dining domain and its shared reservation tools (./tools.ts, ./booking-tools.ts), then the kit's account
 * and payment-method tools. Held to the catalog's practices (the `webmcp-common` profile) and answered in its
 * envelope. Every page of the site registers all of it: the same twelve tools wherever an agent is (./per-page.ts is
 * the same set placed page by page).
 */
export function tablesCommonToolset(d: TablesCommonToolsetDeps): Toolset<ToolContext> {
  return {
    id: TABLES_COMMON_TOOLSET,
    title: "Common tools",
    summary:
      "Thistlecombe Tables in the tool definitions of the WebMCP common-tools catalog: its restaurant and reservation tools by their catalog names, a search that answers with bookable slots, one consequential call to reserve, a deposit or a prepayment paid by a saved method, and no tool that takes a password or a card. Every page registers all of it.",
    profile: "webmcp-common",
    serving: "envelope",
    basedOn: COMMON_TOOLS_CATALOG,
    errorCodes: TABLES_ERROR_CODES,
    tools: registerCommonKitTools(tablesCommonTools({ kit: d.kit }), d.kit),
  };
}

/**
 * Every toolset Thistlecombe Tables publishes from the catalog, in the order a list shows them: the set every page
 * registers whole, then the same set placed page by page. One place builds both, for the site that serves them and
 * for the catalog files written from them.
 */
export function tablesCommonToolsets(d: TablesCommonToolsetDeps): Toolset<ToolContext>[] {
  const common = tablesCommonToolset(d);
  return [common, tablesCommonPerPageToolset(common)];
}

export { TABLES_COMMON_PER_PAGE_TOOLSET, TABLES_COMMON_PLACEMENT } from "./per-page.js";
