/**
 * What Thistlecombe Tables gives the rest of the repository. The scenarios package exports every site's names side
 * by side, so the site's own are kept under three: its generator, its rows' type, and three namespaces.
 *
 *     import { tablesRules, tablesSituations, type TablesTypes } from "@benchme/scenarios";
 *     const day = tablesRules.findTables(restaurant, query, state);
 *     const restaurant: TablesTypes.Restaurant = rows.restaurants[0];
 */
export { tablesRows, tablesSite } from "./generate.js";
export type { TablesRows } from "./types.js";
export * as tablesRules from "./rules.js";
export * as tablesSituations from "./situations.js";
export * as TablesTypes from "./types.js";
export { ROLE_COUNTS as TABLES_ROLE_COUNTS } from "./generate/roles.js";
