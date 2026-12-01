import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AuthError } from "./auth-service.js";
import { DomainError } from "./domain-error.js";
import { SignInRequired } from "./doors/sign-in.js";
import { buildMcpServer } from "./mcp-server.js";
import { refusalBody, refusalOf } from "./refusal.js";
import { isConsequential, toolAnnotations, webmcpAnnotations } from "./tool-annotations.js";
import { REQUIRED_TOOL_METADATA, ToolRegistry, isDescribed, missingToolMetadata, onPage, type ToolDef } from "./tool-registry.js";
import { bridgeScript } from "./webmcp.js";

type Ctx = { workspaceId: string };
const META = { effect: "read", vertical: "travel", hints: { readOnly: true, destructive: false, idempotent: true }, errors: ["NOT_FOUND"], pages: ["*"] } as const;

/** A registry with one tool the old way and three the cuj-v2 way, on different pages. */
function registry(): ToolRegistry<Ctx> {
  return new ToolRegistry<Ctx>()
    .register({ name: "get_stock", description: "Stock of a SKU", input: { sku: z.string() }, handler: async (a) => ({ sku: a.sku, qty: 3 }) })
    .register({ ...META, name: "search_stays", title: "Search stays", description: "Stays in a city", input: { city: z.string().describe("the city") }, handler: async (a) => ({ items: [a.city], nextCursor: null }) })
    .register({
      name: "book_stay",
      title: "Book a stay",
      description: "Book the quoted stay",
      effect: "commit",
      vertical: "travel",
      hints: { readOnly: false, destructive: false, idempotent: false },
      errors: ["QUOTE_EXPIRED", "TRY_AGAIN"],
      pages: ["checkout"],
      output: { bookingId: z.string() },
      input: { quoteId: z.string() },
      handler: async (a) => {
        if (a.quoteId === "q_old") throw new DomainError("QUOTE_EXPIRED", "that quote has expired", 409);
        if (a.quoteId === "q_flaky") throw new DomainError("TRY_AGAIN", "the booking system did not answer", 503, true);
        return { bookingId: "B-1" };
      },
    })
    .register({ ...META, name: "get_seat_map", title: "Seat map", description: "The seats", pages: ["seat-map", "checkout"], input: {}, handler: async () => ({}) });
}

async function client(tools: ToolRegistry<Ctx>): Promise<Client> {
  const server = buildMcpServer({ serverName: "t", version: "0", tools, context: () => ({ workspaceId: "ws" }) }, { workspaceId: "ws" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const c = new Client({ name: "test", version: "0" });
  await c.connect(b);
  return c;
}
const textOf = (result: unknown): string => ((result as { content: { text: string }[] }).content[0] as { text: string }).text;

describe("tool metadata on the registry", () => {
  it("is optional: a tool registered without any is kept exactly as it was handed in", () => {
    const def: ToolDef<Ctx, { sku: z.ZodString }> = { name: "get_stock", description: "Stock of a SKU", input: { sku: z.string() }, handler: async () => ({}) };
    const reg = new ToolRegistry<Ctx>().register(def);
    expect(reg.list()[0]).toBe(def);
    expect(Object.keys(reg.list()[0]!)).toEqual(["name", "description", "input", "handler"]);
    expect(isDescribed(reg.list()[0]!)).toBe(false);
    expect(reg.vertical).toBeUndefined();
  });

  it("says which required fields a tool lacks: all of them for an old tool, none for a full one, `output` never", () => {
    const [bare, search, book] = registry().list() as [ToolDef<Ctx>, ToolDef<Ctx>, ToolDef<Ctx>];
    expect(missingToolMetadata(bare)).toEqual([...REQUIRED_TOOL_METADATA]);
    expect(missingToolMetadata(search)).toEqual([]);
    expect(missingToolMetadata(book)).toEqual([]);
    expect(search.output).toBeUndefined();
    expect(missingToolMetadata({ ...META, title: "T", errors: undefined })).toEqual(["errors"]);
  });

  it.each(["title", "hints", "effect", "errors"] as const)("a tool that carries only its %s is described; a vertical or pages alone describes nothing", (field) => {
    const full = { title: "T", hints: META.hints, effect: META.effect, errors: META.errors };
    expect(isDescribed({ [field]: full[field] })).toBe(true);
    expect(isDescribed({ vertical: "travel", pages: ["*"] })).toBe(false);
  });

  it("gives a tool registered without a vertical the registry's, and leaves one that has its own", () => {
    const reg = new ToolRegistry<Ctx>({ vertical: "dining" })
      .register({ name: "sign_in", description: "d", input: {}, handler: async () => ({}) })
      .register({ ...META, name: "search_stays", title: "S", description: "d", input: {}, handler: async () => ({}) });
    expect(reg.vertical).toBe("dining");
    expect(reg.list().map((t) => [t.name, t.vertical])).toEqual([
      ["sign_in", "dining"],
      ["search_stays", "travel"],
    ]);
  });

  it("describes a tool a helper registered bare, replacing the fields given and keeping the rest", () => {
    const reg = new ToolRegistry<Ctx>().register({ name: "sign_in", description: "Sign in", pages: ["*"], input: { email: z.string() }, handler: async () => ({ ok: true }) });
    const handler = reg.get("sign_in")!.handler;
    reg.describe("sign_in", { title: "Sign in", effect: "account", errors: ["BAD_CREDENTIALS"], hints: { readOnly: false, destructive: false, idempotent: true } });
    expect(reg.get("sign_in")).toMatchObject({ name: "sign_in", description: "Sign in", title: "Sign in", effect: "account", errors: ["BAD_CREDENTIALS"], pages: ["*"] });
    expect(reg.get("sign_in")!.handler).toBe(handler);
    expect(reg.list()).toHaveLength(1);
    expect(() => reg.describe("sign_up", { title: "Sign up" })).toThrow(/no such tool to describe: sign_up/);
    expect(reg.get("sign_up")).toBeUndefined();
  });
});

describe("registry.forPage", () => {
  const reg = registry();
  const names = (kind: string) => reg.forPage(kind).map((t) => t.name);

  it("gives a page the tools that name its kind or every page, and every tool that names no pages, in registration order", () => {
    expect(names("checkout")).toEqual(["get_stock", "search_stays", "book_stay", "get_seat_map"]);
    expect(names("seat-map")).toEqual(["get_stock", "search_stays", "get_seat_map"]);
    expect(names("home")).toEqual(["get_stock", "search_stays"]);
  });

  it("leaves list() the whole set, which is what MCP offers", () => {
    expect(reg.list().map((t) => t.name)).toEqual(["get_stock", "search_stays", "book_stay", "get_seat_map"]);
  });

  it("onPage: no pages is every page; `*` is every page; a kind is that kind alone", () => {
    expect(onPage({}, "anything")).toBe(true);
    expect(onPage({ pages: ["*"] }, "anything")).toBe(true);
    expect(onPage({ pages: ["checkout"] }, "checkout")).toBe(true);
    expect(onPage({ pages: ["checkout"] }, "home")).toBe(false);
    expect(onPage({ pages: [] }, "home")).toBe(false);
  });
});

describe("MCP annotations", () => {
  it("come from the title and the hints, and say the tool acts on the site alone; a tool with neither has none", () => {
    expect(toolAnnotations({})).toBeUndefined();
    expect(toolAnnotations({ title: "Search stays", hints: { readOnly: true, destructive: false, idempotent: true } })).toEqual({ title: "Search stays", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    expect(toolAnnotations({ hints: { readOnly: false, destructive: true, idempotent: false } })).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false });
    expect(toolAnnotations({ title: "Only a title" })).toEqual({ title: "Only a title", openWorldHint: false });
  });

  it("are listed by the MCP server for a described tool, and an old tool is listed with none, as before", async () => {
    const c = await client(registry());
    const listed = Object.fromEntries((await c.listTools()).tools.map((t) => [t.name, t]));
    expect(Object.keys(listed)).toEqual(["get_stock", "search_stays", "book_stay", "get_seat_map"]);
    expect(listed.get_stock!.annotations).toBeUndefined();
    expect(listed.get_stock!.title).toBeUndefined();
    expect(listed.search_stays!.annotations).toEqual({ title: "Search stays", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    expect(listed.search_stays!.title).toBe("Search stays");
    expect(listed.book_stay!.annotations).toEqual({ title: "Book a stay", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
    // The schemas a client reads: the described tool's own fields, described, and nothing else allowed.
    expect(listed.search_stays!.inputSchema).toMatchObject({ type: "object", properties: { city: { type: "string", description: "the city" } }, required: ["city"], additionalProperties: false });
    expect(JSON.stringify(listed.search_stays!.inputSchema)).not.toContain("$ref");
    // No output schema is listed: a result is the same text content it always was.
    expect(listed.book_stay!.outputSchema).toBeUndefined();
  });

  it("an old tool is listed with the very schema it had before metadata existed", async () => {
    const before = new ToolRegistry<Ctx>().register({ name: "get_stock", description: "Stock of a SKU", input: { sku: z.string() }, handler: async () => ({}) });
    const [old] = (await (await client(before)).listTools()).tools;
    const [now] = (await (await client(registry())).listTools()).tools;
    expect(now).toEqual(old);
  });
});

describe("calling a tool through MCP", () => {
  it("answers a described tool's result as text content, as an old tool's", async () => {
    const c = await client(registry());
    expect(JSON.parse(textOf(await c.callTool({ name: "search_stays", arguments: { city: "Ostrand" } })))).toEqual({ items: ["Ostrand"], nextCursor: null });
    expect(JSON.parse(textOf(await c.callTool({ name: "get_stock", arguments: { sku: "A" } })))).toEqual({ sku: "A", qty: 3 });
  });

  it("a described tool's refusal says whether asking again can help; an old tool's is the two fields it always was", async () => {
    const reg = registry().register({
      name: "old_refuser",
      description: "d",
      input: {},
      handler: async () => {
        throw new DomainError("NOPE", "no", 422, true);
      },
    });
    const c = await client(reg);
    const refused = await c.callTool({ name: "book_stay", arguments: { quoteId: "q_old" } });
    expect(refused.isError).toBe(true);
    expect(JSON.parse(textOf(refused))).toEqual({ error: "QUOTE_EXPIRED", message: "that quote has expired", retryable: false });
    expect(JSON.parse(textOf(await c.callTool({ name: "book_stay", arguments: { quoteId: "q_flaky" } })))).toEqual({ error: "TRY_AGAIN", message: "the booking system did not answer", retryable: true });
    expect(JSON.parse(textOf(await c.callTool({ name: "old_refuser", arguments: {} })))).toEqual({ error: "NOPE", message: "no" });
  });

  it("refuses an argument a described tool does not take, where an old tool drops it", async () => {
    const c = await client(registry());
    const extra = await c.callTool({ name: "search_stays", arguments: { city: "Ostrand", guestEmail: "someone@example.com" } });
    expect(extra.isError).toBe(true);
    expect(textOf(extra)).toMatch(/guestEmail/);
    const old = await c.callTool({ name: "get_stock", arguments: { sku: "A", guestEmail: "someone@example.com" } });
    expect(old.isError).toBeFalsy();
    expect(JSON.parse(textOf(old))).toEqual({ sku: "A", qty: 3 });
  });
});

describe("refusals", () => {
  it("carry `retryable` only when a DomainError says so", () => {
    expect(refusalOf(new DomainError("A", "a"))).toEqual({ code: "A", message: "a", status: 422, retryable: false });
    expect(refusalOf(new DomainError("B", "b", 503, true))).toEqual({ code: "B", message: "b", status: 503, retryable: true });
    expect(refusalOf(new AuthError("BAD_CREDENTIALS", "wrong", 401))?.retryable).toBe(false);
    expect(refusalOf(new SignInRequired("mcp"))?.retryable).toBe(false);
    expect(refusalOf(new Error("a bug"))).toBeNull();
    expect(refusalBody({ code: "B", message: "b", status: 503, retryable: true })).toEqual({ error: "B", message: "b", retryable: true });
  });
});

describe("WebMCP annotations", () => {
  const READS = { readOnly: true, destructive: false, idempotent: true };
  const WRITES = { readOnly: false, destructive: false, idempotent: false };
  const UNDOES = { readOnly: false, destructive: true, idempotent: false };

  it("are none for a tool that declares nothing, as it was registered before", () => {
    expect(webmcpAnnotations({})).toBeUndefined();
  });

  it("say a read only reads, and so does a price quoted, which keeps nothing a person has; a hold does not", () => {
    expect(webmcpAnnotations({ effect: "read", hints: READS })).toEqual({ readOnlyHint: true });
    expect(webmcpAnnotations({ effect: "quote", hints: { ...READS, idempotent: false } })).toEqual({ readOnlyHint: true });
    expect(webmcpAnnotations({ effect: "quote", hints: WRITES })).toEqual({ readOnlyHint: false });
    expect(webmcpAnnotations({ effect: "account", hints: WRITES })).toEqual({ readOnlyHint: false });
    expect(webmcpAnnotations({ hints: READS })).toEqual({ readOnlyHint: true });
  });

  it("say a commit and an undo are consequential, and a change that can take money; a change that takes none is not", () => {
    expect(webmcpAnnotations({ effect: "commit", hints: WRITES })).toEqual({ readOnlyHint: false, consequentialHint: true });
    expect(webmcpAnnotations({ effect: "undo", hints: UNDOES })).toEqual({ readOnlyHint: false, consequentialHint: true });
    expect(webmcpAnnotations({ effect: "change", hints: WRITES, errors: ["NOT_FOUND", "CARD_DECLINED"] })).toEqual({ readOnlyHint: false, consequentialHint: true });
    expect(webmcpAnnotations({ effect: "change", hints: WRITES, errors: ["NOT_FOUND"] })).toEqual({ readOnlyHint: false });
    // Saving a card can refuse it and charges nothing: an account tool is never consequential for that.
    expect(isConsequential({ effect: "account", errors: ["BAD_CARD"] })).toBe(false);
    expect(isConsequential({ effect: "read" })).toBe(false);
  });

  it("say an answer made of other people's words is untrusted content, only for a tool that declares it", () => {
    expect(webmcpAnnotations({ effect: "read", hints: READS, untrustedContent: true })).toEqual({ readOnlyHint: true, untrustedContentHint: true });
    expect(webmcpAnnotations({ effect: "read", hints: READS, untrustedContent: false })).toEqual({ readOnlyHint: true });
  });

  it("leave what MCP lists as it was: a tool's MCP annotations know nothing of them", () => {
    expect(toolAnnotations({ title: "List reviews", hints: READS, ...{ untrustedContent: true } })).toEqual({ title: "List reviews", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  });
});

describe("the WebMCP bridge and tool metadata", () => {
  const TOKEN = "a".repeat(64);
  /** What a page's script registers, on a modelContext that records it. */
  function registered(tools: ToolRegistry<Ctx>, page?: string): Record<string, unknown>[] {
    const script = bridgeScript(tools, "/w/abc/stays", TOKEN, page);
    const seen: Record<string, unknown>[] = [];
    runInContext(script.slice(script.indexOf(">") + 1, script.lastIndexOf("</script>")), createContext({ navigator: { modelContext: { registerTool: (t: Record<string, unknown>) => seen.push(t) } }, window: {} }));
    return seen;
  }

  it("registers every tool when the page names no kind, as every page did before", () => {
    expect(registered(registry()).map((t) => t.name)).toEqual(["get_stock", "search_stays", "book_stay", "get_seat_map"]);
  });

  it("registers only the tools that fit the page's kind", () => {
    expect(registered(registry(), "home").map((t) => t.name)).toEqual(["get_stock", "search_stays"]);
    expect(registered(registry(), "seat-map").map((t) => t.name)).toEqual(["get_stock", "search_stays", "get_seat_map"]);
    expect(bridgeScript(registry(), "/p", TOKEN, "home")).not.toContain("book_stay");
  });

  it("carries a described tool's title and its annotations in WebMCP's own words; an old tool is registered with the four fields it always was", () => {
    const [old, search, book] = registered(registry()) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
    expect(Object.keys(old).sort()).toEqual(["description", "execute", "inputSchema", "name"]);
    expect(search.title).toBe("Search stays");
    // A read only reads; a commit is consequential. None of MCP's own words (destructiveHint, openWorldHint, a title) is among them.
    expect(search.annotations).toEqual({ readOnlyHint: true });
    expect(book.annotations).toEqual({ readOnlyHint: false, consequentialHint: true });
    expect(Object.keys(search).sort()).toEqual(["annotations", "description", "execute", "inputSchema", "name", "title"]);
  });

  it("puts nothing about an old tool in the page that was not there before", () => {
    const old = new ToolRegistry<Ctx>().register({ name: "get_stock", description: "Stock of a SKU", input: { sku: z.string() }, handler: async () => ({}) });
    const config = /var cfg=(\{.*?\});var seq/.exec(bridgeScript(old, "/p", TOKEN))![1]!;
    expect(JSON.parse(config).tools).toEqual([{ name: "get_stock", description: "Stock of a SKU", inputSchema: { type: "object", properties: { sku: { type: "string" } }, required: ["sku"], additionalProperties: false } }]);
  });
});
