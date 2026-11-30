import { airSite } from "./air/generate.js";
import { careSite } from "./care/generate.js";
import { marketSite } from "./market/generate.js";
import type { RowsOf } from "./registry.js";
import { staysSite } from "./stays/generate.js";
import { tablesSite } from "./tables/generate.js";
import { ticketsSite } from "./tickets/generate.js";

export { SiteGenerators, siteGenerator, type RowsOf, type SiteContext, type SiteGenerator } from "./registry.js";

/**
 * The cuj-v2 sites that generate rows. A site is added here and nowhere else:
 * its own file exports its generator (`sites2/<site>/generate.ts`, see
 * `siteGenerator`), and ONE entry in this list (with its import) puts its
 * rows in the scenario, typed, under its site id:
 *
 *     import { staysSite } from "./stays/generate.js";
 *     export const SITE_GENERATORS = [staysSite] as const;
 *
 * A site with no generator here yet has no rows: the scenario generates its
 * world, its personas and the registered sites all the same.
 *
 * What a site's app and the corpus need of it (its row types, its rules) is
 * exported from here too, one line per site, and reaches the package's own
 * exports from here:
 *
 *     export * from "./stays/index.js";
 *
 * So a site's builder edits this file and no other outside the site's own
 * directory.
 */
export const SITE_GENERATORS = [marketSite, airSite, staysSite, tablesSite, careSite, ticketsSite] as const;

export * from "./market/index.js";
export * from "./air/index.js";
export * from "./stays/index.js";
export * from "./tables/index.js";
export * from "./care/index.js";
export * from "./tickets/index.js";

/** The rows of every registered site, by site id: `{ stays: StaysRows, … }`, read off the list. */
export type Sites2Rows = RowsOf<typeof SITE_GENERATORS>;
