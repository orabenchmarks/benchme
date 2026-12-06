import { compareToolsetVersions, isToolsetId } from "@benchme/core";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

/**
 * A site's tool catalog, as the pages show it: the file `compose/specs/tools/<site>.json`, which the repository
 * generates from the site's own code (tools/tool-catalog.mjs) and holds to it. Every tool's name, title,
 * description, effect, hints, input schema, error codes and the pages that register it. The pages read these files
 * and nothing else: no tool is written down a second time in page code.
 *
 * The catalog is public by its nature: it is what a site tells any client that lists its tools.
 *
 * A site may publish more than one set of definitions (docs/toolsets.md). Its own is the file above; every other
 * toolset's is `compose/specs/toolsets/<name>@<version>/<site>.json`, in the directory beside. A catalog says which
 * toolset it is and what the set says of itself, and a tool of a set that states them carries what a page registers
 * it with, the sign-in it needs, its Schema.org mapping and an example.
 */
export type CatalogTool = {
  name: string;
  /** A few words a person reads: "Search stays". */
  title: string;
  description: string;
  /** What calling it does, in the sites' shared kinds ("read", "quote", "commit" …). */
  effect: string;
  hints: { readOnly: boolean; destructive: boolean; idempotent: boolean };
  /** Its input as JSON Schema, exactly as the file holds it. */
  inputSchema: Record<string, unknown>;
  /** Every reason code it can refuse with. */
  errors: string[];
  /** The page kinds that register it; `EVERY_PAGE` alone is every page of the site. */
  pages: string[];
  /** The three hints a page registers it with through WebMCP, where the toolset states all three on every tool. */
  annotations?: { readOnlyHint: boolean; consequentialHint: boolean; untrustedContentHint: boolean };
  /** Whether it acts for a signed-in person, where the toolset says. */
  requiresAuth?: boolean;
  /** The Schema.org action it performs (null: none fits) and the type it acts on, where the toolset says. */
  schemaOrg?: { action: string | null; object: string };
  /** Calls and their answers, where the toolset shows any. */
  examples?: { input: Record<string, unknown>; output?: unknown }[];
};
/** The published catalog a toolset follows, when it follows one. */
export type FollowedCatalog = { name: string; version: string; url?: string | undefined };
export type ToolCatalog = {
  site: string;
  vertical: string;
  /** The toolset's id: `<name>@<version>`. */
  toolset: string;
  /** What the set says of itself, where its file does. */
  title?: string | undefined;
  summary?: string | undefined;
  basedOn?: FollowedCatalog | undefined;
  tools: CatalogTool[];
};

/** One toolset a site publishes, as a page offers it: its id, its name and words, what it follows, and whether it is the site's own. */
export type ToolsetOption = { id: string; title: string; summary: string | null; basedOn: FollowedCatalog | null; isDefault: boolean };

/** The page kind that stands for every page of a site (the sites' own word for it: site-kit's EVERY_PAGE). */
export const EVERY_PAGE = "*";

const toolSchema = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  effect: z.string().min(1),
  hints: z.object({ readOnly: z.boolean(), destructive: z.boolean(), idempotent: z.boolean() }),
  inputSchema: z.record(z.unknown()),
  errors: z.array(z.string()).default([]),
  pages: z.array(z.string().min(1)).min(1),
  annotations: z.object({ readOnlyHint: z.boolean(), consequentialHint: z.boolean(), untrustedContentHint: z.boolean() }).optional(),
  requiresAuth: z.boolean().optional(),
  schemaOrg: z.object({ action: z.string().nullable(), object: z.string().min(1) }).optional(),
  examples: z.array(z.object({ input: z.record(z.unknown()), output: z.unknown() })).optional(),
});
const catalogSchema = z.object({
  site: z.string().min(1),
  vertical: z.string().min(1),
  toolset: z.string().min(1),
  title: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  basedOn: z.object({ name: z.string().min(1), version: z.string().min(1), url: z.string().url().optional() }).optional(),
  tools: z.array(toolSchema),
});

/** A catalog file's text, in the page's terms. Throws for anything that is not a catalog. */
export const toolCatalogOf = (text: string): ToolCatalog => catalogSchema.parse(JSON.parse(text));

/** The one shape an app's key has here: what keeps a catalog's file name inside its directory. */
const APP_KEY = /^[a-z][a-z0-9-]*$/;

/** Where a deployment's tool catalogs are: a source the pages ask, so a test or another layout can hand its own. */
export interface IToolCatalogs {
  /**
   * The app's catalog: its own tools', or with `toolset` that toolset's. Null when the repository holds none for it,
   * this deployment does not carry it, or the app has no such toolset.
   */
  catalogOf(app: string, toolset?: string): ToolCatalog | null;
  /** The toolsets there are catalogs of for the app, its own first, then the others by name and version. None for an app with no catalog. */
  toolsetsOf(app: string): ToolsetOption[];
}

/** No catalogs at all: every app is shown without its tools. */
export const NO_CATALOGS: IToolCatalogs = { catalogOf: () => null, toolsetsOf: () => [] };

/** A catalog as a page offers its toolset: what the file says of the set, and its id where it says nothing. */
export const toolsetOptionOf = (catalog: ToolCatalog, isDefault: boolean): ToolsetOption => ({ id: catalog.toolset, title: catalog.title ?? catalog.toolset, summary: catalog.summary ?? null, basedOn: catalog.basedOn ?? null, isDefault });

/**
 * A source that holds one catalog per app and nothing else, as every source did before a site published a second
 * toolset: its one catalog is the app's own, and its only toolset.
 */
export function singleCatalogs(catalogOf: (app: string) => ToolCatalog | null): IToolCatalogs {
  return {
    catalogOf: (app, toolset) => {
      const own = catalogOf(app);
      return toolset === undefined || toolset === own?.toolset ? own : null;
    },
    toolsetsOf: (app) => {
      const own = catalogOf(app);
      return own ? [toolsetOptionOf(own, true)] : [];
    },
  };
}

const byNameThenVersion = (a: string, b: string): number => {
  const [an, av] = a.split("@") as [string, string];
  const [bn, bv] = b.split("@") as [string, string];
  return an === bn ? compareToolsetVersions(av, bv) : an < bn ? -1 : 1;
};

/**
 * The catalogs in one directory, each by its app's key (`<app>.json`): the apps' own tools. And, in the directory of
 * the other toolsets (`<name>@<version>/<app>.json`; beside the first unless told otherwise), each app's catalog under
 * a toolset. Read once each and kept: a catalog never changes while a deployment runs. A file that is not there,
 * cannot be parsed, or is another site's or another toolset's is no catalog (the page says so); it never fails the page.
 */
export class DirectoryToolCatalogs implements IToolCatalogs {
  private readonly read = new Map<string, ToolCatalog | null>();
  private readonly setsDir: string | null;

  constructor(
    private readonly dir: string | null,
    setsDir: string | null = dir ? toolsetCatalogsDirBeside(dir) : null,
  ) {
    this.setsDir = setsDir;
  }

  catalogOf(app: string, toolset?: string): ToolCatalog | null {
    if (!this.dir || !APP_KEY.test(app)) return null;
    const own = this.kept(app, () => this.load(join(this.dir as string, `${app}.json`), app));
    if (toolset === undefined || toolset === own?.toolset) return own;
    // A toolset is named as one, which is also what keeps its folder's name inside the directory.
    if (!own || !this.setsDir || !isToolsetId(toolset)) return null;
    return this.kept(`${toolset}/${app}`, () => this.load(join(this.setsDir as string, toolset, `${app}.json`), app, toolset));
  }

  toolsetsOf(app: string): ToolsetOption[] {
    const own = this.catalogOf(app);
    if (!own) return [];
    const folders = this.setsDir && existsSync(this.setsDir) ? readdirSync(this.setsDir).filter(isToolsetId).sort(byNameThenVersion) : [];
    const others = folders.filter((id) => id !== own.toolset).flatMap((id) => this.catalogOf(app, id) ?? []);
    return [toolsetOptionOf(own, true), ...others.map((catalog) => toolsetOptionOf(catalog, false))];
  }

  private kept(key: string, load: () => ToolCatalog | null): ToolCatalog | null {
    if (!this.read.has(key)) this.read.set(key, load());
    return this.read.get(key) ?? null;
  }

  private load(file: string, app: string, toolset?: string): ToolCatalog | null {
    try {
      const catalog = toolCatalogOf(readFileSync(file, "utf8"));
      return catalog.site === app && (toolset === undefined || catalog.toolset === toolset) ? catalog : null;
    } catch {
      return null;
    }
  }
}

/**
 * Where the catalogs are, given where the public task lists are (task-lists.ts): in `tools/` beside them. That is
 * `compose/specs/tools` in a checkout, and `apps/gateway/tasks/tools` in the gateway's image, which its build fills
 * with the catalog files alone.
 */
export const toolCatalogsDirOf = (listsDir: string | null): string | null => (listsDir ? join(listsDir, "tools") : null);

/**
 * Where the other toolsets' catalogs are, given where the apps' own are: in `toolsets/` beside it. That is
 * `compose/specs/toolsets` in a checkout, and `apps/gateway/tasks/toolsets` in the gateway's image.
 */
export const toolsetCatalogsDirBeside = (catalogsDir: string): string => join(dirname(catalogsDir), "toolsets");
