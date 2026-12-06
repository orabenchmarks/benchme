import type { z } from "zod";

/** What calling a tool does, in the six kinds every site shares (docs/scenarios/cuj-v2-design.md, section 7). */
export const TOOL_EFFECTS = ["read", "quote", "commit", "change", "undo", "account"] as const;
export type ToolEffect = (typeof TOOL_EFFECTS)[number];

/** The kind of business a tool's site is. */
export const TOOL_VERTICALS = ["commerce", "travel", "dining", "entertainment", "health"] as const;
export type ToolVertical = (typeof TOOL_VERTICALS)[number];

/** What a client may assume of a call before making it. */
export type ToolHints = { readonly readOnly: boolean; readonly destructive: boolean; readonly idempotent: boolean };

/** The page kind that stands for every page: a tool whose `pages` hold it is registered wherever the site registers tools. */
export const EVERY_PAGE = "*";

/**
 * What a tool says about itself beyond its name, description and input. All
 * optional: a tool of the sites before cuj-v2 carries none of it, and is
 * listed, called and registered on pages exactly as it was. A cuj-v2 site's
 * tools carry all of it but `output` (`missingToolMetadata`).
 */
export type ToolMeta = {
  /** A few words a person reads: "Search stays". */
  title?: string;
  effect?: ToolEffect;
  vertical?: ToolVertical;
  hints?: ToolHints;
  /** Every reason code the tool can refuse with. */
  errors?: readonly string[];
  /** The page kinds that register it through WebMCP; `["*"]` is every page. Absent: every page, as before. */
  pages?: readonly string[];
  /** The result's shape, when it is an object. Published in the site's tool catalog; a result is not held to it at call time. */
  output?: z.ZodRawShape;
  /**
   * The answer carries words other people wrote (guests' reviews): text that is neither the site's own nor a
   * reader's to act on. A page's WebMCP registration says so (`untrustedContentHint`); MCP has no word for it.
   */
  untrustedContent?: boolean;
  /**
   * Whether calling the tool is something a person should mean to do (it spends, commits, sends, cancels), said by
   * the tool itself: WebMCP's `consequentialHint`. Left out, it is read off the effect (`isConsequential`) and a
   * page registers the hint only when it is true; said, a page registers it as said, true or false.
   */
  consequential?: boolean;
  /** The tool acts for a signed-in person: called by nobody, it answers that a sign-in is needed. */
  requiresAuth?: boolean;
  /** The Schema.org action the tool performs (null when none fits) and the type it acts on. */
  schemaOrg?: { readonly action: string | null; readonly object: string };
  /** Why the name's noun is not the Schema.org type's own word, when it is not. */
  nounRationale?: string;
  /** Calls and their answers, for a reader and for a stand-in that answers without the site. Each is held to the tool's own schemas. */
  examples?: readonly ToolExample[];
};

/** One call of a tool and what it answered. */
export type ToolExample = { readonly input: Readonly<Record<string, unknown>>; readonly output: unknown };

/** One MCP tool: a name, a description the model reads, an input schema, and a handler over the site's context. */
export type ToolDef<C, S extends z.ZodRawShape = z.ZodRawShape> = {
  name: string;
  description: string;
  input: S;
  /** Returns a JSON-serialisable result; a thrown DomainError becomes an isError result. */
  handler: (args: z.infer<z.ZodObject<S>>, ctx: C) => Promise<unknown>;
} & ToolMeta;

/** The metadata a cuj-v2 site's tool must carry, by field. */
export const REQUIRED_TOOL_METADATA = ["title", "effect", "vertical", "hints", "errors", "pages"] as const satisfies readonly (keyof ToolMeta)[];

/** Which of the required metadata fields `def` does not carry: none for a tool a cuj-v2 site may serve. */
export function missingToolMetadata(def: ToolMeta): string[] {
  return REQUIRED_TOOL_METADATA.filter((field) => def[field] === undefined);
}

/**
 * Whether a tool says what it is: it carries a title, hints, an effect or its error codes. A described tool is
 * served the cuj-v2 way through MCP (annotations, a strict input, `retryable` on a refusal); a tool that carries
 * none of these is served exactly as before. A vertical or `pages` alone describes nothing.
 */
export function isDescribed(def: ToolMeta): boolean {
  return def.title !== undefined || def.hints !== undefined || def.effect !== undefined || def.errors !== undefined;
}

/** Whether `def` is registered on pages of `kind`: every page when it names no pages, as every tool was before pages. */
export function onPage(def: Pick<ToolMeta, "pages">, kind: string): boolean {
  return def.pages === undefined || def.pages.includes(EVERY_PAGE) || def.pages.includes(kind);
}

export type ToolRegistryOptions = {
  /** The site's vertical: every tool registered without one of its own carries it, so a tool the kit adds (sign-in, payments) is the site's too. */
  vertical?: ToolVertical;
};

/** Registry (Open/Closed): a tool is added by registering a ToolDef, never by editing the server. */
export class ToolRegistry<C> {
  private readonly tools = new Map<string, ToolDef<C>>();
  /** The site's vertical, when the registry was made with one. */
  readonly vertical: ToolVertical | undefined;

  constructor(options: ToolRegistryOptions = {}) {
    this.vertical = options.vertical;
  }

  register<S extends z.ZodRawShape>(def: ToolDef<C, S>): this {
    if (this.tools.has(def.name)) throw new Error(`duplicate tool: ${def.name}`);
    const tool = def as unknown as ToolDef<C>;
    // A tool is the site's: one registered without a vertical takes the registry's. The definition handed in is left as it was.
    this.tools.set(def.name, this.vertical && tool.vertical === undefined ? { ...tool, vertical: this.vertical } : tool);
    return this;
  }

  /**
   * Adds metadata to a tool already registered, for one a shared helper registered bare (the sign-in tools, which the
   * sites before cuj-v2 serve without any). Fields given replace the tool's; the rest are kept.
   */
  describe(name: string, meta: ToolMeta): this {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`no such tool to describe: ${name}`);
    this.tools.set(name, { ...tool, ...meta });
    return this;
  }

  get(name: string): ToolDef<C> | undefined {
    return this.tools.get(name);
  }

  list(): ToolDef<C>[] {
    return [...this.tools.values()];
  }

  /**
   * The tools a page of `kind` registers through WebMCP, in the order they were registered: those whose `pages` name
   * the kind or every page, and every tool that names no pages. MCP and REST have no pages and offer `list()`.
   */
  forPage(kind: string): ToolDef<C>[] {
    return this.list().filter((tool) => onPage(tool, kind));
  }
}
