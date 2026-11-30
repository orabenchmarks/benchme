/**
 * The reason codes the rules refuse with, by what was asked: what a tool publishes as its `errors`. A test holds
 * each list to the rules (every code a rule can give is in the list of what it was asked for).
 */

/** Why a party is not offered a table (`offerFor`). */
export const OFFER_ERRORS = [
  "BAD_REQUEST",
  "BAD_PARTY",
  "IN_THE_PAST",
  "OUTSIDE_BOOKING_WINDOW",
  "RESTAURANT_CLOSED",
  "PARTY_TOO_LARGE",
  "NOT_A_SEATING_TIME",
  "UNKNOWN_MENU",
  "MENU_NOT_SERVED",
  "MENU_PARTY_SIZE",
  "MENU_AREA",
  "NO_SUCH_AREA",
  "AREA_MIN_PARTY",
  "TERRACE_CLOSED",
  "CHILDREN_NOT_SEATED",
  "CHILDREN_TOO_LATE",
  "PARTY_DOES_NOT_FIT",
  "NO_TABLE",
] as const;

/** Why a reservation cannot be changed or cancelled (`standingProblem`, `changeTerms`). */
export const STANDING_ERRORS = ["ALREADY_CANCELLED", "ALREADY_PAST"] as const;
export const CHANGE_ERRORS = [...STANDING_ERRORS, "NO_CHANGE", "CHANGE_WINDOW_CLOSED"] as const;

/** Why a party cannot join a line (`waitlistProblem`): what an offer refuses with, or that there is a table, or that they are in it. */
export const WAITLIST_ERRORS = [...OFFER_ERRORS, "TABLE_AVAILABLE", "ALREADY_WAITING"] as const;

/** Why a private dining request is not taken (`privateDiningProblem`). */
export const PRIVATE_DINING_ERRORS = ["BAD_REQUEST", "BAD_PARTY", "IN_THE_PAST", "OUTSIDE_BOOKING_WINDOW", "RESTAURANT_CLOSED", "NOT_A_SEATING_TIME", "NO_PRIVATE_DINING", "BOOK_ONLINE", "PARTY_TOO_LARGE"] as const;

/** How a declared fault refuses the booking of a held table (`FAULT_RULES`). */
export const COMMIT_FAULT_ERRORS = ["TABLE_GONE", "DEPOSIT_CHANGED", "TRY_AGAIN"] as const;
