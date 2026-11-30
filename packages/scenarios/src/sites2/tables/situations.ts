/**
 * The situations hard journeys are written from, found in the rows: pure functions over what the generator made,
 * each asking the site's own rules, so what one reports is what the site will act out. The corpus tool writes this
 * site's journeys from these (tools/intent-corpus/cuj2/sites/tables.mjs); apps/tables/docs/situations.md shows what
 * they give at seed 4242, focus area by focus area.
 *
 * Every finder gives at least three instances at every seed: the generator plants them (./generate/plants.ts), and
 * a test holds it at seeds 1, 7, 4242 and 99991. None but `lastTables` and `faultSituations` reports a restaurant a
 * declared fault is about.
 *
 * - finding: tempting near misses, loose wishes with several answers, lists longer than a page, parties over the limit
 * - rooms: a table only on the terrace, full evenings, last tables, parties that fit only by combining, under-12s refused
 * - bookings: a change that newly asks a deposit, twins, what cancelling costs, prices, lines, prepaid menus,
 *   declined first cards, the declared faults
 */
export { Scan } from "./situations/scan.js";
export * from "./situations/finding.js";
export * from "./situations/rooms.js";
export * from "./situations/bookings.js";
