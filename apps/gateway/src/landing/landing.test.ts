import { DOORS, DoorSet, type Door } from "@benchme/core";
import { appInfo, scenarios, sitesOf } from "@benchme/scenarios";
import { describe, expect, it } from "vitest";
import { BRAND_ICONS } from "./brand.js";
import { CARD_ORDER, DOOR_LABELS, cardFacts, inShowOrder, mintCommand, normalize } from "./cards.js";
import { landingPage } from "./page.js";
import { scenarioPage } from "./scenario-page.js";
import { LANDING_CSS } from "./style.js";
import { BASE, NO_LISTS, byId, deployment, esc, runScript, serviceFor, unesc, viewsFor } from "./testing.js";
import { EXAMPLE_ID } from "./visual.js";

const views = viewsFor();
const html = landingPage(views.landing);
/** The HTML of one scenario's card. */
const cardOf = (page: string, key: string) => byId(page, "article", `scenario-${key}`);
/** The first screen's HTML. */
const heroOf = (page: string) => page.slice(page.indexOf('<section class="hero"'), page.indexOf("</section>"));
/** What a person reads in some HTML: its text, tags dropped. */
const textOf = (part: string) => unesc(part.replace(/<[^>]+>/g, ""));

describe("the front page's first screen", () => {
  const hero = heroOf(html);

  it("says what benchme is: the headline and the sentence under it", () => {
    expect(hero).toContain('<h1 id="hero-h">Predictable, seeded web apps for benchmarking AI agents</h1>');
    expect(textOf(hero)).toContain("Every run gets its own workspace: a private copy of realistic web apps, built from a seed, so the same seed always starts from the same data and no run sees another's.");
  });

  it("gives the command that mints cuj-v1 on this deployment, with a Copy button, and an excerpt of its answer as the service writes it", () => {
    const command = mintCommand(BASE, { scenario: "cuj-v1", seed: 4242 });
    expect(hero).toContain(`<code id="hero-mint">${esc(command)}</code>`);
    expect(hero).toMatch(/<button type="button" class="copy" data-copy="hero-mint"[^>]*aria-label="Copy the command that mints a cuj-v1 workspace">Copy<\/button>/);
    const answer = textOf(hero.slice(hero.indexOf("The answer: your workspace&#39;s addresses")));
    const urls = serviceFor(deployment(), DoorSet.ALL).urls({ id: EXAMPLE_ID, scenario: "cuj-v1", doors: null }).apps;
    const [first, second] = Object.entries(urls);
    for (const line of [`"id": "${EXAMPLE_ID}",`, '"scenario": "cuj-v1",', '"seed": 4242,', `"${first?.[0]}": "${first?.[1]}",`, `"${second?.[0]}": "${second?.[1]}",`, `… ${Object.keys(urls).length - 2} more`]) expect(answer).toContain(line);
    expect(first).toEqual(["hotels", `${BASE}/w/${EXAMPLE_ID}/hotels`]);
    expect(hero).toContain("<b>3. Point your agent at those addresses.</b> It uses the sites through their pages, REST, MCP and WebMCP");
  });

  it("shows the live figure: its poster, its canvases for the eye alone, the scene's data with no name in it, and words that name only the open doors", () => {
    const fig = hero.slice(hero.indexOf('<div class="hs"'), hero.indexOf("</script>", hero.indexOf('id="hero-scene-data"')));
    expect(fig).toMatch(/^<div class="hs" data-hero-scene data-hero-state="poster" data-workspace="ws_3f9c2a71b0d4" role="img" aria-label="Agents arrive at workspaces of their own, through Pages, REST, MCP and WebMCP\. /);
    expect(fig).toContain('<svg class="hero-poster" viewBox="0 0 640 560"');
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

  it("features the next scenario this deployment mints when it cannot mint cuj-v1", () => {
    const small = landingPage(viewsFor({ apps: deployment(["warehouse", "helpdesk", "vaultdocs", "mail", "data", "verify"]) }).landing);
    expect(small).toContain(`<code id="hero-mint">${esc(mintCommand(BASE, { scenario: "acme-v1", seed: 4242 }))}</code>`);
    expect(textOf(heroOf(small))).toContain('"scenario": "acme-v1",');
    expect(textOf(heroOf(small))).not.toContain("cuj-v1");
  });
});

describe("the front page's scenario cards", () => {
  /** A card's facts, each as a person reads it. */
  const factsOf = (card: string) => [...(card.match(/<ul class="facts"[^>]*>([\s\S]*?)<\/ul>/)?.[1] ?? "").matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] ?? ""));
  /** What a card shows, its search words (an attribute nobody reads) left out. */
  const shownOf = (card: string) => card.replace(/\sdata-search="[^"]*"/, "");
  const escRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  it.each(scenarios.list().map((s) => [s.key, s] as const))("%s: its key and title, the caption and two sentences its docs give, at most three plain facts, and one link to its own page", (key, s) => {
    const card = cardOf(html, key);
    expect(card).toContain(`<p class="card-kicker"><code class="key">${key}</code>`);
    expect(card).toContain(`<h3 id="title-${key}"><a href="/scenarios/${key}">${esc(s.title)}</a></h3>`);
    expect(card).toContain(`<p class="caption">${esc(s.docs.caption)}</p>\n<p class="summary">${esc(s.docs.summary)}</p>`);
    // Not its long description: that is its own page's.
    expect(shownOf(card)).not.toContain(esc(s.about));
    // Its sites where it is about several (the inbox is no site), its tasks (the public list's own count, which agrees
    // with its metadata) where it has some, and how it is checked: never more.
    const sites = sitesOf(s).filter((k) => k !== "mail").length;
    const tasks = s.docs.corpus?.tasks;
    expect(factsOf(card)).toEqual([...(sites > 1 ? [`${sites} sites`] : []), ...(tasks ? [`${tasks} tasks`] : []), s.docs.checked]);
    // The link at its foot is its last part, and it and its title are its only links.
    expect(card).toMatch(new RegExp(`<div class="card-foot"><a class="tasks-link" href="/scenarios/${key}">${tasks ? "See the tasks" : "About this scenario"}<span class="sr">: ${escRe(esc(s.title))}</span> <span aria-hidden="true">→</span></a></div>\\n</article>$`));
    expect([...card.matchAll(/\shref="([^"]*)"/g)].map((m) => m[1])).toEqual([`/scenarios/${key}`, `/scenarios/${key}`]);
    // None of what its own page carries instead: no door, no site tiles, no seed, no command, no copy button, no file.
    expect(shownOf(card)).not.toMatch(/data-door=|class="doors"|class="tiles"|<li title=|seed|curl|mint|data-copy|\.json|github\.com/i);
  });

  it("is the same five parts, in the same order, on every card, so a row of them shares its lines", () => {
    for (const c of views.landing.cards) {
      const parts = [...cardOf(html, c.key).matchAll(/^<(div|p) class="([a-z-]+)"/gm)].map((m) => m[2]);
      expect([c.key, parts]).toEqual([c.key, ["card-head", "caption", "summary", "card-facts", "card-foot"]]);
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
    const order = [...html.matchAll(/<article class="card[^"]*" id="scenario-([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["cuj-v2", "cuj-v1", "webmcp-v1", "acme-v1", "shops-v1", "guide-v1", "web-v1"]);
    expect(order).toEqual([...CARD_ORDER]);
    expect([...html.matchAll(/<article class="card current" id="scenario-([^"]+)"/g)].map((m) => m[1])).toEqual(["cuj-v2"]);
    expect(html.match(/Current benchmark/g)).toEqual(["Current benchmark"]);
    expect(cardOf(html, "cuj-v2")).toContain('<code class="key">cuj-v2</code><span class="current-tag">Current benchmark</span></p>');
    // The registry keeps its own order: other things read it (robots.txt advertises its first scenario's shared workspace).
    expect(scenarios.list().map((s) => s.key)).toEqual(["acme-v1", "shops-v1", "guide-v1", "web-v1", "webmcp-v1", "cuj-v1", "cuj-v2"]);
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
    // And never more than three.
    for (const c of views.landing.cards) expect(cardFacts(c).length).toBeLessThanOrEqual(3);
  });

  it.each(scenarios.list().map((s) => [s.key, s] as const))("%s: what its card leaves out is on its own page: its sites by name, its doors, the command that mints it at its seed, its files", (key, s) => {
    const own = scenarioPage(views.scenarios.get(key)!);
    const card = views.landing.cards.find((c) => c.key === key)!;
    expect(own).toContain(`<p class="lede">${esc(s.about)}</p>`);
    for (const site of sitesOf(s)) expect(own).toContain(`<li title="${site}">`);
    for (const door of card.doors) expect(own).toContain(`<li data-door="${door}">${DOOR_LABELS[door]}</li>`);
    const corpus = s.docs.corpus;
    expect(own).toContain(`<code id="page-mint">${esc(mintCommand(BASE, corpus ? { scenario: key, seed: corpus.seed } : { scenario: key }))}</code>`);
    expect(own).toMatch(/<button type="button" class="copy" data-copy="page-mint"/);
    expect(own).toContain(`<a href="https://github.com/orabenchmarks/benchme/blob/main/${s.docs.page}">The write-up</a>`);
    if (corpus) expect(own).toContain(`<a href="https://github.com/orabenchmarks/benchme/blob/main/${corpus.public}">The task list in the repository</a>`);
  });

  it("gives the search box a label, and each card the words it is found by: its key, title, caption, summary, description, sites and ways in", () => {
    expect(html).toMatch(/<label for="q">[^<]+<\/label>\s*<input id="q" name="q" type="search"/);
    expect(html).toContain('<p id="count" class="count" aria-live="polite" data-noun="scenarios" data-one="scenario">7 scenarios</p>');
    expect(html).toMatch(/<p id="empty" class="empty" hidden>/);
    for (const card of views.landing.cards) {
      const s = scenarios.get(card.key);
      const searched = cardOf(html, card.key).match(/data-search="([^"]*)"/)?.[1] ?? "";
      for (const word of [s.key, s.title, s.docs.caption, s.docs.summary, s.description, ...sitesOf(s).flatMap((k) => [k, appInfo(k).name]), ...card.doors.map((d) => DOOR_LABELS[d])]) expect(searched).toContain(esc(normalize(word)));
    }
  });

  it("finds a card by only the doors one of its sites has: the stores, the guide and the network are pages alone", () => {
    const cards = Object.fromEntries(views.landing.cards.map((c) => [c.key, c.doors]));
    expect(cards).toEqual({ "acme-v1": [...DOORS], "shops-v1": ["page"], "guide-v1": ["page"], "web-v1": ["page"], "webmcp-v1": [...DOORS], "cuj-v1": [...DOORS], "cuj-v2": [...DOORS] });
  });
});

describe("every page of the site", () => {
  const pages = [["the front page", html] as const, ...[...views.scenarios].map(([key, v]) => [key, scenarioPage(v)] as const)];

  it.each(pages)("%s is one page: no stylesheet, script, font or image from elsewhere, kept out of search indexes, light and dark, phone-wide", (_name, page) => {
    expect(page).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(page).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">');
    expect(page).toContain("@media (prefers-color-scheme:dark)");
    expect(page).not.toMatch(/<script\s+src|<img\b|<iframe\b|<object\b|<embed\b|<video\b|<audio\b|<source\b|<image\b|<use\b|@import|@font-face/i);
    expect(page.replaceAll("url(#v-arrow)", "")).not.toMatch(/url\(/i);
    expect(page).not.toMatch(/\s(src|srcset|poster|xlink:href)="/);
    // Its only links are its icons, each an address of this origin that the gateway serves itself (routes/brand.ts).
    const links = page.match(/<link\b[^>]*>/g) ?? [];
    expect(links).toEqual(BRAND_ICONS.map((i) => i.link));
    expect(links.map((l) => l.match(/\shref="([^"]*)"/)?.[1]).every((href) => href !== undefined && /^\/brand\/[a-z0-9.-]+$/.test(href))).toBe(true);
    expect([...page.matchAll(/action="([^"]*)"/g)].every((m) => m[1] === "/" || m[1]?.startsWith("/scenarios/"))).toBe(true);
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
    for (const [name, page] of [["/", home] as const, ...[...v.scenarios].map(([key, view]) => [key, scenarioPage(view)] as const)]) {
      for (const door of DOORS) if (!doors.has(door)) expect([name, door, page.includes(`data-door="${door}"`)]).toEqual([name, door, false]);
      // Where an app's MCP server is: the front page says, and only with the MCP door open.
      expect([name, "/mcp", page.includes("/mcp")]).toEqual([name, "/mcp", name === "/" && doors.has("mcp")]);
      if (!doors.has("rest")) expect([name, "REST", page.includes("REST")]).toEqual([name, "REST", false]);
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
    // acme-v1 and shops-v1 name no apps of their own (they are minted wherever), so they can run here: their cards name
    // the sites this deployment lacks.
    expect(cardOf(page, "acme-v1")).toContain('<p class="card-note">Not on this deployment: Helpdesk, Document vault and Workspace inbox.</p>');
    expect(cardOf(page, "shops-v1")).toContain('<p class="card-note">Not on this deployment: Wrenfield Flowers and Quillfeather Coffee.</p>');
    // A card this deployment serves whole says nothing of the kind, and on the full deployment none does.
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

describe("searching the scenarios", () => {
  it("opens filtered by ?q=, every word of it matched, the count and the empty state said", () => {
    const halden = landingPage(views.landing, "  Halden ");
    expect(halden).toContain('value="  Halden "');
    // Two businesses carry the name: the store of shops-v1, and cuj-v2's.
    expect(halden).toContain(">2 of 7 scenarios</p>");
    expect(views.landing.cards.map((c) => [c.key, cardOf(halden, c.key).includes(" hidden>\n<div class=\"card-head\">")])).toEqual([
      ["cuj-v2", false],
      ["cuj-v1", true],
      ["webmcp-v1", true],
      ["acme-v1", true],
      ["shops-v1", false],
      ["guide-v1", true],
      ["web-v1", true],
    ]);
    expect(landingPage(views.landing, "nine journeys")).toContain(">1 of 7 scenarios</p>");
    const none = landingPage(views.landing, "zebra");
    expect(none).toContain(">0 of 7 scenarios</p>");
    expect(none).toContain('<p id="empty" class="empty">No scenario matches “<span id="empty-q">zebra</span>”');
  });
});

describe("the front page's script", () => {
  it("filters the cards as a person types, says how many are left, and says when none is", () => {
    const p = runScript(html);
    expect([p.visible().length, p.ids.count?.textContent]).toEqual([7, "7 scenarios"]);
    p.type("hotels");
    expect(p.visible()).toEqual(["cuj-v2", "cuj-v1", "webmcp-v1"]);
    expect(p.ids.count?.textContent).toBe("3 of 7 scenarios");
    p.type("HOTELS   private");
    expect(p.visible()).toEqual(["cuj-v1"]);
    p.type("pages");
    expect(p.visible()).toHaveLength(7);
    p.type("zebra");
    expect([p.visible(), p.ids.count?.textContent, p.ids.empty?.hidden, p.ids["empty-q"]?.textContent]).toEqual([[], "0 of 7 scenarios", false, "zebra"]);
    p.type("");
    expect([p.visible().length, p.ids.empty?.hidden]).toEqual([7, true]);
  });

  it("opens filtered by ?q=, clears on Escape, and jumps to the search box on / unless a person is typing", () => {
    const p = runScript(html, { search: "?q=Quillfeather" });
    expect([p.ids.q?.value, p.visible()]).toEqual(["Quillfeather", ["shops-v1"]]);
    p.keyInBox("Escape");
    expect([p.ids.q?.value, p.visible().length]).toEqual(["", 7]);
    expect([p.keydown("/"), p.ids.q?.focused]).toEqual([true, 1]);
    expect([p.keydown("/", { tagName: "INPUT" }), p.ids.q?.focused]).toEqual([false, 1]);
  });

  it("copies the command a Copy button names, and says so", async () => {
    const p = runScript(html, { clipboard: "ok" });
    const button = await p.copy("hero-mint");
    expect(p.copied).toEqual([mintCommand(BASE, { scenario: "cuj-v1", seed: 4242 })]);
    expect([button.textContent, p.ids.said?.textContent]).toEqual(["Copied", "Copied the command that mints a cuj-v1 workspace."]);
  });

  it("selects the command where the clipboard is refused, so it can be copied by hand", async () => {
    for (const clipboard of ["refused", "none"] as const) {
      const p = runScript(html, { clipboard });
      const button = await p.copy("hero-mint");
      expect([clipboard, p.ids["hero-mint"]?.hidden, p.selected.map((n) => n.textContent), button.textContent]).toEqual([clipboard, false, [mintCommand(BASE, { scenario: "cuj-v1", seed: 4242 })], "Selected"]);
      expect(p.ids.said?.textContent).toBe("Selected the command that mints a cuj-v1 workspace: copy it with your keyboard.");
    }
    // The cards carry no command of their own: the copy buttons are the first screen's and each scenario page's.
    expect([...html.matchAll(/data-copy="([^"]+)"/g)].map((m) => m[1])).toEqual(["hero-mint"]);
  });
});

it("the no-list fallback is a list source of its own: the cards count from the scenarios' metadata", () => {
  const cards = viewsFor({ lists: NO_LISTS }).landing.cards;
  expect(Object.fromEntries(cards.map((c) => [c.key, c.tasks]))).toEqual({ "acme-v1": 163, "shops-v1": null, "guide-v1": null, "web-v1": null, "webmcp-v1": 162, "cuj-v1": 120, "cuj-v2": null });
});
