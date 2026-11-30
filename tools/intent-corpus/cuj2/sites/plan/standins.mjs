/**
 * STAND-INS, until a site's own template module lands: for each site whose module is not listed yet, a module with
 * the site's tools and no journeys, so that the plans that name the site can be built (../../README.md: every site a
 * plan names must have its module listed). A stand-in claims no persona and writes nothing about anything.
 *
 * When a site's module lands (its branch adds `./<site>.mjs` to ../index.mjs), its stand-in is dropped here: the
 * list below names only the sites still waiting for theirs, and a site listed twice refuses the corpus.
 */
import { toolCatalog as careCatalog } from "../../../../../apps/care/dist/mcp/tools.js";
import { toolCatalog as staysCatalog } from "../../../../../apps/stays/dist/mcp/tools.js";
import { toolCatalog as tablesCatalog } from "../../../../../apps/tables/dist/mcp/tools.js";
import { toolCatalog as ticketsCatalog } from "../../../../../apps/tickets/dist/mcp/tools.js";
import { defineSite, toolsFromRegistry } from "../../kit.mjs";

const standIn = (site, catalog) => defineSite({ id: site, site, tools: toolsFromRegistry(catalog(), { site }), templates: [] });

export const STAND_INS = [standIn("stays", staysCatalog), standIn("tables", tablesCatalog), standIn("tickets", ticketsCatalog), standIn("care", careCatalog)];
