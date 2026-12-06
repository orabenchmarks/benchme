import { DOORS, DoorSet, type Door } from "@benchme/core";
import { cujV2, scenarios, sitesOf } from "@benchme/scenarios";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_ICONS } from "./brand.js";
import { CARD_ORDER, DOOR_LABELS, SOURCE_URL, cardFacts, exampleToolset, inShowOrder, mintBody, mintCommand } from "./cards.js";
import { landingPage } from "./page.js";
import { FONT_FILES, loadPageFiles } from "./page-files.js";
import { scenarioPage } from "./scenario-page.js";
import { EXAMPLE_SITE } from "./sections/doors.js";
import { HEADLINE, LEDE } from "./sections/hero.js";
import { VERDICT_EXAMPLE } from "./sections/how.js";
import { FEATURED_CARDS } from "./sections/scenarios.js";
import { SITE_LINES } from "./sites.js";
import { LANDING_CSS } from "./style.js";
import type { ITaskLists, PublicTask } from "./task-lists.js";
import { NO_CATALOGS } from "./tool-catalogs.js";
import { BASE, CATALOGS, NO_LISTS, PUBLIC_LISTS, ROOT, appPagesOf, byId, deployment, esc, runScript, serviceFor, unesc, viewsFor } from "./testing.js";
import { EXAMPLE_ID } from "./visual.js";

const views = viewsFor();
const html = landingPage(views.landing);
/** The HTML of one scenario's card (or, in the earlier row, its item). */
const cardOf = (page: string, key: string) => byId(page, "article", `scenario-${key}`);
/** The HTML of a section of the page, by its id. */
const sectionOf = (page: string, id: string) => byId(page, "section", id);
/** The first screen's HTML. */
const heroOf = (page: string) => page.slice(page.indexOf('<section class="hero"'), page.indexOf("</section>"));
/** What a person reads in some HTML: its text, tags dropped. */
const textOf = (part: string) => unesc(part.replace(/<[^>]+>/g, ""));
/** The text of the code element with `id`, as a Copy button copies it. */
const codeText = (page: string, id: string) => textOf(page.match(new RegExp(`<code id="${id}">([\\s\\S]*?)</code>`))?.[1] ?? "");
/** The toolset a scenario's sites serve when a request names none, where its sites have toolsets at all: written here, not read from the pages' own reckoning. */
const OWN_TOOLSET: Record<string, string> = { "cuj-v2": "native@1" };
/** The command that mints `key` here: at its corpus's seed, where it has one, and naming its sites' own toolset, where they have toolsets. */
const mintOf = (key: string) => {
  const corpus = scenarios.get(key).docs.corpus;
  const toolset = OWN_TOOLSET[key];
  return mintCommand(BASE, { scenario: key, ...(corpus ? { seed: corpus.seed } : {}), ...(toolset ? { toolset } : {}) });
};
/** cuj-v2 as a deployment that carries its list will show it: 162 journeys in 13 focus areas. */
const AREAS = ["look-up", "find-fit", "choose", "price", "transact", "change", "undo", "account", "ask-first", "say-no", "recover", "converse", "plan"];
const CUJ2_LIST: PublicTask[] = Array.from({ length: 162 }, (_, i) => ({ id: `j-${i}`, sites: ["stays"], area: AREAS[i % AREAS.length] as string, level: "easy", veryHard: false, steps: [{ prompt: "Do it.", check: "state", rubric: [] }] }));
const WITH_CUJ2: ITaskLists = { listOf: (s) => (s.key === "cuj-v2" ? CUJ2_LIST : PUBLIC_LISTS.listOf(s)) };

describe("the front page's first screen", () => {
  const hero = heroOf(html);

  it("says what benchme is in beats, the last in full ink, and one sentence under it", () => {
    expect(textOf(hero.match(/<h1 id="hero-h">([\s\S]*?)<\/h1>/)?.[1] ?? "")).toBe("Predictable, seeded web apps for benchmarking AI agents.");
    expect(hero).toContain(`<h1 id="hero-h">${HEADLINE.map((b, i) => `<span class="beat${i < 2 ? " mute" : ""}">${b}</span>`).join(" ")}</h1>`);
    expect(hero).toContain(`<p class="lede">${esc(LEDE)}</p>`);
    expect(LEDE.split(/[.!?](\s|$)/).filter((s) => s.trim()).length).toBe(1);
  });

  it("opens with a link to the current benchmark that says, from its data, its key, its journeys and its sites", () => {
    const withList = heroOf(landingPage(viewsFor({ lists: WITH_CUJ2 }).landing));
    expect(withList).toContain('<p class="announce"><a href="/scenarios/cuj-v2"><span class="announce-tag">Latest</span><span class="announce-text"><code>cuj-v2</code> · 162 journeys on 6 sites</span>');
    // Where this deployment does not know its journeys, its sites alone; with no scenario to feature, what benchme is.
    const tasks = cujV2.docs.corpus?.tasks;
    expect(hero).toContain(`<span class="announce-text"><code>cuj-v2</code> · ${tasks ? `${tasks} journeys on ` : ""}6 sites</span>`);
    const none = heroOf(landingPage(viewsFor({ apps: deployment(["data"]) }).landing));
    expect(none).toContain('<p class="announce"><a href="/scenarios/cuj-v2">');
    expect(landingPage({ ...views.landing, cards: [] })).toContain('<p class="eyebrow">Benchmark environments for AI agents</p>');
  });

  it("leads on to the current benchmark and to how it works, and the bar's one button to the command", () => {
    expect(hero).toContain('<div class="hero-actions"><a class="btn btn-primary" href="/scenarios/cuj-v2">See the benchmark');
    expect(hero).toContain('<a class="btn btn-line" href="#how">How it works</a>');
    expect(html).toMatch(/<a class="btn btn-primary btn-sm" href="#mint">/);
    expect(hero).toContain('<div class="term term-mint" id="mint">');
  });

  it("gives the command that mints cuj-v2, the current benchmark, with a Copy button, and its answer behind a toggle that opens without a script", () => {
    expect(codeText(hero, "hero-mint")).toBe(mintOf("cuj-v2"));
    expect(hero).toMatch(/<button type="button" class="copy" data-copy="hero-mint"[^>]*aria-label="Copy the command that mints a cuj-v2 workspace">Copy<\/button>/);
    // Coloured as a terminal would, by spans alone: the program, its options, the address, the quoted arguments.
    expect(hero).toContain('<span class="c">curl</span> <span class="d">-s</span> <span class="d">-X</span> <span class="f">POST</span> <span class="d">\\</span>\n  <span class="k">https://benchme.test/api/workspaces</span> <span class="d">\\</span>\n  <span class="d">-H</span> <span class="s">&#39;content-type: application/json&#39;</span>');
    const details = hero.slice(hero.indexOf("<details>"), hero.indexOf("</details>"));
    expect(details.startsWith("<details><summary>The answer: your workspace&#39;s addresses</summary><pre>")).toBe(true);
    const answer = textOf(details);
    const urls = serviceFor(deployment(), DoorSet.ALL).urls({ id: EXAMPLE_ID, scenario: "cuj-v2", doors: null }).apps;
    const [first, second] = Object.entries(urls);
    for (const line of [`"id": "${EXAMPLE_ID}",`, '"scenario": "cuj-v2",', `"${first?.[0]}": "${first?.[1]}",`, `"${second?.[0]}": "${second?.[1]}",`, `… ${Object.keys(urls).length - 2} more`]) expect(answer).toContain(line);
  });

  it("names the sites' own toolset in that command and in its answer, so the command works as copied, and names none where there is none to choose", () => {
    const seed = scenarios.get("cuj-v2").docs.corpus?.seed;
    // The toolset is the last thing the request says, after the scenario and the seed.
    expect(codeText(hero, "hero-mint").split("\n").at(-1)).toBe(`  -d '{"scenario":"cuj-v2","seed":${seed},"toolset":"native@1"}'`);
    expect(textOf(hero.slice(hero.indexOf("<details>"), hero.indexOf("</details>")))).toContain(`"seed": ${seed},\n  "toolset": "native@1",\n  "urls": {`);
    // A deployment that opens no door carrying tools shows no tools: its command names no toolset.
    const noTools = heroOf(landingPage(viewsFor({ doors: DoorSet.of(["rest"]) }).landing));
    expect(codeText(noTools, "hero-mint")).toBe(mintCommand(BASE, { scenario: "cuj-v2", seed }));
    expect(textOf(noTools)).not.toContain("toolset");
    // One toolset is named only when it is every site's own: sites that differ, or none with toolsets, name none.
    const option = (id: string) => ({ toolset: { id, title: id, summary: null, basedOn: null, isDefault: true } });
    expect([exampleToolset([option("native@1"), { toolset: null }, option("native@1")]), exampleToolset([option("native@1"), option("native@2")]), exampleToolset([{ toolset: null }]), exampleToolset([])]).toEqual(["native@1", null, null, null]);
    expect([mintBody("s", 7, "native@1"), mintBody("s", null, { stays: "common@1" }), mintBody("s", 7, null)]).toEqual([{ scenario: "s", seed: 7, toolset: "native@1" }, { scenario: "s", toolset: { stays: "common@1" } }, { scenario: "s", seed: 7 }]);
  });

  it("shows the live figure: its poster, its canvases for the eye alone, the scene's data with no name in it, and words that name only the open doors", () => {
    const fig = hero.slice(hero.indexOf('<div class="hs"'), hero.indexOf("</script>", hero.indexOf('id="hero-scene-data"')));
    expect(fig).toMatch(/^<div class="hs" data-hero-scene data-hero-state="poster" data-workspace="ws_3f9c2a71b0d4" role="img" aria-label="Agents arrive at workspaces of their own, through Pages, REST, MCP and WebMCP\. /);
    expect(fig).toContain('<svg class="hero-poster" viewBox="0 0 640 680" preserveAspectRatio="xMidYMid meet"');
    // The GPU field's canvas, the dot field's, then a 2D canvas a depth band: the far workspaces, the middle ones, the one in front.
    expect([...fig.matchAll(/<canvas class="hs-(\w+)" data-(\w+) aria-hidden="true"><\/canvas>/g)].map((m) => [m[1], m[2]])).toEqual([["field", "field"], ["dots", "dots"], ["far", "far"], ["mid", "mid"], ["front", "front"]]);
    // No box and no hard edge: whatever reaches the scene's edges dissolves through its mask.
    const style = hero.slice(hero.indexOf("<style>"), hero.indexOf("</style>"));
    expect(style).toMatch(/\.hs\{[^}]*mask-image:linear-gradient\(to right,transparent 0,[^}]*linear-gradient\(to bottom,transparent 0,/);
    expect(style).not.toMatch(/\.hs(-box)?\{[^}]*(border-radius|border:|box-shadow)/);
    const data = JSON.parse(unesc(fig.slice(fig.indexOf('id="hero-scene-data">') + 'id="hero-scene-data">'.length))) as { travelers: unknown[]; sites: { key: string }[]; doors: { key: string }[] };
    expect(data.sites.map((s) => s.key)).toEqual(["market", "air", "stays", "tables", "tickets", "care", "mail"]);
    expect(data.doors.map((d) => d.key)).toEqual(["page", "rest", "mcp", "webmcp"]);
    expect(data.travelers.length).toBeGreaterThan(5);
    // Nothing of the figure moves without the client: its own style animates nothing.
    expect(style).toContain(".hs{");
    expect(style).not.toMatch(/animation|@keyframes/);
  });

  it("features the next scenario this deployment mints when it cannot mint cuj-v2, then the next", () => {
    const older = ["warehouse", "helpdesk", "vaultdocs", "hotels", "flights", "dining", "pizza", "cinema", "sports", "homes", "clinic", "events", "mail", "data", "verify"];
    const noCuj2 = landingPage(viewsFor({ apps: deployment(older) }).landing);
    expect(codeText(heroOf(noCuj2), "hero-mint")).toBe(mintOf("cuj-v1"));
    const small = landingPage(viewsFor({ apps: deployment(["warehouse", "helpdesk", "vaultdocs", "mail", "data", "verify"]) }).landing);
    expect(codeText(heroOf(small), "hero-mint")).toBe(mintOf("acme-v1"));
    // Its terminal is acme-v1's alone; the link above the headline still names the current benchmark.
    const term = textOf(heroOf(small).slice(heroOf(small).indexOf('<div class="term term-mint"')));
    expect(term).toContain('"scenario": "acme-v1",');
    expect(term).not.toContain("cuj-v");
  });
});

describe("the current benchmark in numbers", () => {
  const numbers = (page: string) => [...(sectionOf(page, "") || page).matchAll(/<div class="counter"><dt class="label">([^<]+)<\/dt><dd class="num">(\d+)<\/dd><dd class="note">([^<]*)<\/dd><\/div>/g)].map((m) => [m[1], Number(m[2]), unesc(m[3] ?? "")]);

  it("counts its sites, its journeys and their focus areas, and its doors, every number from its data", () => {
    const page = landingPage(viewsFor({ lists: WITH_CUJ2 }).landing);
    expect(page).toContain('<p class="label" id="numbers-h"><code>cuj-v2</code> · the current benchmark, in numbers</p>');
    expect(numbers(page)).toEqual([
      ["Sites", 6, "in one world, with an inbox for their mail"],
      ["Journeys", 162, cujV2.docs.checked],
      ["Focus areas", 13, "kinds of errand, the same on every site"],
      ["Doors", 4, "Pages, REST, MCP and WebMCP"],
    ]);
    expect(page).toContain('<dl class="counters" data-count="4">');
  });

  it("leaves out a number its data does not give, and counts only the doors open here", () => {
    // Without its list here, its journeys are its metadata's (where it declares a corpus) and their focus areas are not said.
    const noList = landingPage(viewsFor({ lists: NO_LISTS }).landing);
    expect(numbers(noList).map(([label]) => label)).toEqual(cujV2.docs.corpus ? ["Sites", "Journeys", "Doors"] : ["Sites", "Doors"]);
    const twoDoors = landingPage(viewsFor({ doors: DoorSet.of(["webmcp"]) }).landing);
    expect(numbers(twoDoors).at(-1)).toEqual(["Doors", 2, "Pages and WebMCP"]);
  });
});

describe("how it works", () => {
  it("is told by the story of a run where there is an example to tell it with, and the bar and the first screen lead to it", () => {
    expect(html).toContain('<div class="how-told" id="how"><section class="story" id="how-a-run-works"');
    expect(html.match(/<li><a href="#how">How it works<\/a><\/li>/g)).toHaveLength(2);
    expect(heroOf(html)).toContain('<a class="btn btn-line" href="#how">How it works</a>');
    // Once, after the numbers and before the doors; and the three pictured steps are not said again beside it.
    const at = html.indexOf('id="how"');
    expect([html.indexOf('id="numbers-h"') < at, at < html.indexOf('id="doors"'), html.split('id="how-a-run-works"').length]).toEqual([true, true, 2]);
    expect(html).not.toContain('<ol class="steps">');
  });

  // Where there is no example to tell the story with, the three steps in pictures say it instead.
  const how = sectionOf(landingPage({ ...views.landing, hero: null }), "how");

  it("is otherwise three steps, each a picture for the eye and one line of words", () => {
    const steps = [...how.matchAll(/<li class="step"><div class="art" aria-hidden="true">[\s\S]*?<\/div><div class="step-text"><span class="step-n">(\d+)<\/span><h3>([^<]+)<\/h3><p>([^<]+)<\/p><\/div><\/li>/g)].map((m) => [m[1], m[2], unesc(m[3] ?? "")]);
    expect(steps).toEqual([
      ["01", "Mint a workspace", "One request with a scenario and a seed: the same seed gives the same rows, every time."],
      ["02", "Let the agent work", "It uses the sites through their pages, REST, MCP and WebMCP. What it changes stays in its workspace."],
      ["03", "Read the verdict", "The verifier reads the final state and the change ledger, and signs a verdict."],
    ]);
    // The pictures are the deployment's own: a workspace's id, its sites, a verdict.
    expect(how).toContain(`<span class="w">${EXAMPLE_ID}</span>`);
    for (const site of views.landing.sites) expect(how).toContain(`<span>${esc(site.name)}</span>`);
  });

  it("pictures a verdict on one of the current benchmark's own journeys, in words its prompt already says", () => {
    const list = JSON.parse(readFileSync(join(ROOT, "compose/specs/cuj2-tasks.json"), "utf8")) as { id: string; intent: string }[];
    const task = list.find((t) => t.id === VERDICT_EXAMPLE.task);
    expect(task?.intent).toMatch(/Cosy Double[\s\S]*two nights from Wednesday 16 June/);
    expect(how).toContain(`<span class="mono">${VERDICT_EXAMPLE.task}</span><span class="pass">Pass</span>`);
  });

  it("says the outcome is checked without naming a verifier where the deployment has none", () => {
    const v = viewsFor({ apps: deployment(["warehouse", "helpdesk", "vaultdocs", "mail", "data"]) }).landing;
    const page = landingPage({ ...v, hero: null });
    expect(textOf(sectionOf(page, "how"))).toContain("Each outcome is checked by what the sites hold afterwards, or the answer against its key.");
    expect(sectionOf(page, "how")).not.toContain("The verifier");
  });
});

describe("the doors", () => {
  const doors = sectionOf(html, "doors");

  it("gives each open door a cell, the browser's own first and largest, each with a small example", () => {
    expect([...doors.matchAll(/<article class="door door-([a-z]+)" data-door="\1">/g)].map((m) => m[1])).toEqual(["webmcp", "page", "rest", "mcp"]);
    expect(doors).toContain('<div class="bento" data-n="4">');
    expect(doors).toContain('<h2 id="doors-h">Four ways in.');
    expect(doors).toContain("an app's MCP server is at <code>/w/&lt;id&gt;/&lt;app&gt;/mcp</code>");
    expect(doors).toContain('<span class="f">registerTool</span>');
    expect(doors.match(/<div class="tools-panel">/g)).toHaveLength(1);
    // With fewer doors open, fewer cells, in the same order, and the title counts them.
    const two = sectionOf(landingPage(viewsFor({ doors: DoorSet.of(["rest"]) }).landing), "doors");
    expect([...two.matchAll(/data-door="([a-z]+)"/g)].map((m) => m[1])).toEqual(["page", "rest"]);
    expect(two).toContain('<h2 id="doors-h">Two ways in.');
  });

  /** The example site's catalog file, read here with nothing of the pages' own reader. */
  const catalog = JSON.parse(readFileSync(join(ROOT, `compose/specs/tools/${EXAMPLE_SITE.key}.json`), "utf8")) as { tools: { name: string; effect: string; pages: string[]; inputSchema: { properties: Record<string, unknown> } }[] };
  const named = (part: string) => catalog.tools.map((t) => t.name).filter((n) => new RegExp(`\\b${n}\\b`).test(part));

  it("are real examples: the tools a stay's page registers are its catalog's, and the stay is the site's own at the seed", () => {
    const own = catalog.tools.filter((t) => t.pages.includes(EXAMPLE_SITE.page));
    const every = catalog.tools.filter((t) => t.pages.includes("*"));
    expect([own.length > 0, every.length > 0]).toEqual([true, true]);
    // The panel: that page's own tools, each with its effect, in the catalog's order; how many every page has; the way to them all.
    const at = doors.indexOf('<div class="tools-panel">');
    const panel = doors.slice(at, doors.indexOf("</div>", at));
    expect([...panel.matchAll(/<li><code>([^<]+)<\/code><span class="fx fx-([a-z]+)">([^<]+)<\/span><\/li>/g)].map((m) => [m[1], m[2], m[3]?.toLowerCase()])).toEqual(own.map((t) => [t.name, t.effect, t.effect]));
    expect(panel).toContain(`<p class="more">+ ${every.length} on every page</p>`);
    expect(panel).toContain(`<a href="/scenarios/cuj-v2/apps/${EXAMPLE_SITE.key}">See them all`);
    // The registration the cell writes is one of that page's own; the server's call is a catalog tool that only reads and takes the city.
    expect(own.map((t) => t.name)).toContain(/name: <span class="s">"([^"]+)"<\/span>/.exec(doors)?.[1]);
    const call = /tools\/call<\/span> <span class="k">([^<]+)<\/span> \{ <span class="k">"([^"]+)"<\/span>: <span class="s">"([^"]+)"/.exec(doors);
    const called = catalog.tools.find((t) => t.name === call?.[1]);
    expect([called?.effect, Object.keys(called?.inputSchema.properties ?? {}).includes(call?.[2] ?? ""), call?.[3]]).toEqual(["read", true, EXAMPLE_SITE.city]);
    // Every tool the cells name is in the panel or is one of those two.
    expect(named(doors).sort()).toEqual([...new Set([...own.map((t) => t.name), called?.name ?? ""])].sort());
    const rows = cujV2.generate(4242).stays;
    const inCity = rows.properties.filter((p) => p.city === EXAMPLE_SITE.city);
    expect(inCity.find((p) => p.id === EXAMPLE_SITE.stay.id)?.name).toBe(EXAMPLE_SITE.stay.name);
    expect(textOf(doors)).toContain(`${inCity.length} stays in ${EXAMPLE_SITE.city}`);
  });

  it("name no tool the deployment does not show: without the site's catalog, or with its tools' doors closed, the cells keep their words", () => {
    const bare = sectionOf(landingPage(viewsFor({ catalogs: NO_CATALOGS }).landing), "doors");
    expect([...bare.matchAll(/data-door="([a-z]+)"/g)].map((m) => m[1])).toEqual(["webmcp", "page", "rest", "mcp"]);
    expect([named(bare), bare.includes("tools-panel"), bare.includes("/apps/")]).toEqual([[], false, false]);
    expect(bare).toContain('<span class="f">registerTool</span>');
    expect(bare).toContain('<span class="f">tools/list</span>');
    // A deployment without the example site names none of its tools either.
    const without = sectionOf(landingPage(viewsFor({ apps: deployment(["market", "mail"]) }).landing), "doors");
    expect([named(without), without.includes("tools-panel")]).toEqual([[], false]);
    // With only the server's door of the two, its call is still the catalog's; with neither, no cell names a tool.
    expect(named(sectionOf(landingPage(viewsFor({ doors: DoorSet.of(["mcp"]) }).landing), "doors"))).toHaveLength(1);
    expect(named(sectionOf(landingPage(viewsFor({ doors: DoorSet.of(["rest"]) }).landing), "doors"))).toEqual([]);
  });
});

describe("the sites", () => {
  const files = loadPageFiles();
  const withPictures = landingPage(viewsFor({ pictures: files.pictures }).landing);
  const sites = sectionOf(withPictures, "sites");

  it("are the current benchmark's sites, the inbox left out, each with its name, its kind and one line", () => {
    const shown = [...sites.matchAll(/<p class="site-name"><span>([^<]+)<\/span><span class="site-tag">([^<]+)<\/span><\/p><p class="site-line">([^<]+)<\/p>/g)].map((m) => [unesc(m[1] ?? ""), m[2], unesc(m[3] ?? "")]);
    const keys = sitesOf(cujV2).filter((k) => k !== "mail");
    expect(shown.map(([name]) => name)).toEqual(keys.map((k) => views.landing.sites.find((s) => s.key === k)?.name));
    expect(shown.map(([, , line]) => line)).toEqual(keys.map((k) => SITE_LINES[k]));
    expect(sites).toContain('<h2 id="sites-h">Six sites, one world.');
  });

  it("links each site to its tools, with the count its catalog file comes to; no link where this deployment shows no tools", () => {
    const tiles = (section: string) =>
      section.split('<li class="site" ').slice(1).map((t) => [/^data-site="([^"]+)"/.exec(t)?.[1], /<p class="site-tools"><a href="([^"]+)"><b>(\d+)<\/b> tools<span class="sr"> on ([^<]+)<\/span>/.exec(t)?.slice(1, 4) ?? null]);
    const keys = sitesOf(cujV2).filter((k) => k !== "mail");
    const count = (k: string) => (JSON.parse(readFileSync(join(ROOT, `compose/specs/tools/${k}.json`), "utf8")) as { tools: unknown[] }).tools.length;
    expect(tiles(sites)).toEqual(keys.map((k) => [k, [`/scenarios/cuj-v2/apps/${k}`, String(count(k)), esc(views.landing.sites.find((s) => s.key === k)?.name ?? "")]]));
    for (const o of [{ doors: DoorSet.of(["rest"]) }, { catalogs: NO_CATALOGS }]) expect(tiles(sectionOf(landingPage(viewsFor(o).landing), "sites"))).toEqual(keys.map((k) => [k, null]));
  });

  it("shows a picture of a site's front page where one was taken, from this origin, sized, lazy, said in words; a drawing where none was", () => {
    const imgs = [...sites.matchAll(/<img src="([^"]+)" width="(\d+)" height="(\d+)" alt="([^"]+)" loading="lazy" decoding="async">/g)];
    const taken = views.landing.sites.filter((s) => files.pictures.has(s.key)).map((s) => s.key);
    expect(imgs.map((m) => m[1]?.replace(/^\/brand\/sites\/([a-z-]+)\.webp\?v=[0-9a-f]{12}$/, "$1"))).toEqual(taken);
    for (const m of imgs) expect(unesc(m[4] ?? "")).toMatch(/'s front page$/);
    expect(sites.match(/<div class="page-sketch c\d"/g) ?? []).toHaveLength(views.landing.sites.length - taken.length);
    // Without pictures at all, every site is a drawing, and the page still names them all.
    expect(sectionOf(html, "sites").match(/<div class="page-sketch/g)).toHaveLength(views.landing.sites.length);
  });
});

describe("the scenarios", () => {
  /** A card's facts, each as a person reads it. */
  const factsOf = (card: string) => [...(card.match(/<ul class="facts"[^>]*>([\s\S]*?)<\/ul>/)?.[1] ?? "").matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] ?? ""));
  const escRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const featured = CARD_ORDER.slice(0, FEATURED_CARDS);
  const earlier = CARD_ORDER.slice(FEATURED_CARDS);

  it.each(featured.map((key) => [key, scenarios.get(key)] as const))("%s: a card of its key and title, the caption and two sentences its docs give, at most four plain facts, and at its foot the ways to its own page and to its apps", (key, s) => {
    const card = cardOf(html, key);
    expect(card).toContain(`<p class="card-kicker"><code class="key">${key}</code>`);
    expect(card).toContain(`<h3 id="title-${key}"><a href="/scenarios/${key}">${esc(s.title)}</a></h3>`);
    expect(card).toContain(`<p class="caption">${esc(s.docs.caption)}</p>\n<p class="summary">${esc(s.docs.summary)}</p>`);
    // Not its long description: that is its own page's.
    expect(card).not.toContain(esc(s.about));
    const sites = sitesOf(s).filter((k) => k !== "mail").length;
    const tasks = s.docs.corpus?.tasks;
    // Its tools: what its sites' catalog files hold between them, where the repository has any for them.
    const tools = sitesOf(s).reduce((n, k) => n + (CATALOGS.catalogOf(k)?.tools.length ?? 0), 0);
    expect([key, tools > 0]).toEqual([key, key === "cuj-v2"]);
    expect(factsOf(card)).toEqual([...(sites > 1 ? [`${sites} sites`] : []), ...(tools ? [`${tools} tools`] : []), ...(tasks ? [`${tasks} tasks`] : []), s.docs.checked]);
    // The link at its foot is its last part, and it and its title are its only links.
    expect(card).toMatch(new RegExp(`<div class="card-foot"><a class="tasks-link" href="/scenarios/${key}">${tasks ? "See the tasks" : "About this scenario"}<span class="sr">: ${escRe(esc(s.title))}</span> <span aria-hidden="true">→</span></a><a class="tasks-link apps-link" href="/scenarios/${key}#apps">${tools ? "Apps and tools" : "Its apps"}<span class="sr">: ${escRe(esc(s.title))}</span> <span aria-hidden="true">→</span></a></div>\\n</article>$`));
    expect([...card.matchAll(/\shref="([^"]*)"/g)].map((m) => m[1])).toEqual([`/scenarios/${key}`, `/scenarios/${key}`, `/scenarios/${key}#apps`]);
    // None of what its own page carries instead: no door, no site tiles, no seed, no command, no copy button, no file.
    expect(card).not.toMatch(/data-door=|class="doors"|class="tiles"|<li title=|seed|curl|mint|data-copy|\.json|github\.com/i);
  });

  it.each(earlier.map((key) => [key, scenarios.get(key)] as const))("%s: in the quieter row of earlier scenarios, its key, title and caption, as one link to its own page", (key, s) => {
    const item = cardOf(html, key);
    expect(item).toBe(
      `<article class="earlier-item" id="scenario-${key}" data-scenario="${key}" aria-labelledby="title-${key}"><a href="/scenarios/${key}"><code class="key">${key}</code><span class="earlier-title" id="title-${key}">${esc(s.title)}</span><span class="caption">${esc(s.docs.caption)}</span><span class="go" aria-hidden="true">→</span></a></article>`,
    );
  });

  it("is the same five parts, in the same order, on every card of the first row, so the row shares its lines", () => {
    for (const key of featured) {
      const parts = [...cardOf(html, key).matchAll(/^<(div|p) class="([a-z-]+)"/gm)].map((m) => m[2]);
      expect([key, parts]).toEqual([key, ["card-head", "caption", "summary", "card-facts", "card-foot"]]);
    }
    // Five rows a card, each a line its row shares, every text clamped to the lines it is given (the scenarios' docs
    // are held to lengths that fit them: packages/scenarios docs.test.ts).
    const rules = [...LANDING_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: (m[1] ?? "").trim().split(","), body: m[2] ?? "" }));
    const clampOf = (selector: string) => rules.filter((r) => r.selectors.includes(selector) && /line-clamp:\d/.test(r.body)).map((r) => r.body.match(/-webkit-line-clamp:(\d+);line-clamp:\1/)?.[1]);
    expect(rules.find((r) => r.selectors.includes(".card"))?.body).toMatch(/^display:grid;grid-row:span 5;grid-template-rows:subgrid;row-gap:0;/);
    expect([clampOf(".card h3"), clampOf(".card .caption"), clampOf(".card .summary"), clampOf(".facts .fact-check"), clampOf(".card-note")]).toEqual([["2", "3"], ["2"], ["6", "8"], ["2"], ["2"]]);
    // And without subgrid, the parts keep those lines (2 of 1.25em, 2 of 1.4em, 6 of 1.55em), and the foot ends the card.
    expect(LANDING_CSS).toContain("@supports not (grid-template-rows:subgrid){\n.card{display:flex;flex-direction:column;grid-row:auto}\n.card h3{min-height:2.5em}.card .caption{min-height:2.8em}.card .summary{min-height:9.3em}");
  });

  it("shows cuj-v2 first, marked as the current benchmark, then the older scenarios newest first, then the studies", () => {
    const order = [...html.matchAll(/<article class="(?:card|earlier-item)[^"]*" id="scenario-([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["cuj-v2", "cuj-v1", "webmcp-v1", "acme-v1", "shops-v1", "guide-v1", "web-v1"]);
    expect(order).toEqual([...CARD_ORDER]);
    expect([...html.matchAll(/<article class="card current" id="scenario-([^"]+)"/g)].map((m) => m[1])).toEqual(["cuj-v2"]);
    expect(html.match(/Current benchmark/g)).toEqual(["Current benchmark"]);
    expect(cardOf(html, "cuj-v2")).toContain('<code class="key">cuj-v2</code><span class="current-tag">Current benchmark</span></p>');
    expect(sectionOf(html, "scenarios")).toContain('<h3 class="label" id="earlier-h">Earlier scenarios</h3><ul class="earlier-list" aria-labelledby="earlier-h">');
    // The registry keeps its own order: other things read it (robots.txt advertises its first scenario's shared workspace).
    expect(scenarios.list().map((s) => s.key)).toEqual(["acme-v1", "shops-v1", "guide-v1", "web-v1", "webmcp-v1", "cuj-v1", "cuj-v2"]);
  });

  it("has no search box: seven scenarios are read at a glance", () => {
    expect(html).not.toMatch(/<input\b|<form\b|role="search"|data-search=/);
  });

  it("orders a list by CARD_ORDER, then what it does not know as it came, and leaves the list it was given as it was", () => {
    const list = [{ key: "zz-v9" }, { key: "web-v1" }, { key: "cuj-v2" }, { key: "aa-v1" }, { key: "acme-v1" }];
    expect(inShowOrder(list).map((x) => x.key)).toEqual(["cuj-v2", "acme-v1", "web-v1", "zz-v9", "aa-v1"]);
    expect(list.map((x) => x.key)).toEqual(["zz-v9", "web-v1", "cuj-v2", "aa-v1", "acme-v1"]);
    expect(inShowOrder([{ key: "b" }, { key: "c" }, { key: "a" }], ["a"]).map((x) => x.key)).toEqual(["a", "b", "c"]);
  });

  it("counts several sites but names no lone one, never counts the inbox, and says how a run is checked last", () => {
    const site = (key: string) => ({ key, name: key });
    const facts = (c: Parameters<typeof cardFacts>[0]) => cardFacts(c).map((f) => [f.kind, f.count, f.text]);
    expect(facts({ sites: [site("guide")], missing: [], tasks: null, checked: "Every page it reads is recorded" })).toEqual([["checked", null, "Every page it reads is recorded"]]);
    expect(facts({ sites: [site("a"), site("mail")], missing: [site("b")], tasks: 1, checked: "x" })).toEqual([["sites", 2, "sites"], ["tasks", 1, "task"], ["checked", null, "x"]]);
    expect(facts({ sites: [], missing: [site("a"), site("b"), site("c")], tasks: 0, checked: "x" })).toEqual([["sites", 3, "sites"], ["tasks", 0, "tasks"], ["checked", null, "x"]]);
    // Its tools come second, where any are shown here; and never more than four in all.
    expect(facts({ sites: [site("a"), site("b")], missing: [], tasks: 9, checked: "x", toolCount: 40 })).toEqual([["sites", 2, "sites"], ["tools", 40, "tools"], ["tasks", 9, "tasks"], ["checked", null, "x"]]);
    expect(facts({ sites: [site("a"), site("b")], missing: [], tasks: 9, checked: "x", toolCount: null })).toEqual([["sites", 2, "sites"], ["tasks", 9, "tasks"], ["checked", null, "x"]]);
    for (const c of views.landing.cards) expect(cardFacts(c).length).toBeLessThanOrEqual(4);
  });

  it.each(scenarios.list().map((s) => [s.key, s] as const))("%s: what its card leaves out is on its own page: its sites by name, its doors, the command that mints it at its seed, its files", (key, s) => {
    const own = scenarioPage(views.scenarios.get(key)!);
    const card = views.landing.cards.find((c) => c.key === key)!;
    expect(own).toContain(`<p class="lede">${esc(s.about)}</p>`);
    for (const site of sitesOf(s)) expect(own).toContain(`<li title="${site}">`);
    for (const door of card.doors) expect(own).toContain(`<li data-door="${door}">${DOOR_LABELS[door]}</li>`);
    expect(codeText(own, "page-mint")).toBe(mintOf(key));
    expect(own).toMatch(/<button type="button" class="copy" data-copy="page-mint"/);
    expect(own).toContain(`<a href="https://github.com/orabenchmarks/benchme/blob/main/${s.docs.page}">The write-up</a>`);
    if (s.docs.corpus) expect(own).toContain(`<a href="https://github.com/orabenchmarks/benchme/blob/main/${s.docs.corpus.public}">The task list in the repository</a>`);
  });

  it("finds a card by only the doors one of its sites has: the stores, the guide and the network are pages alone", () => {
    const cards = Object.fromEntries(views.landing.cards.map((c) => [c.key, c.doors]));
    expect(cards).toEqual({ "acme-v1": [...DOORS], "shops-v1": ["page"], "guide-v1": ["page"], "web-v1": ["page"], "webmcp-v1": [...DOORS], "cuj-v1": [...DOORS], "cuj-v2": [...DOORS] });
  });
});

describe("the closing band", () => {
  it("gives the command again, with its own Copy button, and the way to the repository", () => {
    const band = html.slice(html.indexOf('<section class="closing"'), html.indexOf("</section>", html.indexOf('<section class="closing"')));
    expect(codeText(band, "end-mint")).toBe(mintOf("cuj-v2"));
    expect(band).toMatch(/<button type="button" class="copy" data-copy="end-mint"[^>]*>Copy<\/button>/);
    expect(band).toContain(`<a class="btn btn-primary" href="${SOURCE_URL}">Get the code`);
    expect(html.indexOf('<section class="closing"')).toBeGreaterThan(html.indexOf('id="scenarios"'));
  });
});

describe("the bar's Leaderboards link", () => {
  const barOf = (page: string) => page.slice(page.indexOf('<header class="bar">'), page.indexOf("</header>"));
  const pagesWith = (leaderboardsUrl: string | null) => {
    const v = viewsFor({ leaderboardsUrl });
    return [landingPage(v.landing), ...[...v.scenarios.values()].map((s) => scenarioPage(s))];
  };

  it("is there, on every page, where the deployment names the leaderboards: a path on this host or an address elsewhere", () => {
    for (const page of pagesWith("/leaderboards")) expect(barOf(page).match(/<li><a href="\/leaderboards">Leaderboards<\/a><\/li>/g)).toHaveLength(2);
    for (const page of pagesWith("https://boards.example.org/benchme")) expect(barOf(page)).toContain('<li><a href="https://boards.example.org/benchme">Leaderboards <span class="ext" aria-hidden="true">↗</span></a></li>');
  });

  it("is not there at all where it names none", () => {
    for (const page of pagesWith(null)) expect(page).not.toMatch(/Leaderboards|leaderboards/);
  });
});

describe("every page of the site", () => {
  const pictured = viewsFor({ pictures: loadPageFiles().pictures });
  const pages = [["the front page", landingPage(pictured.landing)] as const, ...[...pictured.scenarios].map(([key, v]) => [key, scenarioPage(v)] as const), ...appPagesOf(views).map(([url, page]) => [url, page] as const)];
  const fonts = FONT_FILES.map((f) => f.path);

  it.each(pages)("%s is one page: nothing from elsewhere, its typefaces and pictures from this origin, kept out of search indexes, light and dark, phone-wide", (_name, page) => {
    expect(page).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(page).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">');
    expect(page).toContain("@media (prefers-color-scheme:dark)");
    expect(page).not.toMatch(/<script\s+src|<iframe\b|<object\b|<embed\b|<video\b|<audio\b|<source\b|<image\b|<use\b|@import/i);
    // Its typefaces: the two it is set in, each from this origin (page-files.ts), and no other url() at all.
    expect([...page.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1])).toEqual(fonts);
    expect(page.match(/@font-face\{/g)).toHaveLength(fonts.length);
    // Its pictures: each from this origin's /brand/sites/, and nothing else carries an address to load.
    for (const m of page.matchAll(/\s(src|srcset|poster|xlink:href)="([^"]*)"/g)) expect([m[1], m[2]]).toEqual(["src", expect.stringMatching(/^\/brand\/sites\/[a-z-]+\.webp\?v=[0-9a-f]{12}$/)]);
    // Its only links are its icons, each an address of this origin that the gateway serves itself (routes/brand.ts).
    const links = page.match(/<link\b[^>]*>/g) ?? [];
    expect(links).toEqual(BRAND_ICONS.map((i) => i.link));
    expect([...page.matchAll(/action="([^"]*)"/g)].every((m) => m[1]?.startsWith("/scenarios/"))).toBe(true);
  });

  it.each(pages)("%s never calls the sites fictional", (_name, page) => {
    expect(page.toLowerCase()).not.toContain("fictional");
  });
});

describe("the pages and closed doors", () => {
  const SETS: Door[][] = [[], ["rest"], ["mcp"], ["webmcp"], ["rest", "mcp"], ["rest", "webmcp"], ["mcp", "webmcp"], ["rest", "mcp", "webmcp"]];

  it.each(SETS.map((open) => [open.join(",") || "pages alone", open] as const))("with %s open, no page names a closed door, and no card names a door at all", (_name, open) => {
    const doors = DoorSet.of(open);
    const v = viewsFor({ doors });
    const home = landingPage(v.landing);
    for (const [name, page] of [["/", home] as const, ...[...v.scenarios].map(([key, view]) => [key, scenarioPage(view)] as const), ...appPagesOf(v).map(([url, page]) => [url, page] as const)]) {
      for (const door of DOORS) if (!doors.has(door)) expect([name, door, page.includes(`data-door="${door}"`)]).toEqual([name, door, false]);
      // Where an app's MCP server is: the front page says, and only with the MCP door open.
      expect([name, "/mcp", page.includes("/mcp")]).toEqual([name, "/mcp", name === "/" && doors.has("mcp")]);
      // The door's name as a word of its own: a reason code a tool can refuse with (RESTAURANT_CLOSED) names no door.
      if (!doors.has("rest")) expect([name, "REST", /\bREST\b/.test(page)]).toEqual([name, "REST", false]);
      if (!doors.has("webmcp")) expect([name, "WebMCP", page.includes("WebMCP")]).toEqual([name, "WebMCP", false]);
      // "MCP" alone only with the MCP door open: WebMCP is its own name.
      if (!doors.has("mcp")) expect([name, "MCP", page.replaceAll("WebMCP", "").includes("MCP")]).toEqual([name, "MCP", false]);
      expect([name, page.includes('href="/registry"')]).toEqual([name, open.length > 0]);
    }
    // The cards leave doors to each scenario's own page: none names one, open or closed.
    for (const c of v.landing.cards) {
      const card = cardOf(home, c.key);
      expect([c.key, card.includes("data-door="), /\b(REST|MCP|WebMCP)\b/.test(textOf(card))]).toEqual([c.key, false, false]);
    }
    // And the front page names each open one, in words.
    const said = textOf(home);
    for (const door of DOORS.filter((d) => d !== "page")) {
      const named = door === "mcp" ? said.replaceAll("WebMCP", "").includes("MCP") : said.includes(DOOR_LABELS[door]);
      expect([door, named]).toEqual([door, doors.has(door)]);
    }
  });
});

describe("a scenario this deployment cannot serve", () => {
  const small = viewsFor({ apps: deployment(["warehouse", "data", "halden", "guide", "web"]) });
  const page = landingPage(small.landing);

  it("says so on its card in one quiet line, still counts what the scenario is, and offers nothing that would be refused", () => {
    for (const [key, sites] of [["webmcp-v1", 9], ["cuj-v1", 9], ["cuj-v2", 6]] as const) {
      const card = cardOf(page, key);
      expect(card).toContain('<p class="card-note">This deployment cannot run it: it does not serve the sites it needs.</p>');
      expect(card).not.toMatch(/curl|data-copy|data-door/);
      expect(textOf(card)).toContain(`${sites} sites`);
    }
    // acme-v1 and shops-v1 name no apps of their own (they are minted wherever), so they can run here: their items name
    // the sites this deployment lacks.
    expect(cardOf(page, "acme-v1")).toContain('<span class="card-note">Not on this deployment: Helpdesk, Document vault and Workspace inbox.</span>');
    expect(cardOf(page, "shops-v1")).toContain('<span class="card-note">Not on this deployment: Wrenfield Flowers and Quillfeather Coffee.</span>');
    // One this deployment serves whole says nothing of the kind, and on the full deployment none does.
    expect(cardOf(page, "guide-v1")).not.toContain('class="card-note"');
    expect(html).not.toContain('class="card-note"');
  });

  it("says so on its own page too, and still lists its tasks", () => {
    const own = scenarioPage(small.scenarios.get("cuj-v1")!);
    expect(own).toContain("This deployment cannot mint it");
    expect(own).not.toContain("curl");
    expect(own).toContain('<p id="count" class="count" aria-live="polite" data-noun="tasks" data-one="task">120 tasks</p>');
  });
});

describe("the front page's script", () => {
  it("copies the command a Copy button names, and says so", async () => {
    for (const id of ["hero-mint", "end-mint"]) {
      const p = runScript(html, { clipboard: "ok" });
      const button = await p.copy(id);
      expect([id, p.copied]).toEqual([id, [mintOf("cuj-v2")]]);
      expect([button.textContent, p.ids.said?.textContent]).toEqual(["Copied", "Copied the command that mints a cuj-v2 workspace."]);
    }
  });

  it("selects the command where the clipboard is refused, so it can be copied by hand", async () => {
    for (const clipboard of ["refused", "none"] as const) {
      const p = runScript(html, { clipboard });
      const button = await p.copy("hero-mint");
      expect([clipboard, p.ids["hero-mint"]?.hidden, p.selected.map((n) => n.textContent), button.textContent]).toEqual([clipboard, false, [mintOf("cuj-v2")], "Selected"]);
      expect(p.ids.said?.textContent).toBe("Selected the command that mints a cuj-v2 workspace: copy it with your keyboard.");
    }
    // The cards carry no command of their own: the copy buttons are the first screen's and the closing band's.
    expect([...html.matchAll(/data-copy="([^"]+)"/g)].map((m) => m[1])).toEqual(["hero-mint", "end-mint"]);
  });

  it("has nothing to filter on the front page, and leaves it as the server rendered it", () => {
    const p = runScript(html);
    expect(p.items).toEqual([]);
    expect(p.ids.count).toBeUndefined();
  });
});

it("the no-list fallback is a list source of its own: the cards count from the scenarios' metadata", () => {
  const cards = viewsFor({ lists: NO_LISTS }).landing.cards;
  // cuj-v2's corpus grows as its sites' journeys land: its count is the one the corpus tool keeps in its metadata.
  expect(Object.fromEntries(cards.map((c) => [c.key, c.tasks]))).toEqual({ "acme-v1": 163, "shops-v1": null, "guide-v1": null, "web-v1": null, "webmcp-v1": 162, "cuj-v1": 120, "cuj-v2": scenarios.get("cuj-v2").docs.corpus!.tasks });
});
