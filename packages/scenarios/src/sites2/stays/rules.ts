/**
 * Larchmere Stays' rules, as pure functions over its rows: what a night costs, what a stay costs, whether it can be
 * had, what cancelling gives back, what a change costs, and what a search lists. apps/stays calls them inside every
 * write and answers every read with them; the corpus derives its answer keys from the same functions; so the site
 * and the keys cannot disagree. None reads the wall clock: "today" is handed in, and is the world's.
 */
export { STAYS_HORIZON_DAYS, STAYS_MAX_NIGHTS, daysBetween, isWeekendNight, stayNights, staysOverlap } from "./dates.js";
export { averageNightly, eventOn, nightlyRate, noUplift, planOf, planRate, priceStay, promoRefusal, propertyOf, refused, roomOf } from "./pricing.js";
export type { StaysCatalog, StaysGuest, StaysRefusal, StaysRequest, StaysRuled, StaysUplift } from "./pricing.js";
export { datesRefusal, partyRefusal, staysRoomsLeft, stayRefusal, staysInventory } from "./availability.js";
export type { StaysHeld, StaysInventory } from "./availability.js";
export { cancelRefusal, cancellationDeadline, cancellationOutcome, cancellationTerms, changeRefusal, freeToCancel, quoteChange } from "./policies.js";
export type { StaysCancelOutcome, StaysChange, StaysChangeQuote } from "./policies.js";
export { STAYS_SORTS, reviewStats, scoreWord, searchDates, searchProperties } from "./search.js";
export type { StaysOffer, StaysSearch, StaysSort } from "./search.js";
