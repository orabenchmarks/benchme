#!/usr/bin/env node
/**
 * tool-catalog — one catalog file per toolset of each cuj-v2 site: every tool's
 * name, title, description, effect, hints, schemas, error codes and the pages
 * it is registered on (docs/scenarios/cuj-v2-design.md, section 7, rule 11;
 * docs/toolsets.md).
 *
 *   npm run build && node tools/tool-catalog.mjs            # writes compose/specs/tools/
 *   npm run build && node tools/tool-catalog.mjs --check    # exit 1 when a file is not what the code gives
 *
 * What it writes:
 *
 *   compose/specs/tools/<site>.json                        the site's default toolset (native@1): one file per site, as ever
 *   compose/specs/toolsets/<name>@<version>/<site>.json    every other toolset the site's code publishes
 *   compose/specs/toolsets/index.json                      each toolset, what its sites say of it, and the sites that have it
 *
 * The files are generated from the code, never edited: they are what another
 * set of tool definitions for the same site is compared against, and what a
 * reviewer reads to see a tool change.
 *
 * How a site is found. The sites are the scenario's (`CUJ2_SITES`, from the
 * built @benchme/scenarios), or `--sites a,b`. For each, the tool imports
 * apps/<site>/dist/mcp/tools.js (the module tools/mcp-tool-schemas.mjs reads)
 * and calls its exported `toolCatalog()`, which returns the site's whole
 * ToolRegistry as it is served: its own tools and the kit's, built with
 * nothing behind them (`registerKitTools(siteTools(), listingOnly())`, from
 * @benchme/site-kit). A site that publishes more than its own tools also
 * exports `toolsets()`, its whole Toolsets built the same way, and that is
 * read instead. Each toolset is turned into its catalog by the kit's own
 * `toolCatalog(site, toolset)`, which refuses one its own profile finds an
 * error in (metadata missing, a "$ref", a verb outside the vocabulary …).
 *
 * A site whose app is not in the repository yet is skipped, so the tool runs,
 * and writes nothing, before the first site lands. A site that is there and
 * not built, or exports no `toolCatalog`, is a failure: a catalog that was
 * never read is not a clean one.
 *
 * The two directories are this tool's: --check also fails for a .json file
 * in one, or in a toolset's folder, that no site gives. Writing removes one
 * that carries a site's name (a site whose app is gone, a toolset a site no
 * longer publishes), and refuses to go on over anything else, which someone
 * put there by hand: nothing a person wrote is deleted.
 *
 * Options, for tests: --apps <dir> (default apps), --out <dir> (default
 * compose/specs/tools), --toolsets-out <dir> (default: toolsets, beside
 * --out), --sites a,b.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] !== undefined ? args[at + 1] : fallback;
};

const fail = (message) => {
  console.error(`tool-catalog: ${message}`);
  process.exit(1);
};

/** A built package of this repository, or a failure that says to build. */
async function built(path) {
  const file = join(ROOT, path);
  if (!existsSync(file)) fail(`${path} is not built — npm run build`);
  return import(pathToFileURL(file).href);
}

const kit = await built("packages/site-kit/dist/index.js");
const check = flag("check");
const appsDir = resolve(option("apps", join(ROOT, "apps")));
const outDir = resolve(option("out", join(ROOT, "compose", "specs", "tools")));
const setsDir = resolve(option("toolsets-out", join(dirname(outDir), "toolsets")));
const named = option("sites", null);
const sites = named !== null ? named.split(",").map((s) => s.trim()).filter(Boolean) : [...(await built("packages/scenarios/dist/index.js")).CUJ2_SITES];

const problems = [];
/** A file's whole path → the text it should hold. */
const expected = new Map();
/** A toolset's id → what it says of itself and the sites that have it, for the index. */
const index = new Map();
const INDEX = join(setsDir, "index.json");
const waiting = [];
for (const site of sites) {
  const app = join(appsDir, site);
  if (!existsSync(app)) {
    waiting.push(site);
    continue;
  }
  const module = join(app, "dist", "mcp", "tools.js");
  if (!existsSync(module)) {
    problems.push(`${site}: ${join("apps", site, "dist/mcp/tools.js")} is not there — npm run build (a site's tools are in src/mcp/tools.ts)`);
    continue;
  }
  let toolsets;
  try {
    const mod = await import(pathToFileURL(module).href);
    if (typeof mod.toolsets === "function") toolsets = mod.toolsets();
    else if (typeof mod.toolCatalog === "function") {
      const registry = mod.toolCatalog();
      if (typeof registry?.list !== "function" || registry.list().length === 0) {
        problems.push(`${site}: its toolCatalog() gave no tools (it returns the site's ToolRegistry)`);
        continue;
      }
      toolsets = kit.Toolsets.native(site, registry);
    } else {
      problems.push(`${site}: dist/mcp/tools.js exports no toolCatalog() — export one that returns the site's whole registry (registerKitTools(siteTools(), listingOnly()))`);
      continue;
    }
  } catch (err) {
    problems.push(`${site}: its toolCatalog() did not load or threw — ${err instanceof Error ? err.message : err}`);
    continue;
  }
  if (typeof toolsets?.list !== "function" || toolsets.list().length === 0) {
    problems.push(`${site}: its toolsets() gave no toolset (it returns the site's Toolsets)`);
    continue;
  }
  for (const set of toolsets.list()) {
    try {
      const text = kit.catalogText(kit.toolCatalog(site, set));
      expected.set(set.id === toolsets.defaultId ? join(outDir, `${site}.json`) : join(setsDir, set.id, `${site}.json`), text);
      // One toolset id names one set of definitions wherever it is published: every site that publishes it says the
      // same of it, but its summary, which each site words of its own tools.
      const { summary, ...identity } = kit.infoOf(set);
      const entry = index.get(set.id) ?? { identity, summaries: new Map(), sites: [], defaultOf: [] };
      const differs = [...new Set([...Object.keys(entry.identity), ...Object.keys(identity)])].filter((key) => JSON.stringify(entry.identity[key]) !== JSON.stringify(identity[key]));
      if (differs.length > 0) {
        problems.push(`${site}: its ${set.id} gives its ${differs.join(", ")} otherwise than ${entry.sites[0]}'s does — one toolset id names one set of definitions on every site that publishes it`);
        continue;
      }
      entry.summaries.set(site, summary);
      entry.sites.push(site);
      if (set.id === toolsets.defaultId) entry.defaultOf.push(site);
      index.set(set.id, entry);
    } catch (err) {
      problems.push(err instanceof Error ? err.message : String(err));
    }
  }
}
/**
 * A toolset in the index: what every site that publishes it says of it alike, its summary once when they all word it
 * alike and each site's (`summaries`) when they do not, so no one site's words stand for the others', and the sites.
 */
function indexEntry({ identity, summaries, sites, defaultOf }) {
  const { id, title, ...rest } = identity;
  const said = [...new Set(summaries.values())];
  return { id, title, ...(said.length === 1 ? { summary: said[0] } : { summaries: Object.fromEntries(summaries) }), ...rest, sites, defaultOf };
}
if (expected.size > 0) expected.set(INDEX, `${JSON.stringify({ toolsets: [...index.values()].map(indexEntry) }, null, 2)}\n`);

/** What the two directories hold now: every .json file (a site's catalog, the index, a toolset's site), and anything else, which is `foreign`. */
const onDisk = [];
const foreign = [];
if (existsSync(outDir)) for (const name of readdirSync(outDir).sort()) if (name.endsWith(".json")) onDisk.push(join(outDir, name));
if (existsSync(setsDir)) {
  for (const name of readdirSync(setsDir).sort()) {
    const path = join(setsDir, name);
    if (statSync(path).isDirectory()) {
      if (!/^[a-z][a-z0-9-]*@\d+(\.\d+){0,2}$/.test(name)) foreign.push(path);
      else for (const file of readdirSync(path).sort()) (file.endsWith(".json") ? onDisk : foreign).push(join(path, file));
    } else (path === INDEX ? onDisk : foreign).push(path);
  }
}
const siteOf = (file) => basename(file, ".json");
const stale = onDisk.filter((file) => !expected.has(file));
const drifted = [...expected].filter(([file, text]) => !existsSync(file) || readFileSync(file, "utf8") !== text).map(([file]) => file);

if (problems.length > 0) {
  for (const problem of problems) console.error(`tool-catalog: ${problem}`);
  process.exit(1);
}

const sitesWritten = new Set([...expected.keys()].filter((file) => file !== INDEX).map(siteOf)).size;
const counted = `${sitesWritten} site${sitesWritten === 1 ? "" : "s"}${index.size > 1 ? `, ${index.size} toolsets` : ""}${waiting.length > 0 ? `; not in the repository yet: ${waiting.join(", ")}` : ""}`;
if (check) {
  if (drifted.length > 0 || stale.length > 0 || foreign.length > 0) {
    for (const file of drifted) console.error(`tool-catalog: ${file} is not what ${file === INDEX ? "the sites' toolsets give" : `${siteOf(file)}'s tools give`} — node tools/tool-catalog.mjs`);
    for (const file of stale) console.error(`tool-catalog: ${file} is the catalog of no site — node tools/tool-catalog.mjs removes it`);
    for (const file of foreign) console.error(`tool-catalog: ${file} is not a catalog — move it out of ${setsDir}`);
    process.exit(1);
  }
  console.log(`tool catalogs match the code (${counted})`);
} else {
  const notOurs = [...foreign, ...stale.filter((file) => file !== INDEX && !sites.includes(siteOf(file)))];
  if (notOurs.length > 0) fail(`${notOurs.join(", ")}: not the catalog of any site, and not this tool's to remove — move it out of ${dirname(notOurs[0]) === outDir ? outDir : setsDir}`);
  for (const [file, text] of expected) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  for (const file of stale) {
    rmSync(file);
    const folder = dirname(file);
    if (folder !== outDir && folder !== setsDir && readdirSync(folder).length === 0) rmdirSync(folder);
  }
  if (existsSync(setsDir) && readdirSync(setsDir).length === 0) rmdirSync(setsDir);
  // The count is of catalogs: the index follows from them, and is not one.
  console.log(`tool catalogs written: ${drifted.filter((file) => file !== INDEX).length} changed, ${stale.length} removed (${counted})`);
}
