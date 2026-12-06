import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolRegistry } from "../tool-registry.js";
import { toolInputJsonSchema } from "../tool-schema.js";
import { addOverlayToolsets } from "./overlay-files.js";
import { OverlayError, overlaidToolset, toolsetOverlaySchema, type ToolsetOverlay } from "./overlay.js";
import { nativeToolset } from "./toolset.js";
import { Toolsets } from "./toolsets.js";

type Ctx = { workspaceId: string };
const READS = { readOnly: true, destructive: false, idempotent: true } as const;

/** What each handler was called with: an overlay changes what an agent reads, never what the site's code is handed. */
const calls: [string, unknown][] = [];
const own = () =>
  new ToolRegistry<Ctx>({ vertical: "travel" })
    .register({
      name: "search_stays", title: "Search stays", description: "Stays in a city.", effect: "read", hints: READS, errors: ["BAD_DATES"], pages: ["*"],
      input: { city: z.string().describe("the city"), checkIn: z.string().optional().describe("the first night") },
      examples: [{ input: { city: "Velmora", checkIn: "2027-06-16" }, output: { items: [] } }],
      handler: async (a) => (calls.push(["search_stays", a]), { items: [a.city] }),
    })
    .register({ name: "get_stay", title: "Get a stay", description: "One place to stay.", effect: "read", hints: READS, errors: ["NOT_FOUND"], pages: ["stay"], input: { stayId: z.string().describe("the place") }, handler: async (a) => (calls.push(["get_stay", a]), { id: a.stayId }) })
    .register({ name: "whoami", title: "Who am I", description: "Who is signed in.", effect: "read", hints: READS, errors: [], pages: ["*"], input: {}, handler: async () => ({ signedIn: false }) });

const overlay = (more: Partial<ToolsetOverlay> = {}): ToolsetOverlay => toolsetOverlaySchema.parse({ toolset: "plain@1", site: "stays", from: "native@1", title: "Plain words", summary: "The site's own tools, reworded.", ...more });
const from = () => nativeToolset(own());

describe("a toolset written as a file", () => {
  it("is the toolset it names with nothing changed, when it changes nothing: the same tools, the same rules, its own name", () => {
    const set = overlaidToolset(from(), overlay());
    expect([set.id, set.title, set.from, set.profile, set.serving]).toEqual(["plain@1", "Plain words", "native@1", "cuj-v2", "described"]);
    expect(set.tools.list()).toEqual(from().tools.list().map((tool) => expect.objectContaining({ name: tool.name, description: tool.description })));
    expect(set.tools.vertical).toBe("travel");
  });

  it("renames and rewords a tool and its arguments, and the site's code is still handed what it always was", async () => {
    const set = overlaidToolset(from(), overlay({ tools: { search_stays: { name: "search_lodging", title: "Search places to stay", description: "Places to stay in a city.", pages: ["home", "results"], schemaOrg: { action: "SearchAction", object: "LodgingBusiness" }, params: { city: { name: "location", description: "City." }, checkIn: { name: "checkinTime" } } } } }));
    const tool = set.tools.get("search_lodging");
    expect(tool).toMatchObject({ name: "search_lodging", title: "Search places to stay", description: "Places to stay in a city.", pages: ["home", "results"], schemaOrg: { action: "SearchAction", object: "LodgingBusiness" }, effect: "read", hints: READS, errors: ["BAD_DATES"] });
    expect(set.tools.get("search_stays")).toBeUndefined();
    // What an agent reads: the new names, the new words where given, the old where not.
    expect(toolInputJsonSchema(tool!).properties).toEqual({ location: { type: "string", description: "City." }, checkinTime: { type: "string", description: "the first night" } });
    expect(toolInputJsonSchema(tool!).required).toEqual(["location"]);
    // What the handler is handed: its own names.
    calls.length = 0;
    expect(await tool!.handler({ location: "Velmora", checkinTime: "2027-06-16" } as never, { workspaceId: "ws" })).toEqual({ items: ["Velmora"] });
    expect(calls).toEqual([["search_stays", { city: "Velmora", checkIn: "2027-06-16" }]]);
    // Its example reads in the new names too.
    expect(tool!.examples).toEqual([{ input: { location: "Velmora", checkinTime: "2027-06-16" }, output: { items: [] } }]);
    // The toolset it was made from is as it was.
    expect(Object.keys(toolInputJsonSchema(from().tools.get("search_stays")!).properties)).toEqual(["city", "checkIn"]);
  });

  it("leaves a tool out when told to, and every tool it does not mention when told that", () => {
    expect(overlaidToolset(from(), overlay({ tools: { whoami: false } })).tools.list().map((t) => t.name)).toEqual(["search_stays", "get_stay"]);
    expect(overlaidToolset(from(), overlay({ others: "drop", tools: { get_stay: {} } })).tools.list().map((t) => t.name)).toEqual(["get_stay"]);
  });

  // One file; each case has one thing wrong with it.
  it.each([
    ["a tool the toolset does not have", { tools: { book_stay: {} } }, /native@1 has no tool book_stay \(its tools: search_stays, get_stay, whoami\)/],
    ["an argument a tool does not take", { tools: { get_stay: { params: { roomId: { name: "accommodationId" } } } } }, /get_stay takes no roomId \(its arguments: stayId\)/],
    ["two arguments left with one name", { tools: { search_stays: { params: { city: { name: "checkIn" } } } } }, /two arguments of search_stays would be named checkIn/],
    ["two tools left with one name", { tools: { get_stay: { name: "whoami" } } }, /two tools would be named whoami/],
    ["no tool left at all", { others: "drop" as const }, /it leaves no tool at all/],
    ["another toolset than the one it is made from", { from: "common@1" }, /it is made from common@1, not native@1/],
  ])("refuses %s, saying what to change", (_what, more, why) => {
    expect(() => overlaidToolset(from(), overlay(more as Partial<ToolsetOverlay>))).toThrow(OverlayError);
    expect(() => overlaidToolset(from(), overlay(more as Partial<ToolsetOverlay>))).toThrow(why);
  });

  it("cannot change what a tool does: a file that names an effect, hints or a handler is not an overlay", () => {
    const base = { toolset: "plain@1", site: "stays", from: "native@1", title: "t", summary: "s" };
    expect(toolsetOverlaySchema.safeParse({ ...base, tools: { whoami: { effect: "commit" } } }).success).toBe(false);
    expect(toolsetOverlaySchema.safeParse({ ...base, tools: { whoami: { hints: { readOnly: false } } } }).success).toBe(false);
    expect(toolsetOverlaySchema.safeParse({ ...base, tools: { whoami: { consequential: false } } }).success).toBe(false);
    expect(toolsetOverlaySchema.safeParse({ ...base, serving: "envelope" }).success).toBe(false);
    expect(toolsetOverlaySchema.safeParse({ ...base, toolset: "plain" }).success).toBe(false);
  });
});

describe("a deployment's directory of toolsets", () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  /** A directory holding `files`: a path in it → what the file holds (an object is written as JSON). */
  function directory(files: Record<string, unknown>): string {
    const dir = mkdtempSync(join(tmpdir(), "toolsets-"));
    dirs.push(dir);
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), typeof content === "string" ? content : JSON.stringify(content));
    }
    return dir;
  }
  const file = (toolset: string, from: string, more: Record<string, unknown> = {}) => ({ toolset, site: "stays", from, title: toolset, summary: `${toolset}, from ${from}.`, ...more });
  const site = () => Toolsets.native("stays", own());

  it("adds each folder's file for this site, one made from another included, and no other site's", () => {
    const toolsets = site();
    const dir = directory({
      // Made from a toolset that is itself a file's, whatever order the folders are read in.
      "a-terse@1/stays.json": file("a-terse@1", "plain@1", { tools: { get_stay: false } }),
      "plain@1/stays.json": file("plain@1", "native@1", { tools: { whoami: false } }),
      "plain@1/tables.json": { ...file("plain@1", "native@1"), site: "tables" },
      "README.md": "what this directory is",
    });
    expect(addOverlayToolsets(toolsets, dir)).toEqual(["plain@1", "a-terse@1"]);
    expect(toolsets.list().map((set) => [set.id, set.from, set.tools.list().map((t) => t.name)])).toEqual([
      ["native@1", undefined, ["search_stays", "get_stay", "whoami"]],
      ["plain@1", "native@1", ["search_stays", "get_stay"]],
      ["a-terse@1", "plain@1", ["search_stays"]],
    ]);
  });

  it("adds nothing for a site no folder has a file for", () => {
    const toolsets = site();
    expect(addOverlayToolsets(toolsets, directory({ "plain@1/tables.json": { ...file("plain@1", "native@1"), site: "tables" } }))).toEqual([]);
    expect(toolsets.list().map((set) => set.id)).toEqual(["native@1"]);
  });

  // A deployment never starts serving half of what its files say: each of these stops the site at start-up.
  it.each([
    ["a directory that is not there", () => join(tmpdir(), "no-such-toolsets-directory"), /the toolsets directory .* is not there/],
    ["a folder that is not named as a toolset", () => directory({ "plain/stays.json": file("plain@1", "native@1") }), /a folder of the toolsets directory is named as a toolset/],
    ["a file that is not JSON", () => directory({ "plain@1/stays.json": "{ not json" }), /plain@1\/stays\.json: not JSON/],
    ["a file that is not an overlay", () => directory({ "plain@1/stays.json": { ...file("plain@1", "native@1"), tools: { whoami: { effect: "commit" } } } }), /plain@1\/stays\.json: tools\.whoami/],
    ["a file that says it is another toolset", () => directory({ "plain@1/stays.json": file("plain@2", "native@1") }), /it says it is plain@2, in the folder of plain@1/],
    ["a file that says it is for another site", () => directory({ "plain@1/stays.json": { ...file("plain@1", "native@1"), site: "tables" } }), /it says it is for tables/],
    ["a toolset the site already publishes", () => directory({ "native@1/stays.json": file("native@1", "native@1") }), /holds a toolset native@1, which the site already publishes: a definition that changes is a new version/],
    ["a file made from a toolset that is not there", () => directory({ "plain@1/stays.json": file("plain@1", "common@1") }), /plain@1 is made from common@1, which this site does not publish \(it publishes native@1\)/],
    ["two files made from each other", () => directory({ "a@1/stays.json": file("a@1", "b@1"), "b@1/stays.json": file("b@1", "a@1") }), /a@1 is made from b@1; b@1 is made from a@1/],
  ])("refuses %s", (_what, dir, why) => {
    expect(() => addOverlayToolsets(site(), dir())).toThrow(OverlayError);
    expect(() => addOverlayToolsets(site(), dir())).toThrow(why);
  });
});
