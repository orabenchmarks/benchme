import { isToolsetId } from "@benchme/core";
import type { ToolRegistry } from "../tool-registry.js";
import type { ErrorCodeMap } from "./error-envelope.js";

/** The toolset every cuj-v2 site ships with: the names and shapes its own code registered first. */
export const NATIVE_TOOLSET = "native@1";

/**
 * How a toolset's tools answer a client, the same through a page's WebMCP registration and through the site's MCP
 * server:
 *
 * - `described`: as every cuj-v2 site has answered so far. A result is JSON text; a refusal is
 *   `{ error, message, retryable }` with the site's own reason code; arguments a tool does not take are refused by
 *   the MCP server in its own words; a page registers a hint only when it is true.
 * - `envelope`: the shape a public WebMCP catalog asks of a site. A result is the JSON itself; a refusal is
 *   `{ error: { code, message, retryable, field?, reason } }` with one of a short list of standard codes and the
 *   site's own reason code beside it; arguments that do not fit the schema are refused the same way
 *   (INVALID_ARGUMENT, naming the field); something that went wrong inside the site says so without its details;
 *   and a page registers all three hints on every tool.
 */
export const TOOLSET_SERVINGS = ["described", "envelope"] as const;
export type ToolsetServing = (typeof TOOLSET_SERVINGS)[number];

/** What a toolset says about itself: what a site publishes of it, with its tools. */
export type ToolsetInfo = {
  /** `<name>@<version>`: see @benchme/core's toolsets. */
  id: string;
  /** A few words a person reads: "Common tools". */
  title: string;
  /** One or two sentences: what set of definitions this is, and what it is for. */
  summary: string;
  /** The rules the set is held to: the key of a profile (./profiles). */
  profile: string;
  serving: ToolsetServing;
  /** The published catalog the set follows, when it follows one: its name, the release, and where it is. */
  basedOn?: { readonly name: string; readonly version: string; readonly url?: string; readonly revision?: string };
  /** The toolset this one was derived from, for one made by an overlay file (./overlay.ts). */
  from?: string;
};

/** One toolset of one site: what it says about itself, its tools, and for an `envelope` set how the site's reason codes read in the standard ones. */
export type Toolset<C> = ToolsetInfo & {
  tools: ToolRegistry<C>;
  /** For `envelope`: the standard code each of the site's reason codes is answered with. A code it leaves out is a CONFLICT. */
  errorCodes?: ErrorCodeMap;
};

/** What keeps `set` from being a toolset at all, in words; empty when it is one. */
export function toolsetProblems(set: Pick<ToolsetInfo, "id" | "title" | "summary" | "profile">): string[] {
  const problems: string[] = [];
  if (!isToolsetId(set.id)) problems.push(`"${set.id}" is not a toolset id: <name>@<version>, such as native@1`);
  if (set.title.trim() === "") problems.push(`${set.id}: no title`);
  if (set.summary.trim() === "") problems.push(`${set.id}: no summary`);
  if (set.profile.trim() === "") problems.push(`${set.id}: no profile (the rules it is held to)`);
  return problems;
}

/** A site's own first toolset: its registry as it has always been served. */
export function nativeToolset<C>(tools: ToolRegistry<C>): Toolset<C> {
  return {
    id: NATIVE_TOOLSET,
    title: "Native tools",
    summary: "The site's own tool definitions: the names and shapes it was built with, one tool for each thing a person can do, money in two calls (a quote, then a commit).",
    profile: "cuj-v2",
    serving: "described",
    tools,
  };
}
