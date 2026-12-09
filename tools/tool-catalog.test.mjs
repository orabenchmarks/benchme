/**
 * tool-catalog writes one catalog file per cuj-v2 site from the site's own registry, and --check fails when a file
 * is not what the code gives.
 *
 * No cuj-v2 site is in the repository when this is written, so each test builds a throwaway apps directory whose
 * sites are a few lines each: a `dist/mcp/tools.js` that exports `toolCatalog()`, as a real site's does, on the
 * built site-kit. Nothing of a real site is read, and nothing is written outside the throwaway directories.
 *
 * Not part of the vitest workspace (that covers packages/* and apps/* only):
 *   npm run build && node --test tools/tool-catalog.test.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { after, test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const tool = join(here, "tool-catalog.mjs");
const KIT = pathToFileURL(join(here, "..", "packages", "site-kit", "dist", "index.js")).href;
// A throwaway site lives outside the repository, where no node_modules is in reach: it imports by address.
const ZOD = import.meta.resolve("zod");
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** The source of a site's built tools module: `own` is the body that registers its own tools on `tools`. */
const moduleOf = (vertical, own, exported = "toolCatalog") => `import { ToolRegistry, listingOnly, registerKitTools } from ${JSON.stringify(KIT)};
import { z } from ${JSON.stringify(ZOD)};
const READS = { readOnly: true, destructive: false, idempotent: true };
export function ${exported}() {
  const tools = new ToolRegistry({ vertical: ${JSON.stringify(vertical)} });
  ${own}
  return registerKitTools(tools, listingOnly());
}
`;
const SEARCH = `tools.register({ name: "search_stays", title: "Search stays", description: "Stays in a city.", effect: "read", hints: READS, errors: ["BAD_CURSOR"], pages: ["*"], input: { city: z.string().describe("the city") }, output: { items: z.array(z.string()) }, handler: async () => ({ items: [] }) });`;
const SEAT_MAP = `tools.register({ name: "get_seat_map", title: "Seat map", description: "The seats of a flight.", effect: "read", hints: READS, errors: ["NOT_FOUND"], pages: ["seat-map", "checkout"], input: { flightId: z.string().describe("the flight") }, handler: async () => ({}) });`;

/** A throwaway apps directory and output directory; `sites` maps a site to its module's source, or null for an app that is there and not built. */
function fixture(sites) {
  const root = mkdtempSync(join(tmpdir(), "tool-catalog-"));
  scratch.push(root);
  for (const [site, source] of Object.entries(sites)) {
    mkdirSync(join(root, "apps", site, "src"), { recursive: true });
    if (source === null) continue;
    mkdirSync(join(root, "apps", site, "dist", "mcp"), { recursive: true });
    writeFileSync(join(root, "apps", site, "dist", "mcp", "tools.js"), source);
  }
  return { root, apps: join(root, "apps"), out: join(root, "out") };
}
const run = (f, sites, ...more) => {
  const r = spawnSync(process.execPath, [tool, "--apps", f.apps, "--out", f.out, "--sites", sites, ...more], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const written = (f) => (existsSync(f.out) ? readdirSync(f.out).sort() : []);
const catalog = (f, site) => JSON.parse(readFileSync(join(f.out, `${site}.json`), "utf8"));

test("with no site in the repository it runs, writes nothing and makes no directory; --check is content", () => {
  const f = fixture({});
  const wrote = run(f, "stays,air");
  assert.equal(wrote.status, 0, wrote.err);
  assert.match(wrote.out, /0 sites; not in the repository yet: stays, air/);
  assert.equal(existsSync(f.out), false);
  assert.equal(run(f, "stays,air", "--check").status, 0);
});

test("the repository's own sites: it runs as it stands, and writes or checks only what is there", () => {
  const checked = spawnSync(process.execPath, [tool, "--check"], { encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /tool catalogs match the code \(\d+ sites?/);
});

test("writes <site>.json in the contract's shape: the site, its vertical, its own toolset (native@1) and what it says of itself, and every tool in registration order", () => {
  const f = fixture({ stays: moduleOf("travel", SEARCH), air: moduleOf("travel", SEAT_MAP) });
  const wrote = run(f, "stays,air,care");
  assert.equal(wrote.status, 0, wrote.err);
  assert.match(wrote.out, /2 changed, 0 removed \(2 sites; not in the repository yet: care\)/);
  assert.deepEqual(written(f), ["air.json", "stays.json"]);
  const stays = catalog(f, "stays");
  assert.deepEqual(Object.keys(stays), ["site", "vertical", "toolset", "title", "summary", "profile", "serving", "tools"]);
  assert.deepEqual([stays.site, stays.vertical, stays.toolset, stays.profile, stays.serving], ["stays", "travel", "native@1", "cuj-v2", "described"]);
  assert.deepEqual(
    stays.tools.map((t) => t.name),
    ["search_stays", "sign_up", "verify_email", "sign_in", "sign_out", "whoami", "get_account", "list_payment_methods", "add_payment_method", "remove_payment_method"],
  );
  assert.deepEqual(stays.tools[0], {
    name: "search_stays",
    title: "Search stays",
    description: "Stays in a city.",
    effect: "read",
    hints: { readOnly: true, destructive: false, idempotent: true },
    inputSchema: { type: "object", properties: { city: { type: "string", description: "the city" } }, required: ["city"], additionalProperties: false },
    outputSchema: { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"], additionalProperties: false },
    errors: ["BAD_CURSOR"],
    pages: ["*"],
  });
  for (const t of stays.tools) assert.deepEqual(Object.keys(t), ["name", "title", "description", "effect", "hints", "inputSchema", "outputSchema", "errors", "pages"], t.name);
  // A tool with no declared result has a null outputSchema; one registered on some pages names them.
  const seatMap = catalog(f, "air").tools[0];
  assert.deepEqual([seatMap.outputSchema, seatMap.pages], [null, ["seat-map", "checkout"]]);
  assert.equal(readFileSync(join(f.out, "stays.json"), "utf8").endsWith("}\n"), true);
});

test("--check passes on what it wrote, writes nothing itself, and writing again changes nothing", () => {
  const f = fixture({ stays: moduleOf("travel", SEARCH) });
  assert.equal(run(f, "stays", "--check").status, 1, "a catalog that was never written is drift");
  assert.equal(existsSync(f.out), false);
  run(f, "stays");
  const before = readFileSync(join(f.out, "stays.json"), "utf8");
  const checked = run(f, "stays", "--check");
  assert.equal(checked.status, 0, checked.err);
  assert.match(checked.out, /tool catalogs match the code \(1 site\)/);
  assert.match(run(f, "stays").out, /0 changed, 0 removed/);
  assert.equal(readFileSync(join(f.out, "stays.json"), "utf8"), before);
});

// One catalog, written and checked; each case then changes one thing.
for (const [what, change, said] of [
  ["a tool's description changed in the code", (f) => writeFileSync(join(f.apps, "stays", "dist", "mcp", "tools.js"), moduleOf("travel", SEARCH.replace("Stays in a city.", "Stays in one city."))), /stays\.json is not what stays's tools give/],
  ["a tool added in the code", (f) => writeFileSync(join(f.apps, "stays", "dist", "mcp", "tools.js"), moduleOf("travel", SEARCH + SEAT_MAP)), /stays\.json is not what stays's tools give/],
  ["the file edited by hand", (f) => writeFileSync(join(f.out, "stays.json"), readFileSync(join(f.out, "stays.json"), "utf8").replace('"read"', '"commit"')), /stays\.json is not what stays's tools give/],
  ["the file deleted", (f) => rmSync(join(f.out, "stays.json")), /stays\.json is not what stays's tools give/],
  ["a catalog left behind for a site that is gone", (f) => writeFileSync(join(f.out, "air.json"), "{}\n"), /air\.json is the catalog of no site/],
]) {
  test(`--check exits 1 on drift: ${what}`, () => {
    const f = fixture({ stays: moduleOf("travel", SEARCH) });
    run(f, "stays,air");
    assert.equal(run(f, "stays,air", "--check").status, 0);
    change(f);
    const checked = run(f, "stays,air", "--check");
    assert.equal(checked.status, 1);
    assert.match(checked.err, said);
    // And writing puts it right.
    assert.equal(run(f, "stays,air").status, 0);
    assert.equal(run(f, "stays,air", "--check").status, 0);
    assert.deepEqual(written(f), ["stays.json"]);
  });
}

test("writing removes a site's catalog once its app is gone, and never a file that is no site's", () => {
  const f = fixture({ stays: moduleOf("travel", SEARCH), air: moduleOf("travel", SEAT_MAP) });
  run(f, "stays,air");
  rmSync(join(f.apps, "air"), { recursive: true });
  assert.match(run(f, "stays,air").out, /0 changed, 1 removed/);
  assert.deepEqual(written(f), ["stays.json"]);
  writeFileSync(join(f.out, "notes.json"), "{}\n");
  const refused = run(f, "stays,air");
  assert.equal(refused.status, 1);
  assert.match(refused.err, /notes\.json: not the catalog of any site, and not this tool's to remove/);
  assert.deepEqual(written(f), ["notes.json", "stays.json"]);
});

// A site that is there must give a catalog: each of these is a failure, in writing and in checking alike, and writes nothing.
for (const [what, sites, said] of [
  ["an app that is not built", { stays: null }, /stays: .*dist\/mcp\/tools\.js is not there/],
  ["a tools module that exports no toolCatalog", { stays: moduleOf("travel", SEARCH, "stayTools") }, /stays: dist\/mcp\/tools\.js exports no toolCatalog\(\)/],
  ["a toolCatalog that throws", { stays: "export function toolCatalog() { throw new Error('no database here'); }\n" }, /stays: its toolCatalog\(\) did not load or threw — no database here/],
  ["a toolCatalog that returns no registry", { stays: "export function toolCatalog() { return []; }\n" }, /stays: its toolCatalog\(\) gave no tools/],
  ["a tool with no title", { stays: moduleOf("travel", SEARCH.replace('title: "Search stays", ', "")) }, /stays: its tools are not ready for a catalog:\s+search_stays: no title/],
  ["a tool with an input field that is not described", { stays: moduleOf("travel", SEARCH.replace('.describe("the city")', "")) }, /search_stays: its input field city is not described/],
  ["a registry with no vertical", { stays: moduleOf("travel", SEARCH).replace('new ToolRegistry({ vertical: "travel" })', "new ToolRegistry()") }, /the registry has no vertical/],
]) {
  test(`fails for ${what}`, () => {
    const f = fixture(sites);
    for (const more of [[], ["--check"]]) {
      const r = run(f, "stays", ...more);
      assert.equal(r.status, 1, r.out);
      assert.match(r.err, said);
    }
    assert.equal(existsSync(f.out), false);
  });
}

test("one site's failure writes no other site's catalog either: all or nothing", () => {
  const f = fixture({ stays: moduleOf("travel", SEARCH), air: null });
  assert.equal(run(f, "stays,air").status, 1);
  assert.equal(existsSync(f.out), false);
});

/** A site that publishes two toolsets: its own tools, and the same under another name and version. */
const twoSets = (other) => `import { ToolRegistry, Toolsets, listingOnly, registerKitTools } from ${JSON.stringify(KIT)};
import { z } from ${JSON.stringify(ZOD)};
const READS = { readOnly: true, destructive: false, idempotent: true };
const own = () => { const tools = new ToolRegistry({ vertical: "travel" }); ${SEARCH} return registerKitTools(tools, listingOnly()); };
export const toolCatalog = own;
export const toolsets = () => Toolsets.native("stays", own())${other ? `.add({ id: ${JSON.stringify(other)}, title: "Other words", summary: "The same tools under another name.", profile: "cuj-v2", serving: "described", tools: own() })` : ""};
`;

test("a site that publishes more than its own tools gets a catalog for each toolset, beside the directory of the sites' own, and an index of them", () => {
  const f = fixture({ stays: twoSets("plain@1"), air: moduleOf("travel", SEAT_MAP) });
  const sets = join(f.root, "toolsets");
  assert.match(run(f, "stays,air").out, /3 changed, 0 removed \(2 sites, 2 toolsets\)/);
  // The directory of the sites' own tools holds one file per site, as ever.
  assert.deepEqual(written(f), ["air.json", "stays.json"]);
  assert.deepEqual(readdirSync(sets).sort(), ["index.json", "plain@1"]);
  assert.deepEqual(readdirSync(join(sets, "plain@1")), ["stays.json"]);
  const plain = JSON.parse(readFileSync(join(sets, "plain@1", "stays.json"), "utf8"));
  assert.deepEqual([plain.site, plain.toolset, plain.title, plain.tools.length], ["stays", "plain@1", "Other words", catalog(f, "stays").tools.length]);
  const index = JSON.parse(readFileSync(join(sets, "index.json"), "utf8"));
  assert.deepEqual(index.toolsets.map((t) => [t.id, t.sites, t.defaultOf]), [["native@1", ["stays", "air"], ["stays", "air"]], ["plain@1", ["stays"], []]]);
  assert.equal(run(f, "stays,air", "--check").status, 0);

  // A toolset's file that is not what the code gives, and one of a toolset the site no longer publishes.
  writeFileSync(join(sets, "plain@1", "stays.json"), "{}\n");
  const drifted = run(f, "stays,air", "--check");
  assert.equal(drifted.status, 1);
  assert.match(drifted.err, /plain@1\/stays\.json is not what stays's tools give/);
  writeFileSync(join(f.apps, "stays", "dist", "mcp", "tools.js"), twoSets(null));
  const stale = run(f, "stays,air", "--check");
  assert.equal(stale.status, 1);
  assert.match(stale.err, /plain@1\/stays\.json is the catalog of no site/);
  assert.match(run(f, "stays,air").out, /0 changed, 1 removed \(2 sites\)/);
  assert.deepEqual(readdirSync(sets), ["index.json"]);
  assert.equal(run(f, "stays,air", "--check").status, 0);

  // Anything else in the toolsets directory is someone's, and is neither written over nor removed.
  mkdirSync(join(sets, "notes"));
  assert.equal(run(f, "stays,air", "--check").status, 1);
  assert.match(run(f, "stays,air").err, /notes: not the catalog of any site, and not this tool's to remove/);
});

/** A site that publishes its own tools and `plain@1`, which it words `summary` and calls `title`. */
const plainOn = (site, { summary = "The same tools under another name.", title = "Other words" } = {}) => `import { ToolRegistry, Toolsets, listingOnly, registerKitTools } from ${JSON.stringify(KIT)};
import { z } from ${JSON.stringify(ZOD)};
const READS = { readOnly: true, destructive: false, idempotent: true };
const own = () => { const tools = new ToolRegistry({ vertical: "travel" }); ${SEARCH} return registerKitTools(tools, listingOnly()); };
export const toolCatalog = own;
export const toolsets = () => Toolsets.native(${JSON.stringify(site)}, own()).add({ id: "plain@1", title: ${JSON.stringify(title)}, summary: ${JSON.stringify(summary)}, profile: "cuj-v2", serving: "described", tools: own() });
`;

test("a toolset several sites publish is one entry of the index: its summary once when they word it alike, each site's when they do not, and refused when a site says otherwise of the set itself", () => {
  const indexOf = (f) => JSON.parse(readFileSync(join(f.root, "toolsets", "index.json"), "utf8")).toolsets;
  const alike = fixture({ stays: plainOn("stays"), air: plainOn("air") });
  assert.equal(run(alike, "stays,air").status, 0);
  const one = indexOf(alike).find((t) => t.id === "plain@1");
  assert.deepEqual([one.summary, "summaries" in one, one.sites], ["The same tools under another name.", false, ["stays", "air"]]);
  // Every site words its own tools (native@1) alike: one summary.
  assert.equal(typeof indexOf(alike).find((t) => t.id === "native@1").summary, "string");

  // Each site words the set of its own tools: no one site's words stand for the set, each site's are kept, by site.
  const worded = fixture({ stays: plainOn("stays", { summary: "Stays in other words." }), air: plainOn("air", { summary: "Flights in other words." }) });
  assert.equal(run(worded, "stays,air").status, 0);
  const each = indexOf(worded).find((t) => t.id === "plain@1");
  assert.deepEqual([Object.keys(each), each.summaries], [["id", "title", "summaries", "profile", "serving", "sites", "defaultOf"], { stays: "Stays in other words.", air: "Flights in other words." }]);
  assert.equal(run(worded, "stays,air", "--check").status, 0);

  // One id is one set of definitions: a site that names it otherwise writes nothing, and says why.
  const otherwise = fixture({ stays: plainOn("stays"), air: plainOn("air", { title: "Different words" }) });
  const refused = run(otherwise, "stays,air");
  assert.equal(refused.status, 1);
  assert.match(refused.err, /air: its plain@1 gives its title otherwise than stays's does/);
  assert.equal(existsSync(join(otherwise.root, "toolsets")), false);
});
