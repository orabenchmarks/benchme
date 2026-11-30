import { readFileSync } from "node:fs";
import type { Door } from "@benchme/core";
import { CUJ2_VERTICALS, appInfo } from "@benchme/scenarios";
import { describe, expect, it } from "vitest";
import { AGENT_STRIP_NAMES } from "./agents.js";
import { FOCUS_AREAS, LANE_POINTS, STAGE_WORLDS, compositionsOf, journeyOf, storySection, storySteps, type StageModel, type StoryExample } from "./stage.js";

const TABLE = new URL("../../../../tools/intent-corpus/cuj2/table.mjs", import.meta.url);
const APPS = ["stays", "air", "market", "tables", "tickets", "care", "mail"].map((key) => ({ key, name: appInfo(key).name }));
const COMMAND = ["curl -s -X POST https://benchme.example/api/workspaces \\", "  -H 'content-type: application/json' \\", `  -d '{"scenario":"cuj-v2"}'`].join("\n");
const example = (doors: Door[], apps = APPS): StoryExample => ({ id: "ws_3f9c2a71b0d4", seed: null, scenario: "cuj-v2", command: COMMAND, apps, doors });
const model = (doors: Door[], apps = APPS): StageModel => ({ id: "ws_3f9c2a71b0d4", seed: 7, scenario: "cuj-v2", command: COMMAND.split("\n"), apps, doors, verifier: true });
const ALL: Door[] = ["page", "rest", "mcp", "webmcp"];

describe("the story of a run", () => {
  it("is nothing where the deployment mints no scenario", () => {
    expect(storySection(null, true)).toBe("");
  });

  it("is one section with its own style: the stage in both compositions, over six steps the stage is described by", () => {
    const html = storySection(example(ALL), true);
    expect(html.match(/<section class="story"[^>]*data-story>/g)).toHaveLength(1);
    expect(html.match(/<style>/g)).toHaveLength(1);
    expect(html).toContain(`data-layout="wide" data-world="${STAGE_WORLDS.wide.w} ${STAGE_WORLDS.wide.h}"`);
    expect(html).toContain(`data-layout="tall" data-world="${STAGE_WORLDS.tall.w} ${STAGE_WORLDS.tall.h}"`);
    expect(html.match(/<li class="story-step"/g)).toHaveLength(6);
    expect(html).toContain('<ol class="story-steps" id="story-steps"');
    expect(html).toContain('aria-describedby="story-steps"');
    // Each step's link leads to the place in the scroll where its scene plays.
    for (let i = 1; i <= 6; i++) expect(html).toContain(`href="#story-${i}"`), expect(html).toContain(`id="story-${i}"`);
  });

  it("names only the doors this deployment serves, in its words and on its stage", () => {
    const cases: [Door[], string, string[]][] = [
      [["page"], "through its pages.", ["rest", "mcp", "webmcp"]],
      [["page", "mcp"], "a step through each door: its pages and its MCP server.", ["rest", "webmcp"]],
      [["page", "rest", "webmcp"], "a step through each door: its pages, its REST API and WebMCP.", ["mcp"]],
      [ALL, "a step through each door: its pages, its REST API, its MCP server and WebMCP.", []],
    ];
    for (const [doors, said, closed] of cases) {
      // The markup: the style names every door's colour, whichever are open.
      const html = storySection(example(doors), true).replace(/<style>[\s\S]*?<\/style>/, "");
      expect(storySteps(model(doors))[2]?.text).toContain(said);
      for (const door of doors) expect(html).toContain(`data-door="${door}"`);
      for (const door of closed) {
        expect(html).not.toContain(`data-door="${door}"`);
        expect(html).not.toContain(`data-lane-door="${door}"`);
        expect(html).not.toContain(`sc-call-${door}`);
      }
      if (closed.includes("rest")) expect(html).not.toContain("REST");
      if (closed.includes("webmcp")) expect(html).not.toContain("WebMCP");
      if (closed.includes("mcp") && closed.includes("webmcp")) expect(html).not.toMatch(/\bMCP\b/);
    }
  });

  it("follows one errand on one site: a ledger line a door, the booking made through the last", () => {
    const acts = (doors: Door[]) => journeyOf(model(doors)).steps.map((s) => [s.door, s.act, s.write]);
    expect(acts(["page"])).toEqual([["page", "book", true]]);
    expect(acts(["page", "mcp"])).toEqual([
      ["page", "quote", false],
      ["mcp", "book", true],
    ]);
    expect(acts(ALL)).toEqual([
      ["page", "read-stay", false],
      ["rest", "quote", false],
      ["mcp", "book", true],
      ["webmcp", "read-booking", false],
    ]);
    const j = journeyOf(model(ALL));
    expect(j.site).toEqual({ key: "stays", name: appInfo("stays").name });
    // Its cell: Get it done, in the stays site's vertical.
    expect(j.slice).toEqual([FOCUS_AREAS.indexOf("Get it done"), CUJ2_VERTICALS.indexOf("travel")]);
    // The stays site's own words: its routes, its tools, its ledger's entities (apps/stays).
    expect(j.steps.map((s) => s.call)).toEqual(["Search", "POST /api/v1/quotes", "book_stay(…)", "get_booking(…)"]);
    expect(j.steps.map((s) => s.row)).toEqual(["read · stay", "quote · stay", "create · booking LS-50013", "read · booking LS-50013"]);
    const html = storySection(example(ALL), true);
    const rows = [...html.matchAll(/data-part="ledger-row" data-i="(\d)">.*?data-door="(\w+)"/g)].map((m) => [m[1], m[2]]);
    expect(rows.slice(0, 4)).toEqual([
      ["0", "page"],
      ["1", "rest"],
      ["2", "mcp"],
      ["3", "webmcp"],
    ]);
  });

  it("follows the first site it has words for, wherever it is in the workspace, and the first site otherwise", () => {
    const apps = [{ key: "hotels", name: "Hotels" }, ...APPS];
    expect(journeyOf(model(ALL, apps)).screen).toBe(1);
    const other = journeyOf(model(ALL, [{ key: "hotels", name: "Hotels" }, { key: "mail", name: "Inbox" }]));
    expect(other.site.key).toBe("hotels");
    expect(other.slice).toBeNull();
    expect(other.steps.map((s) => s.row)).toEqual(["read · item", "quote · item", "create · order", "read · order"]);
  });

  it("holds the table's focus areas to the corpus's own table, and its verticals to the scenario's", () => {
    const source = readFileSync(TABLE, "utf8");
    const block = source.slice(source.indexOf("export const AREAS = ["), source.indexOf("];", source.indexOf("export const AREAS = [")));
    expect([...block.matchAll(/title: "([^"]+)"/g)].map((m) => m[1])).toEqual([...FOCUS_AREAS]);
    const html = storySection(example(ALL), true);
    const wide = html.slice(html.indexOf('data-layout="wide"'), html.indexOf('data-layout="tall"'));
    expect([...wide.matchAll(/<span class="sc-sl-col">([^<]+)<\/span>/g)].map((m) => m[1])).toEqual([...CUJ2_VERTICALS]);
    expect([...wide.matchAll(/<span class="sc-sl-row"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1])).toEqual([...FOCUS_AREAS]);
    expect(wide.match(/data-part="cell"/g)).toHaveLength(FOCUS_AREAS.length * CUJ2_VERTICALS.length);
    expect(wide.match(/sc-sl-cell is-followed/g)).toHaveLength(1);
    expect(wide).toContain(`<i class="sc-sl-cell is-followed" data-part="cell" data-r="${FOCUS_AREAS.indexOf("Get it done")}" data-c="${CUJ2_VERTICALS.indexOf("travel")}">`);
  });

  it("fetches nothing and names no agent and no model", () => {
    const html = storySection(example(ALL), true);
    expect(html).not.toMatch(/\bsrc=|<link|@import|url\(\s*["']?(?:https?:)?\/\//);
    expect(html).not.toMatch(/href="(?!#)/);
    for (const name of AGENT_STRIP_NAMES) expect(html).not.toMatch(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
  });

  it("draws each lane through the points the client moves along, inside its world, the doors' ending at the followed site", () => {
    for (const c of compositionsOf(model(ALL))) {
      const world = STAGE_WORLDS[c.name];
      const target = c.screens[journeyOf(model(ALL)).screen];
      for (const lane of c.lanes) {
        expect(lane.pts).toHaveLength(LANE_POINTS);
        const [x0, y0] = lane.d.slice(2).split(" ").map(Number);
        expect(lane.pts[0]).toEqual([x0, y0]);
        for (const [x, y] of lane.pts) expect(x >= 0 && x <= world.w && y >= 0 && y <= world.h).toBe(true);
        if (lane.kind === "door" && target) {
          const [x, y] = lane.pts.at(-1) as [number, number];
          const onEdge = c.name === "wide" ? Math.abs(x - (c.ws.x + target.x)) < 0.6 : Math.abs(y - (c.ws.y + target.y)) < 0.6;
          expect(onEdge).toBe(true);
        }
      }
      expect(c.lanes.filter((l) => l.kind === "door").map((l) => l.door)).toEqual(ALL);
    }
  });
});
