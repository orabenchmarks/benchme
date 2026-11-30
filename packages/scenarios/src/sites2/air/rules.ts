/**
 * Tallowmere Air's rules, as pure functions over its rows (./types.ts) and the scenario's clock, which the rows
 * carry. apps/air answers every search with them and holds every quote, booking, change and cancellation to them;
 * the corpus tool derives its answer keys from them; so the site and the keys cannot disagree about what a trip
 * costs or what may be done to it. Nothing here reads the wall clock or draws a random number.
 *
 * One file per part of the rules, under ./rules/; this is the way in.
 */
export * from "./rules/clock.js";
export * from "./rules/index-of.js";
export * from "./rules/inventory.js";
export * from "./rules/itineraries.js";
export * from "./rules/families.js";
export * from "./rules/passengers.js";
export * from "./rules/pricing.js";
export * from "./rules/seats.js";
export * from "./rules/extras.js";
export * from "./rules/status.js";
export * from "./rules/search.js";
export * from "./rules/quote.js";
export * from "./rules/cancel.js";
export * from "./rules/change.js";
export * from "./rules/trip.js";
