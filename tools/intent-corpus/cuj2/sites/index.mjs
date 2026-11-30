/**
 * THE cuj-v2 TEMPLATE MODULES — a registry, one module per site, and one for
 * the journeys that span sites. A site's journeys are written in
 * `./<site>.mjs` (the contract and a worked example: ../README.md) and get
 * into the corpus by ONE entry in the list below, with its import:
 *
 *     import stays from "./stays.mjs";
 *     export const SITE_MODULES = [stays];
 *
 * Append a module LAST. A persona is one journey's on a site, and what a
 * journey writes about is claimed, both in the order the modules are listed:
 * a module placed earlier could take what a later one already had, and move
 * its journeys.
 *
 * Empty until the first site lands: the corpus is then empty, and
 * compose/specs/cuj2-tasks.md shows every cell as 0 of its target.
 */
import market from "./market.mjs";
import air from "./air.mjs";
import tables from "./tables.mjs";
import tickets from "./tickets.mjs";
import stays from "./stays.mjs";
import care from "./care.mjs";
import plan from "./plan.mjs";
import { standInsFor } from "./plan/standins.mjs";

/** The sites' own modules. The plans come last, after a stand-in for each site whose module has not landed yet (./plan/standins.mjs). */
const SITES = [market, air, tables, tickets, stays, care];
export const SITE_MODULES = [...SITES, ...standInsFor(SITES), plan];
