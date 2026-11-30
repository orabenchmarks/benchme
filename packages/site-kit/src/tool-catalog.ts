import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { TOOL_EFFECTS, missingToolMetadata, type ToolDef, type ToolEffect, type ToolHints, type ToolRegistry, type ToolVertical } from "./tool-registry.js";
import { toolInputJsonSchema, type JsonSchemaObject } from "./tool-schema.js";

/** The set of tool definitions a site ships with: the names and shapes its own code registers. */
export const NATIVE_TOOLSET = "native";

/** One tool as a site's catalog publishes it: everything a client is told, and nothing of how it is done. */
export type ToolCatalogEntry = {
  name: string;
  title: string;
  description: string;
  effect: ToolEffect;
  hints: ToolHints;
  inputSchema: JsonSchemaObject;
  /** The result's schema when the tool declares its shape, else null. */
  outputSchema: JsonSchemaObject | null;
  errors: string[];
  pages: string[];
};

/**
 * A site's tool catalog (docs/scenarios/cuj-v2-design.md, section 7, rule 11): the file another set of definitions
 * for the same site is compared against. Written by tools/tool-catalog.mjs to compose/specs/tools/<site>.json.
 */
export type ToolCatalog = { site: string; vertical: ToolVertical; toolset: string; tools: ToolCatalogEntry[] };

const NAME = /^[a-z][a-z0-9_]{0,39}$/;
const CODE = /^[A-Z][A-Z0-9_]*$/;

/** Every `{"$ref": …}` in a JSON Schema: some agent clients cannot follow one. */
const hasRef = (node: unknown): boolean => {
  if (Array.isArray(node)) return node.some(hasRef);
  if (!node || typeof node !== "object") return false;
  return typeof (node as { $ref?: unknown }).$ref === "string" || Object.values(node).some(hasRef);
};

/**
 * What keeps a registry out of a catalog, tool by tool, in the tool conventions' own terms: metadata that is
 * missing, a name no client would take, an effect that is none of the six, an input that is not strict, carries a
 * "$ref" or has a field that does not say what it is, a read that does not say it only reads, an error code that is
 * not one, or no page to be registered on. Empty for a registry a cuj-v2 site may serve.
 */
export function catalogProblems<C>(registry: ToolRegistry<C>): string[] {
  const problems: string[] = [];
  if (!registry.vertical) problems.push("the registry has no vertical: new ToolRegistry({ vertical })");
  for (const tool of registry.list()) {
    const say = (what: string) => problems.push(`${tool.name}: ${what}`);
    if (!NAME.test(tool.name)) say("its name is not lower-case letters, digits and underscores, 40 characters at most");
    const missing = missingToolMetadata(tool);
    if (missing.length > 0) say(`no ${missing.join(", ")}`);
    if (tool.effect !== undefined && !(TOOL_EFFECTS as readonly string[]).includes(tool.effect)) say(`its effect is ${JSON.stringify(tool.effect)}: one of ${TOOL_EFFECTS.join(", ")}`);
    if (tool.effect === "read" && tool.hints && !tool.hints.readOnly) say("its effect is read, and its hints do not say it only reads");
    if (tool.hints?.readOnly && tool.hints.destructive) say("its hints say it only reads and that it destroys");
    for (const code of tool.errors ?? []) if (!CODE.test(code)) say(`its error ${JSON.stringify(code)} is not a reason code (UPPER_SNAKE)`);
    if (tool.pages !== undefined && tool.pages.length === 0) say("it names no page: [\"*\"] is every page");
    const input = toolInputJsonSchema(tool);
    if (hasRef(input)) say('its input schema carries a "$ref": give each field its own schema instance (a factory)');
    for (const [field, schema] of Object.entries(input.properties)) {
      if (typeof (schema as { description?: unknown }).description !== "string") say(`its input field ${field} is not described`);
    }
    if (tool.output && hasRef(outputSchemaOf(tool))) say('its output schema carries a "$ref"');
  }
  return problems;
}

function outputSchemaOf(def: Pick<ToolDef<unknown>, "output">): JsonSchemaObject | null {
  if (!def.output) return null;
  const { $schema: _drop, ...rest } = zodToJsonSchema(z.object(def.output), { target: "jsonSchema7" }) as Record<string, unknown>;
  return rest as JsonSchemaObject;
}

/**
 * The catalog of a site's registry, tools in the order they are registered. Throws, naming every problem, for a
 * registry that is not one a cuj-v2 site may serve (`catalogProblems`): a catalog is never written of half-described
 * tools.
 */
export function toolCatalog<C>(site: string, registry: ToolRegistry<C>, toolset: string = NATIVE_TOOLSET): ToolCatalog {
  const problems = catalogProblems(registry);
  if (problems.length > 0 || !registry.vertical) throw new Error(`${site}: its tools are not ready for a catalog:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  return {
    site,
    vertical: registry.vertical,
    toolset,
    tools: registry.list().map((t) => ({
      name: t.name,
      title: t.title as string,
      description: t.description,
      effect: t.effect as ToolEffect,
      hints: { readOnly: (t.hints as ToolHints).readOnly, destructive: (t.hints as ToolHints).destructive, idempotent: (t.hints as ToolHints).idempotent },
      inputSchema: toolInputJsonSchema(t),
      outputSchema: outputSchemaOf(t),
      errors: [...(t.errors ?? [])],
      pages: [...(t.pages ?? [])],
    })),
  };
}

/** A catalog as its file holds it: the same bytes for the same registry, so `--check` can compare text. */
export const catalogText = (catalog: ToolCatalog): string => `${JSON.stringify(catalog, null, 2)}\n`;
