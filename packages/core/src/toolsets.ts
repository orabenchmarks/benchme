/**
 * A toolset is one named, versioned set of tool definitions for a site: the
 * names, descriptions, schemas and annotations an agent is shown, over the
 * site's own rules. A site may publish several (its own, `native@1`; one that
 * follows a public catalog; one somebody is trying out), and a workspace is
 * minted with the one it is served: the site's pages register that set through
 * WebMCP and its MCP server lists it, and nothing else about the site changes.
 *
 * A toolset is named `<name>@<version>`. A version is whole numbers and dots
 * (`1`, `0.2`, `1.4.0`) and is never reused: a definition that changes is a
 * new version, so a result always names the definitions it was measured on.
 */
const NAME = /^[a-z][a-z0-9-]{0,39}$/;
const VERSION = /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){0,2}$/;
const SITE = /^[a-z][a-z0-9-]{0,39}$/;

/** The site name that stands for every site in a selection. */
export const EVERY_SITE = "*";

export class BadToolsetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadToolsetError";
  }
}

/** A toolset as somebody asks for it: by its whole id, or by its name alone, which is its highest version. */
export type ToolsetRef = { name: string; version: string | null };

/** `common@1` or `common` read into its parts. Throws BadToolsetError for anything else. */
export function parseToolsetRef(text: string): ToolsetRef {
  const at = text.indexOf("@");
  const name = at < 0 ? text : text.slice(0, at);
  const version = at < 0 ? null : text.slice(at + 1);
  if (!NAME.test(name) || (version !== null && !VERSION.test(version))) {
    throw new BadToolsetError(`"${text}" is not a toolset: it is named <name>@<version>, such as native@1 (lower-case letters, digits and dashes; a version of whole numbers and dots)`);
  }
  return { name, version };
}

/** Whether `text` is a whole toolset id: a name and a version. */
export function isToolsetId(text: string): boolean {
  const at = text.indexOf("@");
  return at > 0 && NAME.test(text.slice(0, at)) && VERSION.test(text.slice(at + 1));
}

export const toolsetId = (name: string, version: string): string => `${name}@${version}`;

/** Orders two versions as numbers, part by part: 1.10 is after 1.9, and 1 is before 1.0.1. */
export function compareToolsetVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The id `ref` names among the ids a site publishes: the id itself when the
 * ref has a version, else the highest version published under the name. Null
 * when the site publishes none that fits.
 */
export function resolveToolsetRef(ref: ToolsetRef, published: readonly string[]): string | null {
  if (ref.version !== null) {
    const id = toolsetId(ref.name, ref.version);
    return published.includes(id) ? id : null;
  }
  const versions = published.filter((id) => id.startsWith(`${ref.name}@`)).map((id) => id.slice(ref.name.length + 1));
  if (versions.length === 0) return null;
  return toolsetId(ref.name, versions.sort(compareToolsetVersions).at(-1) as string);
}

/**
 * The toolsets a workspace is asked to be served, or is served: one for every
 * site (`common@1`), or one per site with the others left to their own
 * (`stays=common@1`), or both (`*=common@1,market=native@1`). A site's own
 * entry wins over the one for every site; a site with neither serves its
 * default toolset.
 *
 * A selection as asked may name a toolset without its version; one that is
 * kept on a workspace always carries whole ids (`ToolsetSelection.isResolved`).
 */
export class ToolsetSelection {
  private constructor(private readonly bySite: ReadonlyMap<string, string>) {}

  /** One toolset for every site, or a map of site to toolset (`"*"` is every site). Throws BadToolsetError for a name that is none. */
  static of(asked: string | Readonly<Record<string, string>>): ToolsetSelection {
    const entries = typeof asked === "string" ? [[EVERY_SITE, asked] as const] : Object.entries(asked);
    if (entries.length === 0) throw new BadToolsetError("a toolset selection names at least one toolset");
    const bySite = new Map<string, string>();
    for (const [site, ref] of entries) {
      if (site !== EVERY_SITE && !SITE.test(site)) throw new BadToolsetError(`"${site}" is not a site: a selection names sites by their app (stays, market), or "*" for every site`);
      parseToolsetRef(ref);
      bySite.set(site, ref);
    }
    return new ToolsetSelection(bySite);
  }

  /** A selection as one line: `common@1`, or `stays=common@1,*=native@1`. An entry without a site is for every site. */
  static parse(text: string): ToolsetSelection {
    const entries: Record<string, string> = {};
    for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
      const eq = part.indexOf("=");
      const site = eq < 0 ? EVERY_SITE : part.slice(0, eq).trim();
      if (site in entries) throw new BadToolsetError(`"${text}" names ${site === EVERY_SITE ? "every site" : site} twice`);
      entries[site] = eq < 0 ? part : part.slice(eq + 1).trim();
    }
    return ToolsetSelection.of(entries);
  }

  /** What `site` is asked to be served: its own entry, else the one for every site, else null (its default). */
  forSite(site: string): string | null {
    return this.bySite.get(site) ?? this.bySite.get(EVERY_SITE) ?? null;
  }

  /** The sites named on their own, in order of name. */
  sites(): string[] {
    return [...this.bySite.keys()].filter((site) => site !== EVERY_SITE).sort();
  }

  /** Whether every entry is a whole id, as a selection kept on a workspace is. */
  get isResolved(): boolean {
    return [...this.bySite.values()].every(isToolsetId);
  }

  /** The same selection with each entry replaced by what `resolve` gives for it. */
  map(resolve: (site: string, ref: string) => string): ToolsetSelection {
    return new ToolsetSelection(new Map([...this.bySite].map(([site, ref]) => [site, resolve(site, ref)])));
  }

  /** One spelling for one selection: the entry for every site first, then the sites by name; a lone entry for every site is the id alone. */
  toString(): string {
    const every = this.bySite.get(EVERY_SITE);
    const named = this.sites().map((site) => `${site}=${this.bySite.get(site) as string}`);
    if (every !== undefined && named.length === 0) return every;
    return [...(every !== undefined ? [`${EVERY_SITE}=${every}`] : []), ...named].join(",");
  }
}
