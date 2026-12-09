import { DoorSet } from "@benchme/core";
import { scenarios, sitesOf } from "@benchme/scenarios";
import { TOOL_EFFECTS } from "@benchme/site-kit";
import Fastify from "fastify";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { registerPortal } from "../../routes/portal.js";
import { mintBody, mintCommand } from "../cards.js";
import { landingPage } from "../page.js";
import { scenarioPage } from "../scenario-page.js";
import { BASE, CATALOGS, PUBLIC_LISTS, ROOT, SPECS_DIR, appPagesOf, byId, deployment, serviceFor, unesc, viewsFor } from "../testing.js";
import { DirectoryToolCatalogs, singleCatalogs, toolCatalogOf, toolCatalogsDirOf, type IToolCatalogs } from "../tool-catalogs.js";
import { EFFECT_LOOKS, effectLook } from "./effects.js";
import { layoutOf } from "./graph.js";
import { appTools, pageLabel } from "./model.js";
import { TOOLS_VIEWS, appPage, unknownToolsetPage, viewHref } from "./page.js";
import { inputFields, typeWords } from "./schema.js";
import { NOTES, NO_CATALOG_WHY, withToolset, type AppView } from "./views.js";

/** A catalog file as it is on disk, read here with nothing of the pages' own reader: what the pages are held to. */
type RawTool = { name: string; title: string; description: string; effect: string; hints: Record<string, boolean>; inputSchema: { properties: Record<string, unknown> }; errors: string[]; pages: string[] };
type RawCatalog = { site: string; vertical: string; tools: RawTool[] };
const TOOLS_DIR = join(SPECS_DIR, "tools");
const FILES = readdirSync(TOOLS_DIR).filter((f) => f.endsWith(".json")).sort();
const RAW = new Map(FILES.map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(join(TOOLS_DIR, f), "utf8")) as RawCatalog]));
const CATALOGUED = [...RAW.keys()];
/** Every other toolset's catalog file, as it is on disk: `toolsets/<name>@<version>/<site>.json`. */
type RawSet = RawCatalog & { toolset: string; title: string; summary: string; basedOn?: { name: string; version: string; url?: string } };
const SETS_DIR = join(SPECS_DIR, "toolsets");
const SETS = readdirSync(SETS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(SETS_DIR, d.name)).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(SETS_DIR, d.name, f), "utf8")) as RawSet))
  .sort((a, b) => {
    // By site, then as a site lists its toolsets: by name, then by version as a number.
    const [an, av, bn, bv] = [...a.toolset.split("@"), ...b.toolset.split("@")] as [string, string, string, string];
    return a.site !== b.site ? (a.site < b.site ? -1 : 1) : an !== bn ? (an < bn ? -1 : 1) : Number(av) - Number(bv);
  });
const rawPairs = (c: RawCatalog) => c.tools.flatMap((t) => t.pages.map((p) => `${p} > ${t.name}`)).sort();

const views = viewsFor();
/** The scenario whose apps the repository holds catalogs for. */
const cuj = views.scenarios.get("cuj-v2")!;
const appOf = (key: string, from = cuj.apps): AppView => from.find((a) => a.key === key)!;
const NAV = { registry: true, leaderboards: null };
const pageOf = (a: AppView, view?: string) => appPage(a, { view, nav: NAV });
/** The command the current benchmark's card mints it with here. */
const MINT = views.landing.cards.find((c) => c.key === "cuj-v2")!.mint!;

/** What a person reads in some HTML: its text, tags dropped. */
const textOf = (html: string) => unesc(html.replace(/<[^>]+>/g, ""));
/** Every element of a page that opens with `<tag … attr="…">`, as [the attribute's value, the element's HTML up to its closing tag]. */
const blocks = (html: string, tag: string, attr: string): [string, string][] =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*\\s${attr}="([^"]*)"[^>]*>`, "g"))].map((m) => [unesc(m[1] ?? ""), html.slice(m.index, html.indexOf(`</${tag}>`, m.index))]);

/** The (page, tool) pairs a view shows, read off the page a visitor gets. */
const shownPairs = {
  graph: (html: string) => [...html.matchAll(/<line class="g-edge" data-page="([^"]*)" data-tool="([^"]*)"/g)].map((m) => `${unesc(m[1] ?? "")} > ${m[2]}`).sort(),
  pages: (html: string) => blocks(html, "section", "data-page").flatMap(([page, body]) => [...body.matchAll(/<(?:article|p) class="tool(?:-ref)?"[^>]*\sdata-tool="([^"]*)"/g)].map((m) => `${page} > ${m[1]}`)).sort(),
  tools: (html: string) => blocks(html, "article", "data-tool").flatMap(([tool, body]) => [...body.matchAll(/<li data-on="([^"]*)"/g)].map((m) => `${unesc(m[1] ?? "")} > ${tool}`)).sort(),
} as const;
/** The tools a view writes out in full, by name, as often as it does. */
const written = (html: string) => [...html.matchAll(/<article class="tool" id="tool-([^"]+)"/g)].map((m) => m[1] as string);

describe("the repository's tool catalogs", () => {
  it("are the six sites of the current benchmark, and the pages read each as its file holds it", () => {
    expect(CATALOGUED).toEqual(["air", "care", "market", "stays", "tables", "tickets"]);
    for (const [site, raw] of RAW) {
      const read = CATALOGS.catalogOf(site)!;
      expect([site, read.site, read.vertical, read.tools.length]).toEqual([site, raw.site, raw.vertical, raw.tools.length]);
      for (const [i, t] of raw.tools.entries()) expect(read.tools[i]).toEqual({ name: t.name, title: t.title, description: t.description, effect: t.effect, hints: t.hints, inputSchema: t.inputSchema, errors: t.errors, pages: t.pages });
    }
  });

  it("are read by an app's key alone: no other file, no way out of the directory, and a file that is not that site's catalog is no catalog", () => {
    for (const key of ["../cuj2-corpus", "tools/stays", "stays.json", "STAYS", "", ".", "hotels", "mail"]) expect([key, CATALOGS.catalogOf(key)]).toEqual([key, null]);
    expect(() => toolCatalogOf("{}")).toThrow();
    expect(() => toolCatalogOf(JSON.stringify({ site: "x", vertical: "v", toolset: "native", tools: [{ name: "a" }] }))).toThrow();
  });

  it("carry no tool in page code: the app views and the landing's sections name none; the story's figure and the registry's words name a few, by name alone, and each is a catalog's", () => {
    const src = join(ROOT, "apps/gateway/src");
    const walk = (dir: string): string[] => readdirSync(join(src, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
    const sources = [...walk("landing"), "routes/portal.ts"].filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect([sources.length > 30, sources.filter((f) => f.startsWith("landing/apps/")).length > 5, sources.includes("landing/sections/doors.ts")]).toEqual([true, true, true]);
    const names = [...new Set([...RAW.values()].flatMap((c) => c.tools.map((t) => t.name)))];
    const naming = sources.map((f): [string, string[]] => [f, names.filter((n) => new RegExp(`\\b${n}\\b`).test(readFileSync(join(src, f), "utf8"))).sort()]).filter(([, hit]) => hit.length > 0);
    // Were a catalog to rename one of these, the name here would no longer be found, and this fails: a name is held to the catalogs too.
    expect(Object.fromEntries(naming)).toEqual({
      "landing/stage.ts": ["book_stay", "get_booking", "get_stay", "quote_stay"],
      "routes/portal.ts": ["sign_in", "sign_up", "verify_email"],
    });
  });
});

describe.each(CATALOGUED)("%s: its view shows exactly its catalog", (site) => {
  const raw = RAW.get(site)!;
  const app = appOf(site);
  const html = Object.fromEntries(TOOLS_VIEWS.map((v) => [v.key, pageOf(app, v.key)])) as Record<"graph" | "pages" | "tools", string>;
  const names = raw.tools.map((t) => t.name);
  const pages = [...new Set(raw.tools.flatMap((t) => t.pages))];

  it("every view joins the same pages to the same tools as the file, pair for pair, and no other", () => {
    expect(rawPairs(raw).length).toBeGreaterThan(names.length);
    for (const view of ["graph", "pages", "tools"] as const) expect([view, shownPairs[view](html[view])]).toEqual([view, rawPairs(raw)]);
  });

  it("the graph has a node for the app, one for every page and one for every tool, each once, and its lines end on them", () => {
    const nodes = (kind: string) => [...html.graph.matchAll(new RegExp(`<svg x="[^"]*" y="([\\d.]+)" width="[^"]*" height="(\\d+)"(?: overflow="visible")? data-node="${kind}"(?: data-key="([^"]*)")?`, "g"))].map((m) => ({ key: unesc(m[3] ?? ""), y: Number(m[1]), h: Number(m[2]) }));
    expect(nodes("app")).toHaveLength(1);
    expect(nodes("page").map((n) => n.key).sort()).toEqual([...pages].sort());
    expect(nodes("tool").map((n) => n.key).sort()).toEqual([...names].sort());
    const middle = new Map([...nodes("page"), ...nodes("tool")].map((n) => [n.key, n.y + n.h / 2]));
    const lines = [...html.graph.matchAll(/<line class="g-edge" data-page="([^"]*)" data-tool="([^"]*)" x1="[^"]*" y1="([\d.]+)" x2="[^"]*" y2="([\d.]+)"/g)];
    for (const m of lines) expect([m[1], m[2], Number(m[3]), Number(m[4])]).toEqual([m[1], m[2], middle.get(unesc(m[1] ?? "")), middle.get(m[2] ?? "")]);
    // Nothing is drawn over anything else, and all of it is inside the picture.
    const layout = layoutOf(appTools(CATALOGS.catalogOf(site)!));
    const apart = (ys: number[], least: number) => ys.sort((a, b) => a - b).every((y, i) => i === 0 || y - (ys[i - 1] as number) >= least);
    expect([apart(layout.tools.map((t) => t.y), 24), apart(layout.pages.map((p) => p.cy), 28)]).toEqual([true, true]);
    expect(Math.max(...layout.tools.map((t) => t.y + 24), ...layout.pages.map((p) => p.cy + 14))).toBeLessThanOrEqual(layout.height);
    expect(html.graph).toContain(`height="${layout.height}" role="group"`);
  });

  it("the graph says each node in words: a page with its tools, a tool with what it is and the pages it is on", () => {
    for (const p of pages) {
      const on = raw.tools.filter((t) => t.pages.includes(p)).map((t) => t.name);
      const said = on.length < 2 ? on.join("") : `${on.slice(0, -1).join(", ")} and ${on.at(-1)}`;
      expect(html.graph).toContain(`aria-label="${pageLabel(p)}: ${said}"`);
    }
    for (const t of raw.tools) expect(unesc(html.graph)).toContain(`aria-label="${t.name}: ${t.title}. ${effectLook(t.effect).label}. On `);
    expect(html.graph).toContain('aria-describedby="graph-says"');
  });

  it("each list writes every tool out once, and only once: a tool on several pages is one entry the other pages point at", () => {
    expect(written(html.tools)).toEqual(names);
    expect([...written(html.pages)].sort()).toEqual([...names].sort());
    const refs = [...html.pages.matchAll(/<p class="tool-ref" data-tool="([^"]+)"><a href="#tool-\1">/g)].map((m) => m[1]);
    expect(refs).toHaveLength(rawPairs(raw).length - names.length);
    expect(blocks(html.pages, "section", "data-page").map(([key]) => key).sort()).toEqual([...pages].sort());
    // And no view names a tool the file does not have.
    for (const view of ["graph", "pages", "tools"] as const) expect([...html[view].matchAll(/data-tool="([^"]+)"/g)].every((m) => names.includes(m[1] as string))).toBe(true);
  });

  it("a tool's entry is the file's: its name, title, description, effect, hints, pages, input and what it can refuse with", () => {
    const entries = new Map(blocks(html.tools, "article", "data-tool"));
    for (const t of raw.tools) {
      const entry = entries.get(t.name)!;
      expect(entry).toContain(`<code>${t.name}</code>`);
      expect(unesc(entry)).toContain(`<span class="tool-title">${t.title}</span>`);
      expect(unesc(entry)).toContain(`<p class="tool-desc">${t.description}</p>`);
      expect(entry).toContain(`data-effect="${t.effect}"`);
      expect([...entry.matchAll(/data-hint="(\w+)" data-is="(\w+)"/g)].map((m) => [m[1], m[2] === "true"])).toEqual([["readOnly", t.hints.readOnly], ["destructive", t.hints.destructive], ["idempotent", t.hints.idempotent]]);
      expect([...entry.matchAll(/<li data-on="([^"]*)"/g)].map((m) => unesc(m[1] ?? "")).sort()).toEqual([...t.pages].sort());
      // Its input: folded, every field named, and the schema itself as the file holds it.
      expect(entry).toMatch(/<details class="tool-more"><summary>Input: /);
      expect([...(entry.match(/<ul class="fields">([\s\S]*?)<\/ul>/)?.[1] ?? "").matchAll(/<li><code>([^<]+)<\/code>/g)].map((m) => m[1])).toEqual(Object.keys(t.inputSchema.properties));
      expect(JSON.parse(unesc(entry.match(/<details class="raw"><summary>As JSON Schema<\/summary><pre><code>([\s\S]*?)<\/code><\/pre>/)?.[1] ?? ""))).toEqual(t.inputSchema);
      expect([...(entry.match(/<p class="tool-errors">([\s\S]*?)<\/p>/)?.[1] ?? "").matchAll(/<code>([^<]+)<\/code>/g)].map((m) => m[1])).toEqual(t.errors);
    }
    expect(html.tools).not.toMatch(/<details[^>]*\sopen/);
  });

  it("the reading bites: a view of the catalog with one page taken from one tool is not the catalog's", () => {
    const at = raw.tools.findIndex((t) => t.pages.length > 1);
    expect(at).toBeGreaterThanOrEqual(0);
    const less = { ...raw, toolset: "native", tools: raw.tools.map((t, i) => (i === at ? { ...t, pages: t.pages.slice(1) } : t)) };
    const other: IToolCatalogs = singleCatalogs((key) => (key === site ? toolCatalogOf(JSON.stringify(less)) : null));
    const changed = appOf(site, viewsFor({ catalogs: other }).scenarios.get("cuj-v2")!.apps);
    for (const view of ["graph", "pages", "tools"] as const) {
      const pairs = shownPairs[view](pageOf(changed, view));
      expect([view, pairs.length, pairs.join() === rawPairs(raw).join()]).toEqual([view, rawPairs(raw).length - 1, false]);
    }
  });

  it("its head counts what the file holds, and links the file", () => {
    const every = raw.tools.filter((t) => t.pages.includes("*")).length;
    const own = pages.filter((p) => p !== "*").length;
    expect(html.graph).toContain(`<li><b>${names.length}</b>tools</li><li><b>${every}</b>on every page</li><li><b>${own}</b>${own === 1 ? "page" : "pages"} with their own</li>`);
    expect(html.graph).toContain(`<a href="https://github.com/orabenchmarks/benchme/blob/main/compose/specs/tools/${site}.json">Its catalog file in the repository</a>`);
    // What its tools do: each effect the file has, with how many tools have it.
    const legend = [...(html.graph.match(/<div class="eff-legend">([\s\S]*?)<\/div>/)?.[1] ?? "").matchAll(/<\/svg>([^<]+)<\/span><b>(\d+)<\/b>/g)].map((m) => [m[1], Number(m[2])]);
    const effects = [...new Set(raw.tools.map((t) => t.effect))];
    expect(legend).toEqual(TOOL_EFFECTS.filter((e) => effects.includes(e)).map((e) => [effectLook(e).label, raw.tools.filter((t) => t.effect === e).length]));
  });
});

describe("an app's view", () => {
  const stays = appOf("stays");

  it("offers its three views as links, the first at its own address, and marks the one shown", () => {
    expect(TOOLS_VIEWS.map((v) => [v.key, v.label, viewHref(stays, v.key)])).toEqual([
      ["graph", "Graph", "/scenarios/cuj-v2/apps/stays"],
      ["pages", "List by page", "/scenarios/cuj-v2/apps/stays?view=pages"],
      ["tools", "List by tool", "/scenarios/cuj-v2/apps/stays?view=tools"],
    ]);
    for (const v of TOOLS_VIEWS) {
      const nav = pageOf(stays, v.key).match(/<nav class="views" aria-label="Show its tools as"><ul>([\s\S]*?)<\/ul><\/nav>/)?.[1] ?? "";
      expect([...nav.matchAll(/<li><a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a><\/li>/g)].map((m) => [m[1], m[3], m[2] !== undefined])).toEqual(TOOLS_VIEWS.map((o) => [`${viewHref(stays, o.key)}#tools`, o.label, o === v]));
    }
    // An address that names no view, or one there is not, shows the first; nothing of it needs a script.
    expect(pageOf(stays, "nope")).toBe(pageOf(stays));
    expect(pageOf(stays)).toContain('data-view="graph"');
    expect(pageOf(stays, "tools")).not.toMatch(/<form\b|<input\b|<button\b/);
  });

  it("leads back to its scenario's apps, and from a node or a chip to the place in the lists", () => {
    const graph = pageOf(stays);
    expect(graph).toContain('<p class="crumbs"><a href="/scenarios/cuj-v2#apps"><span aria-hidden="true">←</span> Critical user journeys, by vertical</a></p>');
    expect(graph).toContain('<a href="/scenarios/cuj-v2/apps/stays?view=pages#page-every" aria-label="Every page: ');
    expect(graph).toMatch(/<a href="\/scenarios\/cuj-v2\/apps\/stays\?view=tools#tool-[a-z_]+" aria-label="/);
    const list = pageOf(stays, "pages");
    expect(list).toContain('<section class="tpage" id="page-every" data-page="*"');
    expect(list).toContain('<li><a href="#page-every">Every page<b>');
  });

  it("says where its tools are reached in words that name only the doors open here, and shows none where no door that carries tools is", () => {
    const said = (doors: DoorSet) => {
      const app = appOf("stays", viewsFor({ doors }).scenarios.get("cuj-v2")!.apps);
      return [app.tools !== null, textOf(pageOf(app).match(/<p class="(?:section-lede|empty)">([\s\S]*?)<\/p>/)?.[0] ?? "")];
    };
    expect(said(DoorSet.ALL)).toEqual([true, "A page registers the tools for what a person can do on it, in the agent's browser (WebMCP). The site's MCP server has them all, whatever the page."]);
    expect(said(DoorSet.of(["webmcp"]))).toEqual([true, "A page registers the tools for what a person can do on it, in the agent's browser (WebMCP)."]);
    expect(said(DoorSet.of(["mcp", "rest"]))).toEqual([true, "The site's MCP server has every tool. Each is shown with the page that has its control."]);
    expect(said(DoorSet.of(["rest"]))).toEqual([false, "This deployment shows no tools for it."]);
    expect(said(DoorSet.of([]))).toEqual([false, "This deployment shows no tools for it."]);
  });
});

describe("a scenario's Apps section", () => {
  const section = (key: string, v = views) => byId(scenarioPage(v.scenarios.get(key)!), "section", "apps");
  /** The section's cards, as [the app's key, the card's HTML]: a card runs to the next card, or to the end of the list. */
  const cardsOf = (html: string): [string, string][] =>
    html
      .split('<li class="app-card')
      .slice(1)
      .map((part) => [part.match(/\sdata-app="([^"]*)"/)?.[1] ?? "", part.split("</ul>\n</div></section>")[0] ?? ""]);

  it("shows the current benchmark's apps as cards, each catalogued site with its counts and the way to its view", () => {
    const html = section("cuj-v2");
    const cards = cardsOf(html);
    expect(cards.map(([key]) => key)).toEqual([...sitesOf(scenarios.get("cuj-v2"))]);
    for (const [key, card] of cards) {
      const raw = RAW.get(key);
      if (!raw) continue;
      const own = new Set(raw.tools.flatMap((t) => t.pages).filter((p) => p !== "*")).size;
      // A site with more than its own toolset says how many it has; the counts beside are its own toolset's.
      const sets = SETS.filter((set) => set.site === key).length + 1;
      expect([key, [...card.matchAll(/<li data-fact="(\w+)"><b>(\d+)<\/b> ([^<]+)<\/li>/g)].map((m) => [m[1], Number(m[2]), m[3]])]).toEqual([key, [["tools", raw.tools.length, "tools"], ["pages", own, "pages with their own"], ...(sets > 1 ? [["toolsets", sets, "toolsets"]] : [])]]);
      expect([...card.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual([`/scenarios/cuj-v2/apps/${key}`, `/scenarios/cuj-v2/apps/${key}`]);
      expect(card).toMatch(/<p class="app-line">[^<]{10,80}<\/p>/);
    }
    expect(cards.filter(([key]) => RAW.has(key))).toHaveLength(6);
    // The inbox has no catalog file: its card says so, has nothing to follow, and the section says why once.
    const inbox = cards.find(([key]) => key === "mail")?.[1] ?? "";
    expect(inbox).toContain(`<p class="card-note">${NOTES.noCatalog}</p>`);
    expect(inbox).not.toMatch(/href=|data-fact=/);
    expect(textOf(html)).toContain(`What a workspace of this scenario holds, and the tools each site gives an agent. ${NO_CATALOG_WHY.some}`);
  });

  it("shows the apps of a scenario whose sites have no catalog without tools, and says so once", () => {
    for (const key of ["cuj-v1", "webmcp-v1", "acme-v1"]) {
      const html = section(key);
      expect([key, cardsOf(html).map(([k]) => k)]).toEqual([key, [...sitesOf(scenarios.get(key))]]);
      expect([key, html.includes("data-fact="), html.includes("/apps/"), (html.match(/Their tools are not listed here/g) ?? []).length, html.includes(NOTES.noCatalog)]).toEqual([key, false, false, 1, false]);
    }
    // The company's own website has no tools at all, which is another thing to say.
    expect(cardsOf(section("acme-v1")).find(([k]) => k === "data")?.[1]).toContain(`<p class="card-note">${NOTES.noTools}</p>`);
  });

  it("says of a site that is used through its pages alone that it has no tools", () => {
    for (const key of ["shops-v1", "guide-v1", "web-v1"]) {
      const cards = cardsOf(section(key));
      expect(cards.length).toBeGreaterThan(0);
      for (const [app, card] of cards) expect([key, app, card.includes(`<p class="card-note">${NOTES.noTools}</p>`), card.includes("href=")]).toEqual([key, app, true, false]);
      expect(textOf(section(key))).toContain("What a workspace of this scenario holds.");
      expect(section(key)).not.toContain("catalog");
    }
  });

  it("shows no tools of a site this deployment does not serve, and none where no door that carries tools is open", () => {
    const without = viewsFor({ apps: deployment(["market", "air", "tables", "tickets", "care", "mail"]) });
    const stays = cardsOf(section("cuj-v2", without)).find(([k]) => k === "stays")?.[1] ?? "";
    expect([stays.includes(`<p class="card-note">${NOTES.missing}</p>`), stays.includes("data-fact="), stays.includes("href=")]).toEqual([true, false, false]);
    const closed = section("cuj-v2", viewsFor({ doors: DoorSet.of(["rest"]) }));
    expect([closed.includes("data-fact="), closed.includes("/apps/"), closed.includes("card-note"), closed.includes("catalog")]).toEqual([false, false, false, false]);
  });

  it("no page gives two things one id: a card, a page of an app and a tool are each a place an address can name", () => {
    const pages = [...[...views.scenarios.values()].map((v) => scenarioPage(v)), ...appPagesOf(views).map(([, page]) => page)];
    expect(pages.length).toBeGreaterThan(25);
    for (const page of pages) {
      const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    }
  });

  it("every scenario's page has the section, between what it is and its tasks", () => {
    for (const s of scenarios.list()) {
      const page = scenarioPage(views.scenarios.get(s.key)!);
      const [head, apps, tasks] = [page.indexOf('class="page-head"'), page.indexOf('id="apps"'), page.indexOf('id="tasks-h"')];
      expect([s.key, head > 0, apps > head, tasks > apps]).toEqual([s.key, true, true, true]);
    }
  });
});

describe("the front page's scenario cards and the apps", () => {
  const home = landingPage(views.landing);
  const card = (key: string) => byId(home, "article", `scenario-${key}`);

  it("say how many tools the current benchmark's sites have between them, and lead to its apps", () => {
    const total = [...RAW.values()].reduce((n, c) => n + c.tools.length, 0);
    expect(card("cuj-v2")).toContain(`<li data-fact="sites"><b>6</b> sites</li><li data-fact="tools"><b>${total}</b> tools</li>`);
    expect(card("cuj-v2")).toMatch(/<a class="tasks-link apps-link" href="\/scenarios\/cuj-v2#apps">Apps and tools<span class="sr">: [^<]+<\/span> <span aria-hidden="true">→<\/span><\/a><\/div>\n<\/article>$/);
  });

  it("count no tools for a scenario whose sites have no catalog, and still lead to its apps", () => {
    for (const key of ["cuj-v1", "webmcp-v1"]) {
      expect([key, card(key).includes('data-fact="tools"')]).toEqual([key, false]);
      expect(card(key)).toContain(`<a class="tasks-link apps-link" href="/scenarios/${key}#apps">Its apps<span class="sr">`);
    }
  });
});

describe("a site's toolsets", () => {
  const withSets = [...new Set(SETS.map((set) => set.site))];
  const shown = (site: string, id: string) => withToolset(appOf(site), CATALOGS, id)!;

  it("are its own first, then every other there is a catalog of, by name and version; a site with no other has the one", () => {
    expect(withSets).toEqual(["air", "care", "stays", "tables", "tickets"]);
    for (const site of CATALOGUED) {
      const others = SETS.filter((set) => set.site === site);
      expect([site, CATALOGS.toolsetsOf(site).map((t) => [t.id, t.isDefault])]).toEqual([site, [["native@1", true], ...others.map((set) => [set.toolset, false])]]);
      for (const set of others) {
        const option = CATALOGS.toolsetsOf(site).find((t) => t.id === set.toolset);
        expect(option).toEqual({ id: set.toolset, title: set.title, summary: set.summary, basedOn: set.basedOn ? { name: set.basedOn.name, version: set.basedOn.version, url: set.basedOn.url } : null, isDefault: false });
        expect(CATALOGS.catalogOf(site, set.toolset)?.tools.map((t) => t.name)).toEqual(set.tools.map((t) => t.name));
      }
      // Its own toolset by name is its own catalog; one it does not have, or a name that is no toolset's, is none.
      expect([CATALOGS.catalogOf(site, "native@1") === CATALOGS.catalogOf(site), CATALOGS.catalogOf(site, "no-such@1"), CATALOGS.catalogOf(site, "../tools"), CATALOGS.catalogOf(site, "common")]).toEqual([true, null, null, null]);
    }
    expect([CATALOGS.toolsetsOf("mail"), CATALOGS.toolsetsOf("no-such")]).toEqual([[], []]);
  });

  it("are read from the folder of their own name alone: a catalog filed under another toolset, or another site's, is no catalog", () => {
    const dir = mkdtempSync(join(tmpdir(), "toolset-catalogs-"));
    const { site, vertical, tools } = RAW.get("stays")!;
    const own = { site, vertical, tools };
    const write = (path: string, body: unknown) => {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), JSON.stringify(body));
    };
    write("tools/stays.json", { ...own, toolset: "native@1" });
    write("toolsets/b@2/stays.json", { ...own, toolset: "b@2", title: "B two" });
    write("toolsets/b@10/stays.json", { ...own, toolset: "b@10" });
    write("toolsets/a@1/stays.json", { ...own, toolset: "a@1" });
    // Filed under c@1 but saying it is a@1; filed for stays but another site's; and a folder that is no toolset's name.
    write("toolsets/c@1/stays.json", { ...own, toolset: "a@1" });
    write("toolsets/d@1/stays.json", { ...own, site: "air", toolset: "d@1" });
    write("toolsets/notes/stays.json", { ...own, toolset: "notes" });
    try {
      const catalogs = new DirectoryToolCatalogs(toolCatalogsDirOf(dir));
      // Versions sort as numbers: b@2 before b@10. A catalog that says nothing of itself is called by its id.
      expect(catalogs.toolsetsOf("stays").map((t) => [t.id, t.title, t.isDefault])).toEqual([["native@1", "native@1", true], ["a@1", "a@1", false], ["b@2", "B two", false], ["b@10", "b@10", false]]);
      expect([catalogs.catalogOf("stays", "c@1"), catalogs.catalogOf("stays", "d@1"), catalogs.catalogOf("stays", "notes")]).toEqual([null, null, null]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  for (const set of SETS) {
    describe(`${set.site} ${set.toolset}: its view shows exactly that toolset's catalog`, () => {
      const app = shown(set.site, set.toolset);
      const html = { graph: pageOf(app, "graph"), pages: pageOf(app, "pages"), tools: pageOf(app, "tools") } as const;

      it("every view joins the same pages to the same tools as the toolset's file, and none of the site's own", () => {
        for (const view of ["graph", "pages", "tools"] as const) {
          expect([view, shownPairs[view](html[view])]).toEqual([view, rawPairs(set)]);
          expect([view, html[view].includes(`data-toolset="${set.toolset}"`), html[view].includes(`compose/specs/toolsets/${set.toolset}/${set.site}.json">This toolset's catalog file in the repository</a>`)]).toEqual([view, true, true]);
        }
        expect(rawPairs(set)).not.toEqual(rawPairs(RAW.get(set.site)!));
        expect(written(html.tools).sort()).toEqual(set.tools.map((t) => t.name).sort());
      });

      it("the reading bites: the toolset's view with one tool taken from its file is not the file's", () => {
        const less: IToolCatalogs = { catalogOf: (key, id) => (id === set.toolset ? toolCatalogOf(JSON.stringify({ ...set, tools: set.tools.slice(1) })) : CATALOGS.catalogOf(key, id)), toolsetsOf: (key) => CATALOGS.toolsetsOf(key) };
        const changed = withToolset(appOf(set.site), less, set.toolset)!;
        expect(shownPairs.tools(pageOf(changed, "tools")).length).toBe(rawPairs(set).length - set.tools[0]!.pages.length);
      });

      it("a tool's entry says what the toolset states of it: the sign-in it needs, its Schema.org action, the three hints a page registers, an example", () => {
        const stated = set.tools as (RawTool & { requiresAuth?: boolean; schemaOrg?: { action: string | null; object: string }; annotations?: Record<string, boolean>; examples?: { input: unknown; output?: unknown }[] })[];
        const entries = new Map(blocks(html.tools, "article", "data-tool"));
        for (const t of stated) {
          const entry = entries.get(t.name) ?? "";
          expect([t.name, entry.includes('<span class="tool-auth" data-auth="required">Needs sign-in</span>')]).toEqual([t.name, t.requiresAuth === true]);
          if (t.schemaOrg) expect(textOf(entry)).toContain(`Schema.org ${t.schemaOrg.action ? `${t.schemaOrg.action} on ` : ""}${t.schemaOrg.object}`);
          expect([t.name, [...entry.matchAll(/<li data-says="(\w+)" data-is="(\w+)">/g)].map((m) => [m[1], m[2] === "true"])]).toEqual([t.name, t.annotations ? [["readOnlyHint", t.annotations.readOnlyHint], ["consequentialHint", t.annotations.consequentialHint], ["untrustedContentHint", t.annotations.untrustedContentHint]] : []]);
          expect([t.name, entry.includes('<details class="tool-more tool-example"><summary>Example</summary>')]).toEqual([t.name, (t.examples?.length ?? 0) > 0]);
          if (t.examples?.[0]) expect(unesc(entry)).toContain(JSON.stringify(t.examples[0].input, null, 2));
        }
        // The set states them on every tool, and at least one of each kind is there to be read.
        expect([stated.every((t) => t.annotations && t.schemaOrg), stated.some((t) => t.requiresAuth), stated.some((t) => t.examples?.length)]).toEqual([true, true, true]);
      });
    });
  }

  it("the site's own tools say none of that: no sign-in chip, no Schema.org line, no page hints, no example", () => {
    for (const site of CATALOGUED) {
      const entries = blocks(pageOf(appOf(site), "tools"), "article", "data-tool");
      expect([site, entries.length, entries.some(([, entry]) => /tool-auth|tool-schemaorg|data-says=|tool-example/.test(entry))]).toEqual([site, RAW.get(site)!.tools.length, false]);
    }
  });

  it("offers a switch between them where there are several, the shown one marked and each link keeping the view; a site with one toolset has no switch", () => {
    for (const site of withSets) {
      const options = CATALOGS.toolsetsOf(site);
      for (const option of options) {
        const app = shown(site, option.id);
        for (const view of ["graph", "pages", "tools"] as const) {
          const nav = pageOf(app, view).match(/<nav class="toolsets"[\s\S]*?<\/nav>/)?.[0] ?? "";
          const links = [...nav.matchAll(/<a href="([^"]+)" data-toolset="([^"]+)"( aria-current="page")?>/g)].map((m) => [unesc(m[1]!), m[2], m[3] !== undefined]);
          const query = (id: string, isDefault: boolean) => [...(isDefault ? [] : [`toolset=${encodeURIComponent(id)}`]), ...(view === "graph" ? [] : [`view=${view}`])].join("&");
          expect([option.id, view, links]).toEqual([option.id, view, options.map((o) => [`/scenarios/cuj-v2/apps/${site}${query(o.id, o.isDefault) ? `?${query(o.id, o.isDefault)}` : ""}#tools`, o.id, o.id === option.id])]);
        }
        // What the toolset says of itself, and the catalog it follows where it follows one.
        const says = textOf(pageOf(app).match(/<div class="toolset-says">[\s\S]*?<\/p>/)?.[0] ?? "");
        expect(says).toBe(`${option.summary ?? ""}${option.basedOn ? ` It follows ${option.basedOn.name} ${option.basedOn.version}.` : ""}`);
        // A link inside a view stays in its toolset.
        const inside = [...pageOf(app, "pages").matchAll(/href="(\/scenarios\/cuj-v2\/apps\/[^"#]+)#(?:tool|page)-/g)].map((m) => unesc(m[1]!));
        expect(inside.length).toBeGreaterThan(0);
        expect([option.id, inside.every((href) => href.includes(`toolset=${encodeURIComponent(option.id)}`) === !option.isDefault)]).toEqual([option.id, true]);
      }
    }
    for (const site of CATALOGUED.filter((key) => !withSets.includes(key))) expect([site, /class="toolset-bar"|data-toolset="[^"]+"[^>]*aria-current/.test(pageOf(appOf(site)))]).toEqual([site, false]);
  });

  it("gives the command that mints a workspace served the toolset shown, as it is copied; without one, the words to add", () => {
    const site = withSets[0]!;
    const other = CATALOGS.toolsetsOf(site).find((t) => !t.isDefault)!;
    const command = (html: string) => unesc(html.match(/<code id="toolset-mint">([\s\S]*?)<\/code>/)?.[1]?.replace(/<[^>]+>/g, "") ?? "");
    const asked = mintCommand(BASE, mintBody("cuj-v2", 4242, { [site]: other.id }));
    const page = appPage(shown(site, other.id), { nav: NAV, mint: asked });
    expect(command(page)).toBe(asked);
    expect(page).toMatch(new RegExp(`<button type="button" class="copy" data-copy="toolset-mint"[^>]*aria-label="Copy the command that mints a cuj-v2 workspace with ${other.id} on ${appOf(site).name}">Copy</button>`));
    // No command to give (this deployment does not mint the scenario): what the request must say, and no Copy button.
    const bare = appPage(shown(site, other.id), { nav: NAV });
    expect([command(bare), textOf(bare).includes(`A workspace is served it when minted with {"toolset":{"${site}":"${other.id}"}}.`), bare.includes('data-copy="toolset-mint"')]).toEqual(["", true, false]);
    // Its own toolset: the default, said so.
    expect(textOf(appPage(appOf(site), { nav: NAV, mint: MINT }))).toContain(`${appOf(site).name}'s own, and the default: a workspace is served it unless it is minted with another.`);
  });

  it("names no toolset an app does not have: none in its place, and the ones it has", () => {
    expect([withToolset(appOf("stays"), CATALOGS, "no-such@1"), withToolset(appOf("market"), CATALOGS, SETS[0]!.toolset), withToolset(appOf("mail"), CATALOGS, "native@1")]).toEqual([null, null, null]);
    expect(withToolset(appOf("stays"), CATALOGS, "native@1")).toBe(appOf("stays"));
    const page = unknownToolsetPage(appOf("stays"), "no-such@1", NAV);
    expect(textOf(page)).toContain("Larchmere Stays has no toolset no-such@1 here.");
    expect([...page.matchAll(/<ul class="toolsets-has">[\s\S]*?<\/ul>/g)].flatMap((m) => [...m[0].matchAll(/href="([^"]+)"/g)].map((h) => unesc(h[1]!)))).toEqual(CATALOGS.toolsetsOf("stays").map((t) => `/scenarios/cuj-v2/apps/stays${t.isDefault ? "" : `?toolset=${encodeURIComponent(t.id)}`}#tools`));
  });
});

describe("the routes", () => {
  async function portal() {
    const app = Fastify();
    const apps = deployment();
    registerPortal(app, { apps, scenarios, service: serviceFor(apps, DoorSet.ALL), publicBaseUrl: BASE, doors: DoorSet.ALL, lists: PUBLIC_LISTS, catalogs: CATALOGS });
    await app.ready();
    return app;
  }

  it("serve an app's view at its own address under its scenario, the view its address asks for, and a 404 for an app or a scenario there is not", async () => {
    const app = await portal();
    for (const [url, view] of [["/scenarios/cuj-v2/apps/stays", "graph"], ["/scenarios/cuj-v2/apps/stays?view=pages", "pages"], ["/scenarios/cuj-v2/apps/stays?view=tools", "tools"], ["/scenarios/cuj-v2/apps/stays?view=zebra", "graph"]] as const) {
      const res = await app.inject(url);
      expect([url, res.statusCode, res.headers["content-type"], res.body.includes(`data-view="${view}"`)]).toEqual([url, 200, "text/html; charset=utf-8", true]);
      // The page is the app's own toolset's, with the scenario's own command to mint it.
      expect(res.body).toBe(appPage(appOf("stays"), { view, nav: NAV, mint: MINT }));
    }
    // An app the repository holds no catalog for answers too, and says so.
    const inbox = await app.inject("/scenarios/cuj-v2/apps/mail");
    expect([inbox.statusCode, inbox.body.includes(`<p class="empty">${NOTES.noCatalog}</p>`), inbox.body.includes("data-view=")]).toEqual([200, true, false]);
    for (const url of ["/scenarios/cuj-v2/apps/hotels", "/scenarios/cuj-v2/apps/no-such", "/scenarios/no-such-v9/apps/stays", "/scenarios/cuj-v2/apps/stays/extra", "/scenarios/cuj-v2/apps/..%2Fstays"]) expect([url, (await app.inject(url)).statusCode]).toEqual([url, 404]);
    expect((await app.inject("/scenarios/cuj-v2/apps/no-such")).body).toContain("This scenario has no app <code>no-such</code>.");
    await app.close();
  });

  it("serve an app's view of another of its toolsets at `?toolset=`, with the command that mints it, and a 404 that names what the app has for one it has not", async () => {
    const app = await portal();
    for (const set of SETS) {
      const shownApp = withToolset(appOf(set.site), CATALOGS, set.toolset)!;
      const mint = mintCommand(BASE, mintBody("cuj-v2", scenarios.get("cuj-v2").docs.corpus!.seed, { [set.site]: set.toolset }));
      for (const view of ["graph", "pages"] as const) {
        const res = await app.inject(`/scenarios/cuj-v2/apps/${set.site}?toolset=${encodeURIComponent(set.toolset)}&view=${view}`);
        expect([set.toolset, view, res.statusCode]).toEqual([set.toolset, view, 200]);
        expect(res.body).toBe(appPage(shownApp, { view, nav: NAV, mint }));
      }
    }
    // Its own toolset by name is its own page; one it does not have is not served another in its place.
    expect((await app.inject("/scenarios/cuj-v2/apps/stays?toolset=native%401")).body).toBe(appPage(appOf("stays"), { nav: NAV, mint: MINT }));
    expect((await app.inject("/scenarios/cuj-v2/apps/stays?toolset=")).body).toBe(appPage(appOf("stays"), { nav: NAV, mint: MINT }));
    for (const url of ["/scenarios/cuj-v2/apps/stays?toolset=no-such%401", `/scenarios/cuj-v2/apps/market?toolset=${encodeURIComponent(SETS[0]!.toolset)}`, "/scenarios/cuj-v2/apps/mail?toolset=native%401"]) {
      const res = await app.inject(url);
      expect([url, res.statusCode, res.body.includes("<h1>No such toolset</h1>")]).toEqual([url, 404, true]);
    }
    await app.close();
  });

  it("serve no catalog file itself", async () => {
    const app = await portal();
    for (const url of ["/compose/specs/tools/stays.json", "/tools/stays.json", "/tasks/tools/stays.json", "/scenarios/cuj-v2/apps/stays.json"]) expect([url, (await app.inject(url)).statusCode]).toEqual([url, 404]);
    await app.close();
  });
});

describe("how a tool is said and drawn", () => {
  it("gives each of the sites' six effects a word, a sentence, a colour and a shape of its own, and every effect the catalogs use is one of them", () => {
    expect(Object.keys(EFFECT_LOOKS)).toEqual([...TOOL_EFFECTS]);
    const looks = TOOL_EFFECTS.map((e) => effectLook(e));
    expect(looks.map((l) => l.slot)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(looks.map((l) => l.mark)).size).toBe(6);
    expect(looks.every((l) => l.label.length > 2 && l.says.length > 10)).toBe(true);
    for (const c of RAW.values()) for (const t of c.tools) expect([t.name, (TOOL_EFFECTS as readonly string[]).includes(t.effect)]).toEqual([t.name, true]);
    // One the pages do not know yet is still shown: by its own name, in the neutral ink.
    expect(effectLook("archive")).toEqual({ label: "Archive", says: "", slot: null, mark: "dot" });
  });

  it("reads an input's fields off its schema: name, type in a few words, whether it must be given, what it is", () => {
    expect(typeWords({ type: "string" })).toBe("string");
    expect(typeWords({ type: "integer", minimum: 1, maximum: 50 })).toBe("integer (1 to 50)");
    expect(typeWords({ type: "number", minimum: 0 })).toBe("number (at least 0)");
    expect(typeWords({ type: "string", enum: ["recent", "highest"] })).toBe('"recent" | "highest"');
    expect(typeWords({ type: "array", items: { type: "string" }, maxItems: 4 })).toBe("list of string (at most 4)");
    expect(typeWords({ anyOf: [{ type: "object" }, { type: "null" }] })).toBe("object or null");
    expect(typeWords({ type: ["string", "null"] })).toBe("string or null");
    expect(typeWords(undefined)).toBe("any");
    expect(inputFields({ type: "object", properties: { city: { type: "string", description: "the city" }, limit: { type: "integer" } }, required: ["city"] })).toEqual([
      { name: "city", type: "string", required: true, description: "the city" },
      { name: "limit", type: "integer", required: false, description: "" },
    ]);
    expect(inputFields({ type: "object", properties: {} })).toEqual([]);
  });
});
