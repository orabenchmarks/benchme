import { isToolsetId } from "@benchme/core";
import { z } from "zod";
import { ToolRegistry, type ToolDef } from "../tool-registry.js";
import type { Toolset } from "./toolset.js";

/**
 * A toolset written as a file: another toolset of the same site (`from`) with its words changed. For each tool of
 * `from` the file may give a new name, title, description, Schema.org mapping and pages, rename or re-describe its
 * arguments, or leave the tool out; a tool it does not mention is kept as it is (`others: "keep"`, the default) or
 * left out (`others: "drop"`).
 *
 * What a file can change is what an agent READS. What a tool DOES is the site's code and stays as it is: its
 * handler, its effect and hints, what it answers with, the reasons it refuses for. So a new wording, a new naming
 * scheme, a smaller set or a different placement on the pages is a file, and needs no build; a tool that takes or
 * answers something else is code (a toolset a site registers itself).
 *
 * ```json
 * { "toolset": "plain-words@1", "site": "stays", "from": "native@1",
 *   "title": "Plain words", "summary": "The native tools with shorter descriptions.",
 *   "tools": {
 *     "search_stays": { "name": "search_lodging", "description": "…", "params": { "city": { "name": "location" } } },
 *     "whoami": false } }
 * ```
 */
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

const toolChange = z
  .object({
    name: z.string().regex(TOOL_NAME, "letters, digits, _ . - (128 at most): what a browser's WebMCP registry takes").optional(),
    title: z.string().min(1).max(120).optional(),
    description: z.string().min(1).max(2000).optional(),
    pages: z.array(z.string().min(1).max(60)).min(1).max(40).optional(),
    schemaOrg: z.object({ action: z.string().min(1).nullable(), object: z.string().min(1) }).strict().optional(),
    params: z.record(z.object({ name: z.string().regex(PARAM_NAME).optional(), description: z.string().min(1).max(600).optional() }).strict()).optional(),
  })
  .strict();

export const toolsetOverlaySchema = z
  .object({
    toolset: z.string().refine(isToolsetId, "a toolset id: <name>@<version>"),
    site: z.string().regex(/^[a-z][a-z0-9-]*$/),
    from: z.string().refine(isToolsetId, "the id of the toolset this one changes: <name>@<version>"),
    title: z.string().min(1).max(120),
    summary: z.string().min(1).max(600),
    /** The rules the new set is held to; left out, the rules of `from`. */
    profile: z.string().min(1).max(60).optional(),
    others: z.enum(["keep", "drop"]).default("keep"),
    tools: z.record(z.union([z.literal(false), toolChange])).default({}),
  })
  .strict();
export type ToolsetOverlay = z.infer<typeof toolsetOverlaySchema>;
type ToolChange = z.infer<typeof toolChange>;

export class OverlayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OverlayError";
  }
}

/** One tool of `from` with a file's changes: the same handler behind another name and other words. */
function changed<C>(base: ToolDef<C>, change: ToolChange, where: string): ToolDef<C> {
  const unknown = Object.keys(change.params ?? {}).filter((param) => !(param in base.input));
  if (unknown.length > 0) throw new OverlayError(`${where}: ${base.name} takes no ${unknown.join(", ")} (its arguments: ${Object.keys(base.input).join(", ") || "none"})`);
  const input: z.ZodRawShape = {};
  /** An argument's new name → the name the handler knows it by. */
  const original = new Map<string, string>();
  for (const [param, schema] of Object.entries(base.input)) {
    const to = change.params?.[param];
    const name = to?.name ?? param;
    if (name in input) throw new OverlayError(`${where}: two arguments of ${base.name} would be named ${name}`);
    input[name] = to?.description !== undefined ? schema.describe(to.description) : schema;
    if (name !== param) original.set(name, param);
  }
  const renamed = new Map([...original].map(([to, from]) => [from, to]));
  const rekey = (args: Readonly<Record<string, unknown>>, names: ReadonlyMap<string, string>) => Object.fromEntries(Object.entries(args).map(([key, value]) => [names.get(key) ?? key, value]));
  return {
    ...base,
    name: change.name ?? base.name,
    ...(change.title !== undefined ? { title: change.title } : {}),
    description: change.description ?? base.description,
    ...(change.pages !== undefined ? { pages: change.pages } : {}),
    ...(change.schemaOrg !== undefined ? { schemaOrg: change.schemaOrg } : {}),
    input,
    handler: original.size === 0 ? base.handler : (args, ctx) => base.handler(rekey(args as Record<string, unknown>, original) as never, ctx),
    ...(base.examples ? { examples: base.examples.map((example) => ({ input: rekey(example.input, renamed), output: example.output })) } : {}),
  };
}

/**
 * The toolset a file describes, made from the one it names. Throws OverlayError, in words that say what to change,
 * for a tool `from` does not have, an argument a tool does not take, or two tools left with one name.
 */
export function overlaidToolset<C>(from: Toolset<C>, overlay: ToolsetOverlay): Toolset<C> {
  const where = `toolset ${overlay.toolset} for ${overlay.site}`;
  if (overlay.from !== from.id) throw new OverlayError(`${where}: it is made from ${overlay.from}, not ${from.id}`);
  const base = from.tools.list();
  const missing = Object.keys(overlay.tools).filter((name) => !base.some((tool) => tool.name === name));
  if (missing.length > 0) throw new OverlayError(`${where}: ${from.id} has no tool ${missing.join(", ")} (its tools: ${base.map((tool) => tool.name).join(", ")})`);
  const tools = new ToolRegistry<C>(from.tools.vertical ? { vertical: from.tools.vertical } : {});
  for (const tool of base) {
    const change = overlay.tools[tool.name];
    if (change === false || (change === undefined && overlay.others === "drop")) continue;
    const next = change ? changed(tool, change, where) : tool;
    if (tools.get(next.name)) throw new OverlayError(`${where}: two tools would be named ${next.name}`);
    tools.register(next);
  }
  if (tools.list().length === 0) throw new OverlayError(`${where}: it leaves no tool at all`);
  return {
    id: overlay.toolset,
    title: overlay.title,
    summary: overlay.summary,
    profile: overlay.profile ?? from.profile,
    serving: from.serving,
    from: from.id,
    ...(from.basedOn ? { basedOn: from.basedOn } : {}),
    ...(from.errorCodes ? { errorCodes: from.errorCodes } : {}),
    tools,
  };
}
