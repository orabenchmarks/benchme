import { COMMON_TOOLS_CATALOG, NO_PAYMENT_METHOD_CODE, registerCommonKitTools, type CommonKitToolsDeps, type ErrorCodeMap, type Toolset } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/tools.js";
import { ticketsCommonPerPageToolset } from "./per-page.js";
import { ticketsCommonTools } from "./tools.js";

/** The toolset's id: its first version follows release 0.1.0 of the catalog. */
export const TICKETS_COMMON_TOOLSET = "common@1";

const invalid = (field?: string) => ({ code: "INVALID_ARGUMENT" as const, ...(field ? { field } : {}) });
const denied = (field?: string) => ({ code: "PERMISSION_DENIED" as const, ...(field ? { field } : {}) });
const gone = (field?: string) => ({ code: "UNAVAILABLE" as const, ...(field ? { field } : {}) });

/**
 * Orrowen's reasons for refusing, each as the standard code a `common` tool answers with. Something the call asked
 * wrongly is INVALID_ARGUMENT, with the argument at fault; something the site's seating, age or exchange rules do
 * not allow is PERMISSION_DENIED; places that are taken, a showing that is off and a hold that ran out are
 * UNAVAILABLE; something the state of an order rules out is a CONFLICT. The site's own reason stays in the answer
 * beside the code (`reason`).
 */
export const TICKETS_ERROR_CODES: ErrorCodeMap = {
  UNKNOWN_OFFER: { code: "NOT_FOUND", field: "offerId" },
  OFFER_ALREADY_HELD: invalid("offerId"),
  ORDER_NOT_FOUND: { code: "NOT_FOUND", field: "reservationId" },
  SHOWING_CANCELLED: gone(),
  SHOWING_STARTED: gone(),
  BAD_SELECTION: invalid(),
  FLEX_NOT_OFFERED: invalid("fare"),
  EXTRA_NOT_OFFERED: invalid("extras"),
  EXTRA_TWICE: invalid("extras"),
  NO_TICKETS: invalid("ticketTypes"),
  TOO_MANY_TICKETS: invalid("ticketTypes"),
  TICKET_TYPE_NOT_SOLD: invalid("ticketTypes"),
  FAMILY_BUNDLE_OF_FOUR: invalid("ticketTypes"),
  AGE_RESTRICTED: denied("ticketTypes"),
  ADULT_REQUIRED: denied("ticketTypes"),
  NO_SEATS: invalid("seats"),
  UNKNOWN_SEAT: { code: "NOT_FOUND", field: "seats" },
  DUPLICATE_SEAT: invalid("seats"),
  NAME_THE_SEATS: invalid("seats"),
  SEAT_NOT_FOR_SALE: denied("seats"),
  RECLINER_PAIR: denied("seats"),
  WHEELCHAIR_SPACE: denied("seats"),
  COMPANION_SEAT: denied("seats"),
  SINGLE_SEAT_GAP: denied("seats"),
  SEAT_TAKEN: gone("seats"),
  SEATS_TAKEN: gone(),
  UNKNOWN_TIER: { code: "NOT_FOUND", field: "offerId" },
  SOLD_OUT: gone(),
  NOT_ENOUGH_SEATS: gone(),
  CANNOT_SEAT_TOGETHER: gone(),
  NO_WHEELCHAIR_SPACE: gone("wheelchairUsers"),
  HOLD_NOT_FOUND: { code: "NOT_FOUND", field: "offerId" },
  HOLD_EXPIRED: gone("offerId"),
  HOLD_RELEASED: gone("offerId"),
  HOLD_USED: { code: "CONFLICT", field: "offerId" },
  HOLD_IS_FOR_EXCHANGE: invalid("offerId"),
  HOLD_NOT_FOR_ORDER: invalid("offerId"),
  PRICE_CHANGED: { code: "CONFLICT" },
  ORDER_REFUNDED: { code: "CONFLICT" },
  EXCHANGE_WINDOW_CLOSED: { code: "CONFLICT" },
  EXCHANGE_SAME_EVENT_ONLY: denied("offerId"),
  EXCHANGE_PARTY_SIZE: invalid("ticketTypes"),
  ALREADY_REFUNDED: { code: "CONFLICT" },
  EVENT_PASSED: { code: "CONFLICT" },
  REFUND_WINDOW_CLOSED: { code: "CONFLICT" },
  NOT_REFUNDABLE: denied(),
  [NO_PAYMENT_METHOD_CODE]: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
};

export type TicketsCommonToolsetDeps = { kit: CommonKitToolsDeps };

/**
 * Orrowen's `common@1` toolset: the event and ticket tools of the WebMCP common-tools catalog and its shared
 * reservation tools (./tools.ts), then the kit's account and payment-method tools. Held to the catalog's practices
 * (the `webmcp-common` profile) and answered in its envelope. Every page of the site registers all of it: the same
 * twelve tools wherever an agent is (./per-page.ts is the same set placed page by page).
 */
export function ticketsCommonToolset(d: TicketsCommonToolsetDeps): Toolset<ToolContext> {
  return {
    id: TICKETS_COMMON_TOOLSET,
    title: "Common tools",
    summary:
      "Orrowen in the tool definitions of the WebMCP common-tools catalog: its event, ticket and reservation tools by their catalog names, a search of showings that answers with bookable offers, one consequential call to buy, payment by a saved method, and no tool that takes a password or a card. Every page registers all of it.",
    profile: "webmcp-common",
    serving: "envelope",
    basedOn: COMMON_TOOLS_CATALOG,
    errorCodes: TICKETS_ERROR_CODES,
    tools: registerCommonKitTools(ticketsCommonTools({ kit: d.kit }), d.kit),
  };
}

/**
 * Every toolset Orrowen publishes from the catalog, in the order a list shows them: the set every page registers
 * whole, then the same set placed page by page. One place builds both, for the site that serves them and for the
 * catalog files written from them.
 */
export function ticketsCommonToolsets(d: TicketsCommonToolsetDeps): Toolset<ToolContext>[] {
  const common = ticketsCommonToolset(d);
  return [common, ticketsCommonPerPageToolset(common)];
}

export { TICKETS_COMMON_PER_PAGE_TOOLSET, TICKETS_COMMON_PLACEMENT } from "./per-page.js";
