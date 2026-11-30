/**
 * STAND-INS, until a site's own template module lands: for each site of the scenario whose module is not listed, a
 * module with the site's tools and no journeys, so that the plans that name the site can be built (../../README.md:
 * every site a plan names must have its module listed). A stand-in claims no persona and writes nothing about
 * anything.
 *
 * `standInsFor(listed)` gives one for every site the listed modules leave out, and none once a site's own module is
 * listed: ../index.mjs lists the sites' modules, then these, then the plans.
 */
import { toolCatalog as airCatalog } from "../../../../../apps/air/dist/mcp/tools.js";
import { toolCatalog as careCatalog } from "../../../../../apps/care/dist/mcp/tools.js";
import { toolCatalog as marketCatalog } from "../../../../../apps/market/dist/mcp/tools.js";
import { toolCatalog as staysCatalog } from "../../../../../apps/stays/dist/mcp/tools.js";
import { toolCatalog as tablesCatalog } from "../../../../../apps/tables/dist/mcp/tools.js";
import { toolCatalog as ticketsCatalog } from "../../../../../apps/tickets/dist/mcp/tools.js";
import { defineSite, toolsFromRegistry } from "../../kit.mjs";

const CATALOGS = { market: marketCatalog, air: airCatalog, stays: staysCatalog, tables: tablesCatalog, tickets: ticketsCatalog, care: careCatalog };

const standIn = (site) => defineSite({ id: site, site, tools: toolsFromRegistry(CATALOGS[site](), { site }), templates: [] });

/** A stand-in for each site of the scenario that none of `listed` is the module of. */
export const standInsFor = (listed) => Object.keys(CATALOGS).filter((site) => !listed.some((m) => m.site === site)).map(standIn);
