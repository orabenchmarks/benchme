import { CHARGE_ERRORS } from "./payments/payments.js";
import type { ToolMeta } from "./tool-registry.js";

/** A tool's annotations as MCP lists them. */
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

/**
 * A tool's annotations as a page's WebMCP registration carries them, in WebMCP's own three words: the tool changes
 * nothing, the tool does something a person should mean to do, the tool's answer holds other people's words.
 */
export type WebmcpAnnotations = { readOnlyHint: boolean; consequentialHint?: boolean; untrustedContentHint?: boolean };

/** A tool name a browser's WebMCP registry takes: 1 to 128 characters of letters, digits, `_`, `.` and `-`. */
export const WEBMCP_TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

const CHARGES = new Set<string>(CHARGE_ERRORS);

/**
 * Whether calling the tool is something a person should mean to do: it makes what the site sells theirs (a `commit`:
 * an order placed, a room booked), takes one back (an `undo`: a cancellation, a refund), or changes one in a way
 * that can take money (a `change` that can refuse a card).
 */
export function isConsequential(def: Pick<ToolMeta, "effect" | "errors">): boolean {
  if (def.effect === "commit" || def.effect === "undo") return true;
  return def.effect === "change" && (def.errors ?? []).some((code) => CHARGES.has(code));
}

/**
 * What a tool's own metadata says in WebMCP's vocabulary, from the effect it declares: a `read` only reads (any other
 * tool only reads when its hints say so: a price quoted keeps nothing a person has, a table held does);
 * `isConsequential` says what commits, unless the tool states it itself (`consequential`); and a tool that declares
 * its answer is other people's words (`untrustedContent`: reviews) says so. Undefined for a tool that declares
 * neither an effect nor hints, which is registered with no annotations, as before. What MCP lists (`toolAnnotations`)
 * is not changed by any of this.
 *
 * `explicit` is a toolset's choice (`Toolset.annotations`): all three hints on every tool, false included, as a set
 * of definitions that states its whole safety posture registers them. Without it a hint is registered only when it
 * is true, as every page has registered its tools so far.
 */
export function webmcpAnnotations(def: Pick<ToolMeta, "effect" | "hints" | "errors" | "untrustedContent" | "consequential">, explicit = false): WebmcpAnnotations | undefined {
  const readOnlyHint = def.effect === "read" || def.hints?.readOnly === true;
  const consequential = def.consequential ?? isConsequential(def);
  if (explicit) return { readOnlyHint, consequentialHint: consequential, untrustedContentHint: def.untrustedContent === true };
  if (def.effect === undefined && def.hints === undefined && !def.untrustedContent) return undefined;
  return {
    readOnlyHint,
    ...(consequential ? { consequentialHint: true as const } : {}),
    ...(def.untrustedContent ? { untrustedContentHint: true as const } : {}),
  };
}
