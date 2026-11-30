import type { ToolMeta } from "./tool-registry.js";

/** A tool's annotations as MCP lists them, and as a page's WebMCP registration carries them. */
export type ToolAnnotations = { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: false };

/**
 * The annotations a tool's metadata gives: its title and its hints, and that it acts on the site alone (a closed
 * world). Undefined for a tool that carries neither a title nor hints, which is then listed with none, as before.
 */
export function toolAnnotations(def: Pick<ToolMeta, "title" | "hints">): ToolAnnotations | undefined {
  if (def.title === undefined && def.hints === undefined) return undefined;
  return {
    ...(def.title !== undefined ? { title: def.title } : {}),
    ...(def.hints ? { readOnlyHint: def.hints.readOnly, destructiveHint: def.hints.destructive, idempotentHint: def.hints.idempotent } : {}),
    openWorldHint: false,
  };
}
