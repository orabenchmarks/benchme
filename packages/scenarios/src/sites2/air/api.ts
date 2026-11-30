/**
 * Everything of Tallowmere Air that the app, the corpus tool and the tests read, under one name: the package
 * exports it as `air` (`air.searchFlights(rows, …)`, `air.Trip`), because its words (Flight, Trip, searchFlights)
 * are the older flights site's words too, and the package has one namespace.
 */
export * from "./types.js";
export * from "./policy.js";
export * from "./rules.js";
export * from "./situations.js";
export { airRows, type AirSiteRows } from "./generate.js";
export { locator, type SeededCharge } from "./gen/booker.js";
export { ROLE_PLAN } from "./gen/roles.js";
export { PHONE as AIR_PHONE } from "./gen/content.js";
