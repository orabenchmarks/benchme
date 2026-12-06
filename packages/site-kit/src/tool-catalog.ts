import { webmcpAnnotations, type WebmcpAnnotations } from "./tool-annotations.js";
import { ToolRegistry, type ToolDef, type ToolEffect, type ToolExample, type ToolHints, type ToolVertical } from "./tool-registry.js";
import { toolInputJsonSchema, toolOutputJsonSchema, type JsonSchemaObject } from "./tool-schema.js";
import type { ErrorCodeMap } from "./toolsets/error-envelope.js";
import { lintToolset, profiles } from "./toolsets/profiles/index.js";
import { NATIVE_TOOLSET, nativeToolset, type Toolset, type ToolsetInfo } from "./toolsets/toolset.js";
import { infoOf } from "./toolsets/toolsets.js";

export { catalogProblems } from "./tool-conventions.js";

/** One tool as a site's catalog publishes it: everything a client is told, and nothing of how it is done. */
export type ToolCatalogEntry = {
  name: string;
  title: string;
  description: string;
  effect: ToolEffect;
  hints: ToolHints;
  /** The hints a page registers the tool with through WebMCP, for a toolset that states all three on every tool. */
  annotations?: WebmcpAnnotations;
  /** Whether the tool acts for a signed-in person; said by the toolsets that say it. */
  requiresAuth?: boolean;
  /** The Schema.org action it performs and the type it acts on, when it says. */
  schemaOrg?: { action: string | null; object: string };
  nounRationale?: string;
  inputSchema: JsonSchemaObject;
  /** The result's schema when the tool declares its shape, else null. */
  outputSchema: JsonSchemaObject | null;
  errors: string[];
  pages: string[];
  /** Calls and their answers, when the tool shows any. */
  examples?: ToolExample[];
};

/**
 * One toolset of one site as a file (docs/toolsets.md): what the set says about itself, then every tool. Written by
 * tools/tool-catalog.mjs: the site's default toolset to compose/specs/tools/<site>.json, every other to
 * compose/specs/toolsets/<toolset>/<site>.json. It is what a reviewer reads to see a definition change, and what one
 * set of definitions for a site is compared with another by.
 */
export type ToolCatalog = { site: string; vertical: ToolVertical; toolset: string } & Omit<ToolsetInfo, "id"> & {
    /** For a set answered in the envelope: the standard code each of the site's reason codes is answered with. */
    errorCodes?: ErrorCodeMap;
    tools: ToolCatalogEntry[];
  };

/**
 * The catalog of one toolset of a site, tools in the order they are registered; a bare registry is the site's own
 * tools, `native@1`. Throws, naming every problem, for a set its own profile finds an error in: a catalog is never
 * written of tools that are not ready to be served.
 */
export function toolCatalog<C>(site: string, source: ToolRegistry<C> | Toolset<C>): ToolCatalog {
  const set = (source instanceof ToolRegistry ? nativeToolset(source) : source) as Toolset<unknown>;
  const errors = lintToolset(set, profiles()).filter((finding) => finding.level === "error");
  const vertical = set.tools.vertical;
  // The site's own tools are "its tools", as the message has always said; another toolset is named.
  const which = set.id === NATIVE_TOOLSET ? "tools" : `${set.id} tools`;
  if (errors.length > 0 || !vertical) throw new Error(`${site}: its ${which} are not ready for a catalog:\n${errors.map((e) => `  ${e.where}: ${e.message}`).join("\n")}`);
  const explicit = set.serving === "envelope";
  const { id, ...info } = infoOf(set);
  return {
    site,
    vertical,
    toolset: id,
    ...info,
    ...(set.errorCodes ? { errorCodes: set.errorCodes } : {}),
    tools: set.tools.list().map((t) => entryOf(t, explicit)),
  };
}

function entryOf(t: ToolDef<unknown>, explicit: boolean): ToolCatalogEntry {
  const annotations = explicit ? webmcpAnnotations(t, true) : undefined;
  return {
    name: t.name,
    title: t.title as string,
    description: t.description,
    effect: t.effect as ToolEffect,
    hints: { readOnly: (t.hints as ToolHints).readOnly, destructive: (t.hints as ToolHints).destructive, idempotent: (t.hints as ToolHints).idempotent },
    ...(annotations ? { annotations } : {}),
    ...(t.requiresAuth !== undefined ? { requiresAuth: t.requiresAuth } : {}),
    ...(t.schemaOrg ? { schemaOrg: { action: t.schemaOrg.action, object: t.schemaOrg.object } } : {}),
    ...(t.nounRationale ? { nounRationale: t.nounRationale } : {}),
    inputSchema: toolInputJsonSchema(t),
    outputSchema: toolOutputJsonSchema(t),
    errors: [...(t.errors ?? [])],
    pages: [...(t.pages ?? [])],
    ...(t.examples?.length ? { examples: t.examples.map((e) => ({ input: e.input, output: e.output })) } : {}),
  };
}

/** A catalog as its file holds it: the same bytes for the same toolset, so `--check` can compare text. */
export const catalogText = (catalog: ToolCatalog): string => `${JSON.stringify(catalog, null, 2)}\n`;
