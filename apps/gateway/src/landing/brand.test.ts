import { appInfo, scenarios, sitesOf } from "@benchme/scenarios";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_STRIP_NAMES } from "./agents.js";
import { MAKER, WORDMARK_BOX, WORDMARK_SHAPES, oraWordmark } from "./brand.js";
import { SOURCE_URL } from "./cards.js";
import { landingPage } from "./page.js";
import { scenarioPage, unknownScenarioPage } from "./scenario-page.js";
import { unknownAppPage } from "./apps/page.js";
import { PUBLIC_LISTS, ROOT, SPECS_DIR, appPagesOf, unesc, viewsFor } from "./testing.js";

const BRAND_DIR = join(ROOT, "apps/gateway/brand");
const views = viewsFor();
/** Every page the site's shell frames: the front page, each scenario's, each app's views, and the ones for a scenario or an app there is not. */
const pages = [
  ["the front page", landingPage(views.landing)] as const,
  ...[...views.scenarios].map(([key, v]) => [key, scenarioPage(v)] as const),
  ["no such scenario", unknownScenarioPage("no-such-v9", { registry: true, leaderboards: null })] as const,
  ...appPagesOf(views).map(([url, page]) => [url, page] as const),
  ["no such app", unknownAppPage({ key: "cuj-v2", title: "Critical user journeys, by vertical" }, "no-such", { registry: true, leaderboards: null })] as const,
];
/** The parts of a page that are benchme's own frame: its head, its bar and its footer. */
const part = (page: string, open: string, close: string) => page.slice(page.indexOf(open), page.indexOf(close, page.indexOf(open)) + close.length);
const headOf = (page: string) => part(page, "<head>", "</head>");
const barOf = (page: string) => part(page, '<header class="bar">', "</header>");
const footOf = (page: string) => part(page, '<footer class="foot">', "</footer>");
/** What a person reads in some HTML: its text, tags dropped. */
const textOf = (html: string) => unesc(html.replace(/<[^>]+>/g, ""));
/** The maker's name, as a word of its own: "ora", "ora.ai", "ora's"; never the "ora" inside "orabenchmarks" or "Flora". */
const ORA = /\bora\b/i;
/** The wordmark as a link to its maker, with the name said for a reader who does not see it. */
const makerAnchor = (cls: string, before = "") => `<a class="${cls}" href="https://ora.ai">${before}${oraWordmark()}<span class="sr">ora</span></a>`;

describe("ora's wordmark", () => {
  it("is ora's own drawing, shape for shape, never a redrawn one", () => {
    for (const file of ["ora-logo-black.svg", "ora-logo-white.svg"]) {
      const svg = readFileSync(join(BRAND_DIR, file), "utf8");
      expect([file, svg.match(/viewBox="([^"]+)"/)?.[1]]).toEqual([file, WORDMARK_BOX]);
      const shapes = [...svg.matchAll(/<path\b([^>]*?)\sd="([^"]+)"/g)].map((m) => ({ evenodd: /fill-rule="evenodd"/.test(m[1] ?? ""), d: m[2] }));
      expect([file, shapes]).toEqual([file, WORDMARK_SHAPES]);
    }
    expect(WORDMARK_SHAPES).toHaveLength(3);
  });

  it("is drawn inline in the colour of the text around it, so it follows the theme, and loads nothing", () => {
    const mark = oraWordmark();
    expect(mark).toMatch(/^<svg class="ora-wordmark" viewBox="0 0 108 40" fill="currentColor" aria-hidden="true" focusable="false"><path /);
    expect(mark.match(/\sfill="[^"]*"/g)).toEqual([' fill="currentColor"']);
    expect(mark.match(/<path\b/g)).toHaveLength(3);
    expect(mark).not.toMatch(/href=|url\(|<image\b|<use\b|style=/);
  });
});

describe("who makes benchme, on every page of the site", () => {
  it.each(pages)("%s: the bar reads benchme, by ora: the name leads home, the wordmark to its maker", (_name, page) => {
    const bar = barOf(page);
    expect(bar).toContain(`<div class="brand"><a class="brand-name" href="/">benchme</a> ${makerAnchor("brand-by", '<span class="by">by</span> ')}</div><nav aria-label="Site">`);
    expect(textOf(bar).startsWith("benchme by ora")).toBe(true);
    // The square it stood in for is gone, from the page and from its style.
    expect(page).not.toContain("brand-mark");
  });

  it.each(pages)("%s: the footer says so in one line, beside what it said before", (_name, page) => {
    const foot = footOf(page);
    expect(foot).toContain(`<p class="made">benchme is made by ${makerAnchor("made-by")}</p>`);
    expect(foot).toContain(`<p>benchme is open source (MIT): <a href="${SOURCE_URL}">github.com/orabenchmarks/benchme</a>.</p><p>Same seed, same data: every workspace starts from the rows its seed derives.</p>`);
    expect(foot.split("</p>").map(textOf).filter(Boolean)).toEqual(["benchme is made by ora", "benchme is open source (MIT): github.com/orabenchmarks/benchme.", "Same seed, same data: every workspace starts from the rows its seed derives."]);
  });

  it.each(pages)("%s: its head names the maker as its author and keeps benchme's name for its title", (_name, page) => {
    const head = headOf(page);
    expect(head).toContain('<meta name="author" content="ora">');
    const title = head.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    expect([title.includes("benchme"), ORA.test(title)]).toEqual([true, false]);
    // No Open Graph tags to carry a site name: were there any, the name would be benchme's.
    expect(page).not.toMatch(/property="og:/);
  });

  it.each(pages)("%s links nowhere outside but the repository and its maker", (_name, page) => {
    const outside = [...page.matchAll(/\shref="([a-z][a-z0-9+.-]*:[^"]*|\/\/[^"]*)"/gi)].map((m) => m[1] as string);
    expect(outside.length).toBeGreaterThan(2);
    for (const href of outside) expect([href, href === MAKER.url || href === SOURCE_URL || href.startsWith(`${SOURCE_URL}/`)]).toEqual([href, true]);
    expect(outside.filter((href) => href === MAKER.url)).toHaveLength(2);
  });
});

describe("the maker is named on benchme's own frame alone", () => {
  it.each(pages)("%s names ora in its head, its bar and its footer, and nowhere a scenario or a task speaks", (_name, page) => {
    const frame = [headOf(page), barOf(page), footOf(page)];
    // Where it is named, this finds it: so where this finds nothing, it is not.
    for (const own of frame) expect(ORA.test(own)).toBe(true);
    const rest = frame.reduce((left, own) => left.replace(own, ""), page);
    expect(rest.length).toBeGreaterThan(300);
    expect(rest.match(new RegExp(`.{0,40}${ORA.source}.{0,40}`, "i"))).toBeNull();
  });

  it("no scenario, site, task, rubric or check names it", () => {
    for (const s of scenarios.list()) {
      for (const text of [s.key, s.title, s.about, s.description, s.docs.caption, s.docs.summary, s.docs.checked, ...sitesOf(s).flatMap((k) => [k, appInfo(k).name])]) expect([s.key, text, ORA.test(text)]).toEqual([s.key, text, false]);
    }
    // Every public task as the pages read it: each prompt, each of the judge's criteria.
    const lists = scenarios.list().map((s) => PUBLIC_LISTS.listOf(s) ?? []);
    const said = lists.flatMap((list) => list.flatMap((t) => t.steps.flatMap((step) => [step.prompt, ...step.rubric].map((text) => [t.id, text] as const))));
    expect(said.length).toBeGreaterThan(1000);
    for (const [id, text] of said) expect([id, ORA.test(text)]).toEqual([id, false]);
    // And every file of the corpora, the keyed ones and each task's checks included.
    const files = readdirSync(SPECS_DIR).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(400);
    for (const f of files) expect([f, ORA.test(readFileSync(join(SPECS_DIR, f), "utf8"))]).toEqual([f, false]);
  });
});

/**
 * The names of agents and models a page could carry: every one the front page's strip shows, and the others a reader
 * would know. Each is found as a word of its own (so not the "GPT" of "GPTBot"), in any case, with a space or a hyphen
 * between its words ("claude-code"), but for the two that are ordinary words in lower case, found only as their makers
 * write them: "continue", and "cursor", which the page's style and the sites' tool schemas (compose/specs/tools) use.
 */
const AGENT_NAMES = [...new Set([...AGENT_STRIP_NAMES, "Claude", "ChatGPT", "GPT", "OpenAI", "Anthropic", "Gemini", "Google", "Codex", "Copilot", "Cursor", "Llama", "Mistral", "Grok", "DeepSeek", "Qwen", "Perplexity", "Sonar", "LangChain", "xAI"])];
const AS_WRITTEN = new Set(["Continue", "Cursor", "Cursor Agent"]);
const agentPattern = (name: string) => new RegExp(`\\b${name.replace(/ /g, "[\\s-]+")}\\b`, AS_WRITTEN.has(name) ? "" : "i");
/** The agent and model names some text carries, each with where it is said. */
const agentNamesIn = (text: string) =>
  AGENT_NAMES.filter((name) => agentPattern(name).test(text)).map((name) => `${name}: …${text.match(new RegExp(`[\\s\\S]{0,40}${agentPattern(name).source}[\\s\\S]{0,40}`, agentPattern(name).flags))?.[0]}…`);
/** The front page's strip of who can be tested, whole. */
const stripOf = (page: string) => part(page, '<section class="agents"', "</section>");
/** Every file under a directory, its own directories' included. */
const filesUnder = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));

describe("agents and models are named in the front page's strip alone", () => {
  const [front, ...others] = pages.map(([, page]) => page);

  it("the front page names them in its strip of who can be tested, and nowhere else", () => {
    const strip = stripOf(front as string);
    expect(strip.startsWith('<section class="agents" aria-labelledby="agents-h">')).toBe(true);
    // Where one is named, this finds it: every name the strip shows, in the strip.
    expect(AGENT_STRIP_NAMES.length).toBeGreaterThan(15);
    for (const name of AGENT_STRIP_NAMES) expect([name, agentPattern(name).test(strip)]).toEqual([name, true]);
    const rest = (front as string).replace(strip, "");
    expect(rest.length).toBeGreaterThan(5000);
    expect(agentNamesIn(rest)).toEqual([]);
  });

  it.each(pages.slice(1))("%s names none, and carries no strip", (_name, page) => {
    expect(agentNamesIn(page)).toEqual([]);
    expect([page.includes('class="agents"'), page.includes("Run it with any agent")]).toEqual([false, false]);
  });

  it("no scenario, site, task, rubric, check or file of the corpora names one", () => {
    expect(others.length).toBe(pages.length - 1);
    for (const s of scenarios.list()) {
      for (const text of [s.key, s.title, s.about, s.description, ...sitesOf(s).flatMap((k) => [k, appInfo(k).name])]) expect([s.key, agentNamesIn(text)]).toEqual([s.key, []]);
    }
    const said = scenarios.list().flatMap((s) => (PUBLIC_LISTS.listOf(s) ?? []).flatMap((t) => t.steps.flatMap((step) => [step.prompt, ...step.rubric].map((text) => [t.id, text] as const))));
    expect(said.length).toBeGreaterThan(1000);
    for (const [id, text] of said) expect([id, agentNamesIn(text)]).toEqual([id, []]);
    // Every file of the corpora, keyed or not, their write-ups and the sites' tool schemas included.
    const files = filesUnder(SPECS_DIR);
    expect(files.length).toBeGreaterThan(400);
    for (const f of files) expect([f.slice(SPECS_DIR.length), agentNamesIn(readFileSync(f, "utf8"))]).toEqual([f.slice(SPECS_DIR.length), []]);
  });
});
