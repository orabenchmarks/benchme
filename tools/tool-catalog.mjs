#!/usr/bin/env node
/**
 * tool-catalog — one catalog file per cuj-v2 site: every tool's name, title,
 * description, effect, hints, schemas, error codes and the pages it is
 * registered on (docs/scenarios/cuj-v2-design.md, section 7, rule 11).
 *
 *   npm run build && node tools/tool-catalog.mjs            # writes compose/specs/tools/<site>.json
 *   npm run build && node tools/tool-catalog.mjs --check    # exit 1 when a file is not what the code gives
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
 * @benchme/site-kit). The registry is turned into the catalog by the kit's
 * own `toolCatalog(site, registry)`, which refuses tools that are not ready
 * for one (metadata missing, an input field not described, a "$ref" …).
 *
 * A site whose app is not in the repository yet is skipped, so the tool runs,
 * and writes nothing, before the first site lands. A site that is there and
 * not built, or exports no `toolCatalog`, is a failure: a catalog that was
 * never read is not a clean one.
 *
 * The directory is this tool's: --check also fails for a .json file in it
 * that no site gives. Writing removes one that carries a site's name (a site
 * whose app is gone), and refuses to go on over any other, which someone put
 * there by hand: nothing a person wrote is deleted.
 *
 * Options, for tests: --apps <dir> (default apps), --out <dir> (default
 * compose/specs/tools), --sites a,b.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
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
const named = option("sites", null);
const sites = named !== null ? named.split(",").map((s) => s.trim()).filter(Boolean) : [...(await built("packages/scenarios/dist/index.js")).CUJ2_SITES];

const problems = [];
/** site → the text its catalog file should hold. */
const expected = new Map();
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
  let registry;
  try {
    const mod = await import(pathToFileURL(module).href);
    if (typeof mod.toolCatalog !== "function") {
      problems.push(`${site}: dist/mcp/tools.js exports no toolCatalog() — export one that returns the site's whole registry (registerKitTools(siteTools(), listingOnly()))`);
      continue;
    }
    registry = mod.toolCatalog();
  } catch (err) {
    problems.push(`${site}: its toolCatalog() did not load or threw — ${err instanceof Error ? err.message : err}`);
    continue;
  }
  if (typeof registry?.list !== "function" || registry.list().length === 0) {
    problems.push(`${site}: its toolCatalog() gave no tools (it returns the site's ToolRegistry)`);
    continue;
  }
  try {
    expected.set(site, kit.catalogText(kit.toolCatalog(site, registry)));
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }
}

/** The catalog files in the directory now, by site. */
const onDisk = existsSync(outDir) ? readdirSync(outDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length)) : [];
const stale = onDisk.filter((site) => !expected.has(site));
const drifted = [...expected].filter(([site, text]) => !existsSync(join(outDir, `${site}.json`)) || readFileSync(join(outDir, `${site}.json`), "utf8") !== text).map(([site]) => site);

if (problems.length > 0) {
  for (const problem of problems) console.error(`tool-catalog: ${problem}`);
  process.exit(1);
}

const counted = `${expected.size} site${expected.size === 1 ? "" : "s"}${waiting.length > 0 ? `; not in the repository yet: ${waiting.join(", ")}` : ""}`;
if (check) {
  if (drifted.length > 0 || stale.length > 0) {
    for (const site of drifted) console.error(`tool-catalog: ${join(outDir, `${site}.json`)} is not what ${site}'s tools give — node tools/tool-catalog.mjs`);
    for (const site of stale) console.error(`tool-catalog: ${join(outDir, `${site}.json`)} is the catalog of no site — node tools/tool-catalog.mjs removes it`);
    process.exit(1);
  }
  console.log(`tool catalogs match the code (${counted})`);
} else {
  const foreign = stale.filter((name) => !sites.includes(name));
  if (foreign.length > 0) fail(`${foreign.map((name) => join(outDir, `${name}.json`)).join(", ")}: not the catalog of any site, and not this tool's to remove — move it out of ${outDir}`);
  if (expected.size > 0) mkdirSync(outDir, { recursive: true });
  for (const [site, text] of expected) writeFileSync(join(outDir, `${site}.json`), text);
  for (const site of stale) rmSync(join(outDir, `${site}.json`));
  console.log(`tool catalogs written: ${drifted.length} changed, ${stale.length} removed (${counted})`);
}
