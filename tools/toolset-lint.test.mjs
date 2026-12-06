/**
 * toolset-lint holds every toolset to the profile it names, and reports what another profile would say of it.
 *
 * Run against this repository's own built sites (the tool reads apps/<site>/dist), so it also holds that the
 * toolsets here are clean under their own rules:
 *   npm run build && node --test tools/toolset-lint.test.mjs
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { after, test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const tool = join(here, "toolset-lint.mjs");
const run = (...args) => {
  const r = spawnSync(process.execPath, [tool, ...args], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const scratch = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

test("every toolset of every site keeps the rules of its own profile", () => {
  const r = run("--json");
  assert.equal(r.status, 0, r.err);
  const report = JSON.parse(r.out);
  assert.deepEqual(report.map((row) => [row.site, row.toolset, row.profile, row.errors.length]).filter(([, , , errors]) => errors > 0), []);
  // Each site's own tools, and the catalog's where a site has them.
  assert.deepEqual(report.filter((row) => row.toolset === "native@1").map((row) => row.site), ["market", "air", "stays", "tables", "tickets", "care"]);
  const common = report.find((row) => row.site === "stays" && row.toolset === "common@1");
  assert.deepEqual([common.profile, common.tools, common.pagesOverBudget, common.warnings.length], ["webmcp-common", 12, 0, 0]);
  // The same definitions placed page by page: as many tools and tokens in all, and no page that carries them all.
  const perPage = report.find((row) => row.site === "stays" && row.toolset === "common-per-page@1");
  assert.deepEqual([perPage.profile, perPage.tools, perPage.tokens, perPage.pagesOverBudget, perPage.warnings.length], ["webmcp-common", 12, common.tokens, 0, 0]);
  assert.ok(perPage.heaviestPage.tools < common.heaviestPage.tools && perPage.heaviestPage.tokens < common.heaviestPage.tokens, JSON.stringify([perPage.heaviestPage, common.heaviestPage]));
});

test("--as reports what another profile would say, and is never a failure: the sites' own tools under the catalog's practices", () => {
  const r = run("--as", "webmcp-common", "--sites", "stays", "--json");
  assert.equal(r.status, 0, r.err);
  const [own, common] = JSON.parse(r.out);
  assert.deepEqual([own.toolset, own.profile, common.toolset, common.errors.length], ["native@1", "webmcp-common", "common@1", 0]);
  const rules = new Set(own.errors.map((f) => f.rule));
  // What the two designs do differently, each found: verbs, the Schema.org mapping, hints left unsaid, secrets as arguments, no examples.
  for (const rule of ["name-verb", "schema-org", "posture-stated", "param-sensitive", "examples"]) assert.ok(rules.has(rule), `${rule} was not found in ${[...rules].join(", ")}`);
  assert.deepEqual(own.errors.filter((f) => f.rule === "param-sensitive").map((f) => f.where).sort(), ["add_payment_method", "book_stay", "change_booking", "sign_in", "sign_up"]);
});

test("a profile there is none of is said so, and a toolset kept as a file is linted with --dir", () => {
  const none = run("--as", "house-style");
  assert.equal(none.status, 1);
  assert.match(none.err, /no profile "house-style" \(there are: cuj-v2, webmcp-common\)/);

  const dir = mkdtempSync(join(tmpdir(), "toolset-lint-"));
  scratch.push(dir);
  mkdirSync(join(dir, "bad@1"));
  // One thing wrong under the sites' own conventions: a name no client would take.
  writeFileSync(join(dir, "bad@1", "stays.json"), JSON.stringify({ toolset: "bad@1", site: "stays", from: "native@1", title: "Bad", summary: "One tool misnamed.", tools: { search_stays: { name: "Search.Stays" } } }));
  const r = run("--sites", "stays", "--dir", dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /stays · bad@1 · cuj-v2: .* 1 errors/);
  assert.match(r.out, /error\s+cuj-v2\s+Search\.Stays: its name is not lower-case/);
  assert.match(r.err, /stays bad@1 breaks the rules of its own profile/);
});
