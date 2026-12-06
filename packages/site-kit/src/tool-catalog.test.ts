import { describe, expect, it } from "vitest";
import { z } from "zod";
import { KIT_TOOLS, listingOnly, registerKitTools } from "./kit-tools.js";
import { listShape, pageShape } from "./paging.js";
import { catalogProblems, catalogText, toolCatalog } from "./tool-catalog.js";
import { ToolRegistry, type ToolMeta } from "./tool-registry.js";
import { nativeToolset } from "./toolsets/toolset.js";

type Ctx = { workspaceId: string };
const FULL = { title: "Search stays", effect: "read", hints: { readOnly: true, destructive: false, idempotent: true }, errors: ["BAD_CURSOR"], pages: ["*"] } as const satisfies ToolMeta;
const search = () => ({ ...FULL, name: "search_stays", description: "Stays in a city.", input: { city: z.string().describe("the city"), ...listShape() }, output: pageShape({ id: z.string(), name: z.string() }), handler: async () => ({ items: [], nextCursor: null }) });
const site = () => new ToolRegistry<Ctx>({ vertical: "travel" }).register(search());

describe("a site's tool catalog", () => {
  it("is every tool as a client is told of it, in registration order, under the site, its vertical and its own toolset, native@1, with what the set says of itself", () => {
    const catalog = toolCatalog("stays", site().register({ ...FULL, name: "book_stay", title: "Book a stay", description: "Book it.", effect: "commit", hints: { readOnly: false, destructive: false, idempotent: false }, errors: ["QUOTE_USED"], pages: ["checkout"], input: { quoteId: z.string().describe("the quote") }, handler: async () => ({}) }));
    expect(catalog).toEqual({
      site: "stays",
      vertical: "travel",
      toolset: "native@1",
      title: "Native tools",
      summary: nativeToolset(site()).summary,
      profile: "cuj-v2",
      serving: "described",
      tools: [
        {
          name: "search_stays",
          title: "Search stays",
          description: "Stays in a city.",
          effect: "read",
          hints: { readOnly: true, destructive: false, idempotent: true },
          inputSchema: {
            type: "object",
            properties: { city: { type: "string", description: "the city" }, limit: { type: "integer", minimum: 1, maximum: 50, default: 12, description: "how many to return, 1 to 50" }, cursor: { type: "string", description: "the nextCursor of the page before, to continue after it" } },
            required: ["city"],
            additionalProperties: false,
          },
          outputSchema: {
            type: "object",
            properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } }, required: ["id", "name"], additionalProperties: false } }, nextCursor: { type: ["string", "null"] } },
            required: ["items", "nextCursor"],
            additionalProperties: false,
          },
          errors: ["BAD_CURSOR"],
          pages: ["*"],
        },
        { name: "book_stay", title: "Book a stay", description: "Book it.", effect: "commit", hints: { readOnly: false, destructive: false, idempotent: false }, inputSchema: { type: "object", properties: { quoteId: { type: "string", description: "the quote" } }, required: ["quoteId"], additionalProperties: false }, outputSchema: null, errors: ["QUOTE_USED"], pages: ["checkout"] },
      ],
    });
    // A handler, and the vertical on each tool, are not a client's business.
    expect(Object.keys(catalog.tools[0]!)).toEqual(["name", "title", "description", "effect", "hints", "inputSchema", "outputSchema", "errors", "pages"]);
  });

  it("is the same text for the same registry, ending in a newline", () => {
    expect(catalogText(toolCatalog("stays", site()))).toBe(catalogText(toolCatalog("stays", site())));
    expect(catalogText(toolCatalog("stays", site())).endsWith("}\n")).toBe(true);
    expect(JSON.parse(catalogText(toolCatalog("stays", site())))).toEqual(toolCatalog("stays", site()));
  });

  // One good tool; each case breaks one convention of it.
  it.each([
    ["no title", { title: undefined }, /search_stays: no title/],
    ["no effect, hints, errors or pages", { effect: undefined, hints: undefined, errors: undefined, pages: undefined }, /search_stays: no effect, hints, errors, pages/],
    ["a name with a capital", { name: "searchStays" }, /searchStays: its name is not lower-case/],
    ["a name of 41 characters", { name: `search_${"x".repeat(34)}` }, /its name is not lower-case/],
    ["an effect that is none of the six", { effect: "browse" as never }, /its effect is "browse"/],
    ["a read whose hints do not say it only reads", { hints: { readOnly: false, destructive: false, idempotent: true } }, /its effect is read, and its hints do not say it only reads/],
    ["hints that only read and destroy", { hints: { readOnly: true, destructive: true, idempotent: true } }, /only reads and that it destroys/],
    ["an error that is not a reason code", { errors: ["not found"] }, /its error "not found" is not a reason code/],
    ["no page at all", { pages: [] }, /it names no page/],
    ["an input field that does not say what it is", { input: { city: z.string() } }, /its input field city is not described/],
  ] as const)("refuses a tool with %s", (_what, wrong, problem) => {
    expect(catalogProblems(site())).toEqual([]);
    const broken = new ToolRegistry<Ctx>({ vertical: "travel" }).register({ ...search(), ...wrong } as never);
    expect(catalogProblems(broken).join("\n")).toMatch(problem);
    expect(() => toolCatalog("stays", broken)).toThrow(/stays: its tools are not ready for a catalog/);
  });

  it("refuses an input schema with a \"$ref\" (two fields sharing one schema instance), and a registry with no vertical", () => {
    const shared = z.string().describe("a date");
    const twice = new ToolRegistry<Ctx>({ vertical: "travel" }).register({ ...search(), input: { from: shared, to: shared } });
    expect(catalogProblems(twice).join("\n")).toMatch(/carries a "\$ref"/);
    const nowhere = new ToolRegistry<Ctx>().register({ ...search(), vertical: "travel" });
    expect(catalogProblems(nowhere)).toEqual(["the registry has no vertical: new ToolRegistry({ vertical })"]);
  });
});

describe("the kit's tools on a site's own", () => {
  it("are the nine every site carries, after the site's own, ready for a catalog as they come", () => {
    const tools = registerKitTools(site(), listingOnly());
    expect(tools.list().map((t) => t.name)).toEqual(["search_stays", ...KIT_TOOLS]);
    expect(catalogProblems(tools)).toEqual([]);
    const catalog = toolCatalog("stays", tools);
    expect(catalog.tools.map((t) => [t.name, t.effect])).toEqual([
      ["search_stays", "read"], ["sign_up", "account"], ["verify_email", "account"], ["sign_in", "account"], ["sign_out", "account"], ["whoami", "read"], ["get_account", "read"],
      ["list_payment_methods", "read"], ["add_payment_method", "account"], ["remove_payment_method", "account"],
    ]);
    expect(catalog.tools.find((t) => t.name === "list_payment_methods")?.outputSchema).toMatchObject({ properties: { items: { type: "array" }, nextCursor: { type: ["string", "null"] } } });
    expect(JSON.stringify(catalog)).not.toContain("$ref");
  });

  it("can be put on some pages only, and a listing-only registry serves nothing", async () => {
    const tools = registerKitTools(site(), listingOnly(["account"]));
    expect(tools.forPage("home").map((t) => t.name)).toEqual(["search_stays"]);
    expect(tools.forPage("account").map((t) => t.name)).toEqual(["search_stays", ...KIT_TOOLS]);
    await expect(tools.get("whoami")!.handler({}, { workspaceId: "ws" })).rejects.toThrow(/lists its tools and serves none/);
    await expect(tools.get("list_payment_methods")!.handler({ limit: 12 }, { workspaceId: "ws" })).rejects.toThrow(/lists its tools and serves none/);
  });
});
