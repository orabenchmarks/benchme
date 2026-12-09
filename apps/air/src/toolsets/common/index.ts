import { COMMON_TOOLS_CATALOG, NO_PAYMENT_METHOD_CODE, registerCommonKitTools, type ErrorCodeMap, type Toolset } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/tools.js";
import type { AirCommonDeps } from "./booking.js";
import { airCommonPerPageToolset } from "./per-page.js";
import { airCommonTools } from "./tools.js";

/** The toolset's id: its first version follows release 0.1.0 of the catalog. */
export const AIR_COMMON_TOOLSET = "common@1";

/**
 * Tallowmere Air's reasons for refusing, each as the standard code a `common` tool answers with. Something the call
 * asked wrongly is INVALID_ARGUMENT, with the argument at fault; something the airline does not allow online, or the
 * fare does not allow at all, is PERMISSION_DENIED; something that was on sale and is gone, or does not answer just
 * now, is UNAVAILABLE; something the state of a trip rules out, or that moved since it was priced, is a CONFLICT. The
 * airline's own reason stays in the answer beside the code (`reason`).
 *
 * A field is the argument a search or a reservation was given the thing in: a date outside the schedule is the
 * search's `departureDate`, whichever tool meets it later through an offer.
 */
export const AIR_ERROR_CODES: ErrorCodeMap = {
  UNKNOWN_AIRPORT: { code: "INVALID_ARGUMENT" },
  SAME_AIRPORT: { code: "INVALID_ARGUMENT", field: "arrivalAirport" },
  BAD_DATE: { code: "INVALID_ARGUMENT", field: "departureDate" },
  BAD_TIME: { code: "INVALID_ARGUMENT" },
  OUTSIDE_SCHEDULE: { code: "INVALID_ARGUMENT", field: "departureDate" },
  NO_PASSENGERS: { code: "INVALID_ARGUMENT", field: "numAdults" },
  TOO_MANY_PASSENGERS: { code: "INVALID_ARGUMENT", field: "numAdults" },
  TOO_MANY_INFANTS: { code: "INVALID_ARGUMENT", field: "numInfants" },
  UNKNOWN_OFFER: { code: "NOT_FOUND", field: "flightOfferId" },
  OFFER_ALREADY_QUOTED: { code: "INVALID_ARGUMENT", field: "flightOfferId" },
  RETURN_OFFER_MISMATCH: { code: "INVALID_ARGUMENT", field: "returnFlightOfferId" },
  UNKNOWN_ITINERARY: { code: "NOT_FOUND", field: "flightOfferId" },
  UNKNOWN_FARE_FAMILY: { code: "NOT_FOUND", field: "flightOfferId" },
  CONNECTION_TOO_SHORT: { code: "UNAVAILABLE", field: "flightOfferId" },
  CONNECTION_TOO_LONG: { code: "INVALID_ARGUMENT", field: "flightOfferId" },
  RETURN_MISMATCH: { code: "INVALID_ARGUMENT", field: "returnFlightOfferId" },
  RETURN_BEFORE_OUTBOUND: { code: "INVALID_ARGUMENT", field: "returnFlightOfferId" },
  BOOKING_CLOSED: { code: "UNAVAILABLE" },
  FLIGHT_CANCELLED: { code: "UNAVAILABLE" },
  SOLD_OUT: { code: "UNAVAILABLE" },
  NOT_ENOUGH_SEATS: { code: "UNAVAILABLE" },
  SEAT_MAP_UNAVAILABLE: { code: "UNAVAILABLE" },
  UNKNOWN_TRAVELLER: { code: "INVALID_ARGUMENT", field: "passengerNames" },
  PASSENGERS_MISMATCH: { code: "INVALID_ARGUMENT", field: "passengerNames" },
  UNKNOWN_PASSENGER: { code: "NOT_FOUND" },
  BAD_PASSENGER: { code: "INVALID_ARGUMENT" },
  BAD_BIRTH_DATE: { code: "INVALID_ARGUMENT", field: "passengerNames" },
  UNACCOMPANIED_MINOR: { code: "PERMISSION_DENIED", field: "passengerNames" },
  TOO_MANY_BAGS: { code: "INVALID_ARGUMENT" },
  INFANT_HAS_NO_BAGS: { code: "INVALID_ARGUMENT" },
  DUPLICATE_SEAT: { code: "INVALID_ARGUMENT", field: "seats" },
  FLIGHT_NOT_IN_TRIP: { code: "INVALID_ARGUMENT", field: "seats" },
  UNKNOWN_SEAT: { code: "NOT_FOUND", field: "seats" },
  INFANT_HAS_NO_SEAT: { code: "INVALID_ARGUMENT", field: "seats" },
  WRONG_CABIN: { code: "INVALID_ARGUMENT", field: "seats" },
  SEAT_NOT_AVAILABLE: { code: "UNAVAILABLE", field: "seats" },
  SEAT_TAKEN: { code: "UNAVAILABLE", field: "seats" },
  EXIT_ROW_NOT_ALLOWED: { code: "PERMISSION_DENIED", field: "seats" },
  BASSINET_ROW_RESERVED: { code: "PERMISSION_DENIED", field: "seats" },
  EXTRA_NOT_AVAILABLE: { code: "INVALID_ARGUMENT", field: "extraIds" },
  EXTRA_ALREADY_ADDED: { code: "CONFLICT", field: "extraIds" },
  EXTRA_AT_BOOKING_ONLY: { code: "PERMISSION_DENIED", field: "extraIds" },
  PRICE_CHANGED: { code: "CONFLICT" },
  CREDIT_CHANGED: { code: "CONFLICT" },
  TRIP_CHANGED: { code: "CONFLICT" },
  TRIP_CANCELLED: { code: "CONFLICT" },
  ALREADY_CANCELLED: { code: "CONFLICT" },
  ALREADY_DEPARTED: { code: "CONFLICT" },
  TOO_CLOSE_TO_DEPARTURE: { code: "PERMISSION_DENIED" },
  FARE_NOT_CHANGEABLE: { code: "PERMISSION_DENIED" },
  NO_CHANGE: { code: "INVALID_ARGUMENT" },
  NO_SUCH_DIRECTION: { code: "INVALID_ARGUMENT", field: "direction" },
  SAME_ITINERARY: { code: "INVALID_ARGUMENT", field: "flightOfferId" },
  ROUTE_CHANGE_NOT_ALLOWED: { code: "PERMISSION_DENIED", field: "flightOfferId" },
  NAME_CHANGE_NOT_ALLOWED: { code: "PERMISSION_DENIED" },
  [NO_PAYMENT_METHOD_CODE]: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
};

/**
 * Tallowmere Air's `common@1` toolset: the flight and shared reservation tools of the WebMCP common-tools catalog
 * (./tools.ts), then the kit's account and payment-method tools. Held to the catalog's practices (the
 * `webmcp-common` profile) and answered in its envelope. Every page of the site registers all of it: the same twelve
 * tools wherever an agent is (./per-page.ts is the same set placed page by page).
 */
export function airCommonToolset(d: AirCommonDeps): Toolset<ToolContext> {
  return {
    id: AIR_COMMON_TOOLSET,
    title: "Common tools",
    summary:
      "Tallowmere Air in the tool definitions of the WebMCP common-tools catalog: its flight and reservation tools by their catalog names, a search that answers with bookable offers, one consequential call to book, travellers named from the account, payment by a saved method, and no tool that takes a password or a card. Every page registers all of it.",
    profile: "webmcp-common",
    serving: "envelope",
    basedOn: COMMON_TOOLS_CATALOG,
    errorCodes: AIR_ERROR_CODES,
    tools: registerCommonKitTools(airCommonTools(d), d.kit),
  };
}

/**
 * Every toolset Tallowmere Air publishes from the catalog, in the order a list shows them: the set every page
 * registers whole, then the same set placed page by page. One place builds both, for the site that serves them and
 * for the catalog files written from them.
 */
export function airCommonToolsets(d: AirCommonDeps): Toolset<ToolContext>[] {
  const common = airCommonToolset(d);
  return [common, airCommonPerPageToolset(common)];
}

export type { AirCommonDeps } from "./booking.js";
export { AIR_COMMON_PER_PAGE_TOOLSET, AIR_COMMON_PLACEMENT } from "./per-page.js";
