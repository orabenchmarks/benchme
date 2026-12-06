#!/usr/bin/env node
/**
 * toolset-lint — every toolset of every cuj-v2 site, held to the rules it says it follows (docs/toolsets.md).
 *
 *   npm run build && node tools/toolset-lint.mjs                       # each toolset against its own profile
 *   npm run build && node tools/toolset-lint.mjs --as webmcp-common    # every toolset against one profile
 *   npm run build && node tools/toolset-lint.mjs --sites stays --json
 *
 * For each site and toolset it prints what the profile finds (errors, then warnings), and what the site's pages
 * would register: the heaviest kind of page, by tools and by tokens (a quarter of the characters of what a browser
 * is handed for each tool). It exits 1 when a toolset breaks a rule of its OWN profile: a toolset is never served
 * against the rules it claims.
 *
 * `--as <profile>` is a report, not a gate: it shows what another set of conventions would say of a toolset that
 * was written to different ones (the sites' own tools against the WebMCP common-tools practices, say), and always
 * exits 0.
 *
 * The toolsets are read as tools/tool-catalog.mjs reads them: from apps/<site>/dist/mcp/tools.js, its `toolsets()`
 * when it exports one, else its `toolCatalog()` as the site's own tools. Toolsets a deployment keeps as files are
 * linted where they are served: `--dir <toolsets directory>` adds them.
 */
import { existsSync } from "node:fs";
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
  console.error(`toolset-lint: ${message}`);
  process.exit(1);
};
async function built(path) {
  const file = join(ROOT, path);
  if (!existsSync(file)) fail(`${path} is not built — npm run build`);
  return import(pathToFileURL(file).href);
}

const kit = await built("packages/site-kit/dist/index.js");
const profiles = kit.profiles();
const as = option("as", null);
if (as !== null && !profiles.get(as)) fail(`no profile "${as}" (there are: ${profiles.list().map((p) => p.key).join(", ")})`);
const appsDir = resolve(option("apps", join(ROOT, "apps")));
const dir = option("dir", null);
const named = option("sites", null);
const sites = named !== null ? named.split(",").map((s) => s.trim()).filter(Boolean) : [...(await built("packages/scenarios/dist/index.js")).CUJ2_SITES];

const report = [];
for (const site of sites) {
  const module = join(appsDir, site, "dist", "mcp", "tools.js");
  if (!existsSync(module)) fail(`${join("apps", site, "dist/mcp/tools.js")} is not there — npm run build`);
  const mod = await import(pathToFileURL(module).href);
  const toolsets = typeof mod.toolsets === "function" ? mod.toolsets() : kit.Toolsets.native(site, mod.toolCatalog());
  if (dir !== null) kit.addOverlayToolsets(toolsets, resolve(dir));
  for (const set of toolsets.list()) {
    const findings = kit.lintToolset(set, profiles, as ?? undefined);
    const loads = kit.pageLoads(set);
    const heaviest = [...loads].sort((a, b) => b.tokens - a.tokens)[0];
    report.push({
      site,
      toolset: set.id,
      profile: as ?? set.profile,
      tools: set.tools.list().length,
      tokens: set.tools.list().reduce((sum, tool) => sum + kit.registrationTokens(tool, set.serving === "envelope"), 0),
      heaviestPage: heaviest,
      pagesOverBudget: loads.filter((load) => load.tools > kit.BUDGETS.toolsPerPage || load.tokens > kit.BUDGETS.tokensPerPage).length,
      pages: loads.length,
      errors: findings.filter((f) => f.level === "error"),
      warnings: findings.filter((f) => f.level === "warning"),
    });
  }
}

if (flag("json")) console.log(JSON.stringify(report, null, 2));
else {
  for (const r of report) {
    console.log(`${r.site} · ${r.toolset} · ${r.profile}: ${r.tools} tools, about ${r.tokens} tokens in all; heaviest page "${r.heaviestPage.page}" registers ${r.heaviestPage.tools} tools, about ${r.heaviestPage.tokens} tokens; ${r.errors.length} errors, ${r.warnings.length} warnings`);
    if (!flag("quiet")) for (const f of [...r.errors, ...r.warnings]) console.log(`  ${f.level === "error" ? "error  " : "warning"} ${f.rule.padEnd(18)} ${f.where}: ${f.message}`);
  }
}
const broken = report.filter((r) => r.errors.length > 0);
if (as === null && broken.length > 0) {
  console.error(`toolset-lint: ${broken.map((r) => `${r.site} ${r.toolset}`).join(", ")} break${broken.length === 1 ? "s" : ""} the rules of ${broken.length === 1 ? "its" : "their"} own profile`);
  process.exit(1);
}
