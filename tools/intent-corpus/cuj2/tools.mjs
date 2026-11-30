/**
 * What the corpus needs to know of a site's tools: each one's name, what
 * calling it does (`effect`), and, when it can be had, its input schema. A
 * site's template module hands them over in one of two ways:
 *
 *   toolsFromRegistry(registry)   the site's own ToolRegistry, as its app builds it (the registry the site runs,
 *                                 never a copy): every reference call is then parsed against its tool's zod input
 *   toolsFromCatalog(catalog)     the site's tool catalog (compose/specs/tools/<site>.json): names and effects;
 *                                 a call's arguments are then held to the names the tool's schema lists
 *
 * Both give Map<tool name, { effect, input?, properties?, pages }>.
 */
// Not a root dependency: @benchme/site-kit's, hoisted to the root node_modules (as tools/mcp-tool-schemas.mjs reads it).
import { z } from "zod";

const EFFECTS = ["read", "quote", "commit", "change", "undo", "account"];

function checked(site, tools) {
  for (const [name, tool] of tools) if (!EFFECTS.includes(tool.effect)) throw new Error(`${site ?? "a site"}'s tool ${name} says no effect (one of ${EFFECTS.join(", ")}): the corpus cannot tell a read from a write`);
  return tools;
}

export function toolsFromRegistry(registry, { site } = {}) {
  return checked(site, new Map(registry.list().map((t) => [t.name, { effect: t.effect, input: t.input, pages: t.pages ?? ["*"] }])));
}

/** A catalog's JSON schema as a zod shape that knows its field names and which are required, and nothing of their types. */
const looseShape = (schema) => Object.fromEntries(Object.keys(schema?.properties ?? {}).map((key) => [key, (schema.required ?? []).includes(key) ? z.unknown().refine((v) => v !== undefined, "required") : z.unknown().optional()]));

export function toolsFromCatalog(catalog) {
  return checked(catalog.site, new Map(catalog.tools.map((t) => [t.name, { effect: t.effect, input: looseShape(t.inputSchema), pages: t.pages ?? ["*"] }])));
}
