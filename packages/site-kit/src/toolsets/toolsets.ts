import type { FastifyRequest } from "fastify";
import { ToolRegistry } from "../tool-registry.js";
import { nativeToolset, toolsetProblems, type Toolset, type ToolsetInfo } from "./toolset.js";

/**
 * The toolsets one site publishes, by id, and the one it serves a workspace that was minted with none. A registry:
 * a toolset is added by registering it, never by editing what serves it. The site's MCP server and its pages' WebMCP
 * registration both ask it for a request's toolset (`of`), so the two can never serve different sets.
 */
export class Toolsets<C> {
  private readonly sets = new Map<string, Toolset<C>>();

  constructor(
    /** The site's app name: `stays`. */
    readonly site: string,
    /** The id of the toolset a workspace minted with none is served. */
    readonly defaultId: string,
  ) {}

  /** A site that publishes its own tools alone, as `native@1`. */
  static native<C>(site: string, tools: ToolRegistry<C>): Toolsets<C> {
    const native = nativeToolset(tools);
    return new Toolsets<C>(site, native.id).add(native);
  }

  add(set: Toolset<C>): this {
    const problems = toolsetProblems(set);
    if (problems.length > 0) throw new Error(`${this.site}: not a toolset: ${problems.join("; ")}`);
    if (this.sets.has(set.id)) throw new Error(`${this.site}: toolset ${set.id} is published twice: a definition that changes is a new version`);
    this.sets.set(set.id, set);
    return this;
  }

  get(id: string): Toolset<C> | undefined {
    return this.sets.get(id);
  }

  has(id: string): boolean {
    return this.sets.has(id);
  }

  /** Every toolset, the default first, then in the order they were added. */
  list(): Toolset<C>[] {
    const all = [...this.sets.values()];
    return [...all.filter((set) => set.id === this.defaultId), ...all.filter((set) => set.id !== this.defaultId)];
  }

  /** The toolset a workspace minted with none is served. */
  get default(): Toolset<C> {
    const set = this.sets.get(this.defaultId);
    if (!set) throw new Error(`${this.site}: its default toolset ${this.defaultId} is not one it publishes`);
    return set;
  }

  /**
   * The toolset a request is served: the one its workspace was minted with for this site, or the default when it
   * was minted with none. Null for an id this site does not publish: such a request is served no tools at all, never
   * another set under that name.
   */
  of(req: Pick<FastifyRequest, "toolset">): Toolset<C> | null {
    return req.toolset === null || req.toolset === undefined ? this.default : (this.sets.get(req.toolset) ?? null);
  }

  /** What the site publishes of its toolsets: what the gateway reads before it mints a workspace with one. */
  published(): PublishedToolsets {
    return { site: this.site, default: this.defaultId, toolsets: this.list().map((set) => ({ ...infoOf(set), tools: set.tools.list().length })) };
  }
}

/** What a site says of the toolsets it publishes (`GET /internal/toolsets`). */
export type PublishedToolsets = { site: string; default: string; toolsets: (ToolsetInfo & { tools: number })[] };

/** A toolset's own account of itself, without its tools. */
export function infoOf<C>(set: Toolset<C>): ToolsetInfo {
  return { id: set.id, title: set.title, summary: set.summary, profile: set.profile, serving: set.serving, ...(set.basedOn ? { basedOn: set.basedOn } : {}), ...(set.from ? { from: set.from } : {}) };
}

/** What a site serves its tools from: one registry, as a site with no toolsets always has, or its toolsets. */
export type ToolSource<C> = ToolRegistry<C> | Toolsets<C>;

/**
 * The toolset `source` gives a request. A bare registry is the site's one set whatever the workspace was minted
 * with: a site that publishes no toolsets is not asked for one. Null when the site publishes toolsets and not this one.
 */
export function toolsetFor<C>(source: ToolSource<C>, req: Pick<FastifyRequest, "toolset">): Toolset<C> | null {
  return source instanceof ToolRegistry ? nativeToolset(source) : source.of(req);
}
