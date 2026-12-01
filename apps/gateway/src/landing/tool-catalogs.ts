import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * A site's tool catalog, as the pages show it: the file `compose/specs/tools/<site>.json`, which the repository
 * generates from the site's own code (tools/tool-catalog.mjs) and holds to it. Every tool's name, title,
 * description, effect, hints, input schema, error codes and the pages that register it. The pages read these files
 * and nothing else: no tool is written down a second time in page code.
 *
 * The catalog is public by its nature: it is what a site tells any client that lists its tools.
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
};
export type ToolCatalog = { site: string; vertical: string; toolset: string; tools: CatalogTool[] };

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
});
const catalogSchema = z.object({ site: z.string().min(1), vertical: z.string().min(1), toolset: z.string().min(1), tools: z.array(toolSchema) });

/** A catalog file's text, in the page's terms. Throws for anything that is not a catalog. */
export const toolCatalogOf = (text: string): ToolCatalog => catalogSchema.parse(JSON.parse(text));

/** The one shape an app's key has here: what keeps a catalog's file name inside its directory. */
const APP_KEY = /^[a-z][a-z0-9-]*$/;

/** Where a deployment's tool catalogs are: a source the pages ask, so a test or another layout can hand its own. */
export interface IToolCatalogs {
  /** The app's catalog, or null when the repository holds none for it or this deployment does not carry it. */
  catalogOf(app: string): ToolCatalog | null;
}

/** No catalogs at all: every app is shown without its tools. */
export const NO_CATALOGS: IToolCatalogs = { catalogOf: () => null };

/**
 * The catalogs in one directory, each by its app's key (`<app>.json`). Read once each and kept: a catalog never
 * changes while a deployment runs. A file that is not there, cannot be parsed, or is another site's is no catalog
 * (the page says so); it never fails the page.
 */
export class DirectoryToolCatalogs implements IToolCatalogs {
  private readonly read = new Map<string, ToolCatalog | null>();

  constructor(private readonly dir: string | null) {}

  catalogOf(app: string): ToolCatalog | null {
    if (!this.dir || !APP_KEY.test(app)) return null;
    if (!this.read.has(app)) this.read.set(app, this.load(join(this.dir, `${app}.json`), app));
    return this.read.get(app) ?? null;
  }

  private load(file: string, app: string): ToolCatalog | null {
    try {
      const catalog = toolCatalogOf(readFileSync(file, "utf8"));
      return catalog.site === app ? catalog : null;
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
