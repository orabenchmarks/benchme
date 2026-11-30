/**
 * The situations Tallowmere Air's rows hold, as pure finder functions: the look-alike trips, the locked ones, the
 * cheapest option that breaks a stated need, the day a route is not flown. Phase C writes the journeys from these,
 * and a test holds each to at least three instances at four seeds, so a template never comes up empty.
 *
 * ./situations/trips.ts: what the personas' histories hold. ./situations/market.ts: what the schedule and the fares hold.
 */
export * from "./situations/trips.js";
export * from "./situations/market.js";
