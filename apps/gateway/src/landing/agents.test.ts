import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { AGENT_MARKS, type AgentMark, type AgentMarkKey } from "./agent-marks.js";
import { AGENT_HARNESSES, AGENT_MODEL_FAMILIES, AGENT_OPEN_FAMILIES, AGENTS_CSS, MARK_COLOURS, OPTICAL_SCALE, agentMark, agentsRoster, agentsStrip, drawnBox, markColourStyle } from "./agents.js";
import { landingPage } from "./page.js";
import { LANDING_CSS } from "./style.js";
import { unesc, viewsFor } from "./testing.js";

/** ora's mark registry, where the marks were copied from: in ora's own repository, when it is on this machine. */
const ORA_ROOT = "/workspaces/oramono";
const REGISTRY = join(ORA_ROOT, "packages/node/harness-marks/src/marks");
const KEYS = Object.keys(AGENT_MARKS) as AgentMarkKey[];
const mark = (key: AgentMarkKey): AgentMark => AGENT_MARKS[key];

/**
 * Each drawing's digest, taken when it was copied: its box, then each path (`evenodd ` first where it is filled so).
 * A coordinate changed by hand changes it; where the registry is on this machine, the next test says what changed.
 */
const DIGESTS: Record<AgentMarkKey, string> = {
  "claude-code": "f75a36418c979e34a06cfb5dea0aea07bb77a501663cb6ac416a422a90cb25eb",
  openai: "68777bf792df266debe67c4e432a7c1d702ec545001bb4523a3bc506bd14f098",
  "google-gemini": "cfc9e46e8791c7828471d26b971bad7bfc0cd22fd1a4af6c1dca85e1f12198a5",
  openclaw: "f942301ac8e2acc5d9b95ecd2125eec5522ac416147f08db7c7222912f99788c",
  "hermes-agent": "57728461425543fd8efd7651437d373e546d199307c384cffe61d8b7e66659f8",
  opencode: "27881c6709edc51988c7ac3ab736e6788cf5f766cbeeb1402bf5a9397d60d7a1",
  cursor: "18813161ab7bdf5b5cf6f9af623fee8bccf084666a3e92e6abd02ed6862fb03a",
  aider: "d894351eb989541e4bff2a7e8e6948280cddeb7080b833f3a38883c234dc92b1",
  continue: "6cf94e24074824211ea496545d7e905d72fd62b989f2c1a87efc1b143d7d6349",
  langchain: "03d768002b04f20a6db8824820379f8b662a1fbf4d5f1f113c3ea096b880b879",
  claude: "8f682ca70c279ed11ebb15c2af6784795f1d60dbc991576a00c720be4e87b3d8",
  deepseek: "51d47f428492bd6cdc2f066fcc31d339d54bb71b78b66d3c96457003bc20e88e",
  perplexity: "c8493a6d561456e21004ffee63d7af7d517df3ea376e33ddeeb68459032a7441",
};
const digest = (m: AgentMark): string => {
  const h = createHash("sha256").update(m.viewBox);
  for (const p of m.paths) h.update(`\n${p.evenodd ? "evenodd " : ""}${p.d}`);
  return h.digest("hex");
};

/** What a person reads in some HTML: its text, tags dropped, spaces as one. */
const textOf = (html: string) => unesc(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** A list of the strip, by the heading that labels it: the names of its items, and each item's HTML. */
function listOf(strip: string, label: string): { names: string[]; items: string[] } {
  const list = strip.match(new RegExp(`<ul aria-labelledby="${label}">([\\s\\S]*?)</ul>`))?.[1] ?? "";
  const items = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1] as string);
  return { names: items.map((item) => textOf(item)), items };
}

describe("the marks of the agents strip", () => {
  it("are kept as they were copied: every drawing is held to its digest", () => {
    expect(KEYS.map((key) => [key, digest(mark(key))])).toEqual(Object.entries(DIGESTS));
  });

  it.skipIf(!existsSync(REGISTRY))("are the very drawings of ora's mark registry, each from the file and export it names (skipped where ora's repository is not on this machine)", async () => {
    for (const key of KEYS) {
      const m = mark(key);
      const spec = (await import(pathToFileURL(join(REGISTRY, m.from.file)).href))[m.from.name] as {
        key: string;
        viewBox: string;
        paths: { d: string; fillRule?: string }[];
        stroke?: unknown;
        aspect?: unknown;
        source: string;
        license: string;
      };
      expect([key, spec.key, spec.viewBox, spec.stroke, spec.aspect]).toEqual([key, key, m.viewBox, undefined, undefined]);
      expect([key, spec.paths.map((p) => ({ d: p.d, ...(p.fillRule === "evenodd" ? { evenodd: true } : {}) }))]).toEqual([key, m.paths]);
      expect([key, spec.source, spec.license]).toEqual([key, m.source, m.license]);
    }
  });

  it("are a public page's drawings: under a licence the registry has verified, filled in their maker's colour, loading nothing", () => {
    for (const key of KEYS) {
      const m = mark(key);
      expect([key, ["CC0-1.0", "MIT", "Apache-2.0"].includes(m.license)]).toEqual([key, true]);
      const svg = agentMark(key);
      expect([key, svg.match(/\s(fill|stroke|color|style|class)="[^"]*"/g)]).toEqual([key, [' class="agent-mark"', ' fill="currentColor"', ` style="${markColourStyle(key)}"`]]);
      expect([key, svg.match(/<path\b/g)?.length]).toEqual([key, m.paths.length]);
      for (const p of m.paths) expect([key, svg.includes(` d="${p.d}"`)]).toEqual([key, true]);
      expect(svg).not.toMatch(/href=|url\(|<image\b|<use\b|<text\b|<title\b/);
      expect(svg).toMatch(/^<svg class="agent-mark" viewBox="[^"]+" width="[\d.]+" height="20" fill="currentColor" style="--mk:#[0-9A-F]{6};--mk-d:#[0-9A-F]{6}" aria-hidden="true" focusable="false"><path /);
    }
  });

  it("are drawn at one size: the ones that fill their box in a wider box about the same centre, their paths unchanged", () => {
    for (const key of KEYS) {
      const [x, y, w, h] = mark(key).viewBox.split(" ").map(Number) as [number, number, number, number];
      const [bx, by, bw, bh] = drawnBox(key);
      const scale = OPTICAL_SCALE[key] ?? 1;
      expect([key, bw, bh]).toEqual([key, Math.round((w / scale) * 100) / 100, Math.round((h / scale) * 100) / 100]);
      expect([key, Math.abs(bx + bw / 2 - (x + w / 2)) < 0.01, Math.abs(by + bh / 2 - (y + h / 2)) < 0.01]).toEqual([key, true, true]);
      if (scale === 1) expect([key, `${bx} ${by} ${bw} ${bh}`]).toEqual([key, mark(key).viewBox]);
      // And it is drawn in that box, 20px tall, as wide as the box says.
      expect([key, agentMark(key).match(/viewBox="([^"]+)" width="([\d.]+)" height="(\d+)"/)?.slice(1)]).toEqual([key, [`${bx} ${by} ${bw} ${bh}`, String(Math.round(((20 * bw) / bh) * 100) / 100), "20"]]);
    }
    expect(Object.values(OPTICAL_SCALE).every((s) => s > 0.8 && s < 1)).toBe(true);
  });

  it("are each in its maker's own colour: the registry's full-colour artwork where it has one, else the maker's hue in ora's catalog (checked where ora's repository is on this machine)", () => {
    expect(Object.keys(MARK_COLOURS).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) {
      const c = MARK_COLOURS[key];
      expect([key, /^#[0-9A-F]{6}$/.test(c.light), /^#[0-9A-F]{6}$/.test(c.dark), Boolean(c.art) !== Boolean(c.hue)]).toEqual([key, true, true, true]);
    }
    const marks = join(ORA_ROOT, "packages/node/harness-marks/src/marks");
    const hues = join(ORA_ROOT, "packages/node/harness-catalog/src/brand-hues.ts");
    if (!existsSync(marks) || !existsSync(hues)) return;
    const triplet = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(" ");
    const hueSource = readFileSync(hues, "utf8");
    for (const key of KEYS) {
      const c = MARK_COLOURS[key];
      if (c.art) {
        const art = readFileSync(join(marks, c.art), "utf8").toUpperCase();
        for (const hex of new Set([c.light, c.dark])) expect([key, c.art, hex, art.includes(`"${hex}"`)]).toEqual([key, c.art, hex, true]);
      } else {
        const line = hueSource.slice(hueSource.indexOf(`  ${c.hue}:`), hueSource.indexOf("\n  }", hueSource.indexOf(`  ${c.hue}:`)) + 4);
        const both = line.match(/both\(\["([\d ]+)"/)?.[1];
        const light = both ?? line.match(/light: \["([\d ]+)"/)?.[1];
        const dark = both ?? line.match(/dark: \["([\d ]+)"/)?.[1];
        expect([key, c.hue, triplet(c.light), triplet(c.dark)]).toEqual([key, c.hue, light, dark]);
      }
    }
  });
});

describe("the strip of who can be tested", () => {
  const strip = agentsStrip();
  const text = textOf(strip);

  it("is a section labelled by its heading, with a labelled list of harnesses and one of model families: each item its mark, hidden, and its name as text", () => {
    expect(strip).toMatch(/^<section class="agents" aria-labelledby="agents-h"><div class="wrap">\n<div class="agents-head"><h2 id="agents-h"><span class="agents-dot" aria-hidden="true"><\/span>Run it with any agent<\/h2>/);
    expect(agentsStrip).toBe(agentsRoster);
    expect(strip).toContain('<h3 id="agents-harnesses">Harnesses</h3><ul aria-labelledby="agents-harnesses">');
    expect(strip).toContain('<h3 id="agents-models">Model families</h3><ul aria-labelledby="agents-models">');
    for (const [label, expected] of [["agents-harnesses", AGENT_HARNESSES], ["agents-models", AGENT_MODEL_FAMILIES]] as const) {
      const { names, items } = listOf(strip, label);
      expect(names).toEqual(expected.map((a) => a.name));
      items.forEach((item, i) => expect([label, i, item]).toEqual([label, i, `${agentMark((expected[i] as (typeof expected)[number]).mark)}<span>${(expected[i] as (typeof expected)[number]).name}</span>`]));
    }
    expect(AGENT_HARNESSES.slice(0, 5).map((a) => a.name)).toEqual(["Claude Code", "Codex", "Gemini CLI", "OpenClaw", "Hermes"]);
    expect(AGENT_MODEL_FAMILIES.slice(0, 3).map((a) => a.name)).toEqual(["Claude", "GPT", "Gemini"]);
  });

  it("names the open-weight families its catalog carries in words, and says the marks are their owners'", () => {
    expect(strip).toContain(`<p class="agents-also">and open-weight families such as ${AGENT_OPEN_FAMILIES.slice(0, -1).join(", ")} and ${AGENT_OPEN_FAMILIES.at(-1)}</p>`);
    expect(strip).toContain('<p class="agents-note">These names and marks belong to their owners. benchme is not affiliated with, or endorsed by, any of them.</p>');
  });

  it("says who can be tested and nothing of how anyone did: no number, no version, no link, no badge, no ranking word", () => {
    expect(text.match(/\d/g)).toBeNull();
    expect(strip).not.toMatch(/<a\b|href=|<img\b|<table\b|<ol\b|[✓✔✗★☆]|&#10003;|&check;/i);
    expect(text).not.toMatch(/\b(supported|support|works|verified|certified|rank\w*|score\w*|best|top|leader\w*|winner|wins?|pass\w*|fail\w*|result\w*)\b/i);
  });

  it("names no door: a deployment may close any of them, and the strip is the same on every one", () => {
    expect(text).not.toMatch(/\b(REST|MCP|WebMCP|API)\b/);
  });

  it("is styled on the page's own tokens, with no colour of its own, and its style is the page's", () => {
    expect(AGENTS_CSS).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i);
    expect(LANDING_CSS.split(AGENTS_CSS)).toHaveLength(2);
  });

  it("is on the front page once, after its first screen and before How it works", () => {
    const html = landingPage(viewsFor().landing);
    expect(html.split('<section class="agents"')).toHaveLength(2);
    const main = html.indexOf("<main>");
    const first = html.indexOf("<section", main);
    const at = html.indexOf('<section class="agents"');
    expect([main > 0, first > main, at > first, at < html.indexOf('id="how"')]).toEqual([true, true, true, true]);
    expect(html).toContain(strip);
  });
});
