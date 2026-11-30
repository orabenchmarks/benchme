/**
 * What the care site (Calvenor Health) gives the rest of the repository: its row types, its generator, and its rules
 * and situation finders, each under one name so nothing of the site's collides with another site's exports:
 *
 *     import { careRules, careSituations, type CareRows } from "@benchme/scenarios";
 *     careRules.bookingProblem(…)
 */
export * from "./types.js";
export { careDependantId } from "./history-book.js";
export { CARE_ROLE_PLAN, careRoleCounts } from "./roles.js";
export { careRows, careSite } from "./generate.js";
export * as careRules from "./rules.js";
export * as careSituations from "./situations.js";
