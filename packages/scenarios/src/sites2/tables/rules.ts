/**
 * Thistlecombe Tables' rules, as pure functions over its rows (./types.ts). The app (apps/tables) answers every read
 * and decides every write with them, inside its transactions; the corpus derives its keys from them; so the site and
 * the keys cannot disagree about what is free, what a deposit is, or what cancelling costs.
 *
 * They read the scenario's clock (`TABLES_CLOCK`), never the wall clock: "inside the cancellation window" means the
 * same thing in every workspace, forever. One rule per file under ./rules/:
 *
 * - clock: dates, times, the booking window
 * - hours: opening hours, the closing day, dated closures, seating times
 * - seating: areas, how long a table is a party's, what is free, pushing tables together
 * - deposits: the deposit triggers, a set menu's prepayment, the service charge
 * - offer: what the site offers for a request, or why it offers nothing
 * - slots: a restaurant's day for a party
 * - cancellation: the window, what cancelling gives back, the terms of a change
 * - waitlist: the line for a full slot; private dining requests
 * - search: finding restaurants
 * - faults: what each kind of declared fault does
 * - content: the house rules in the restaurant's own words
 * - views: the shapes every door answers with
 * - codes: the reason codes each kind of request can be refused with
 */
export * from "./rules/clock.js";
export * from "./rules/hours.js";
export * from "./rules/seating.js";
export * from "./rules/deposits.js";
export * from "./rules/offer.js";
export * from "./rules/slots.js";
export * from "./rules/cancellation.js";
export * from "./rules/waitlist.js";
export * from "./rules/search.js";
export * from "./rules/faults.js";
export * from "./rules/content.js";
export * from "./rules/views.js";
export * from "./rules/codes.js";
