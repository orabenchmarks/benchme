import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { taskSpecSchema } from "./spec.js";

/**
 * The drift guards of cuj-v2's generated files (tools/intent-corpus/cuj2/, the
 * record of docs/scenarios/cuj-v2-design.md § 6): the records' shape, a public
 * list that is the records less their keys, each key the verifier's own spec,
 * the two guards on every changing journey, and one persona per site.
 *
 * They hold for the empty corpus the tool writes before any site's templates
 * are listed, and for whatever a site adds. What the tool itself does with a
 * template is proven on a test-only site in tools/intent-corpus/cuj2/cuj2.test.mjs.
 */
const here = dirname(fileURLToPath(import.meta.url));
const SPECS_DIR = join(here, "..", "..", "..", "..", "compose", "specs");
const read = (file: string) => JSON.parse(readFileSync(join(SPECS_DIR, file), "utf8"));

type Check = { kind?: string; name: string; scope?: { apps: string[]; actor?: string }[]; except?: { app: string; actor?: string; action?: string }[]; exceptChecked?: true };
type Oracle = { kind: string; checks?: Check[]; oneOf?: { name?: string; checks?: Check[] }[]; [k: string]: unknown };
type Call = { functionName: string; arguments: Record<string, unknown> };
type Journey = {
  id: string; vertical: string; verticals: string[]; sites: string[]; area: string; level: string; start: string; polarity: string; tags: string[]; user: string; context: string;
  userCard?: { version: number; steps: { step: number; gate?: true }[]; notYet: { until: number }[] };
  intent: string; rubric: string[]; steps: { intent: string; rubric: string[]; kind: string; fact: string }[]; kind: string; stateChecked?: true;
  key: { blind: boolean; oracle: Oracle; expectedCall?: Call[]; expectedCallByToolset?: Record<string, Call[]>; steps: { oracle: Oracle; expectedCall?: Call[]; expectedCallByToolset?: Record<string, Call[]> }[]; journey: { actor: string; sites: string[] }; reference: { calls: number; writes: number } };
};

const AREAS = ["look-up", "find-fit", "choose", "price", "transact", "change", "undo", "account", "ask-first", "say-no", "recover", "converse", "plan"];
const LEVELS = ["easy", "medium", "hard", "very-hard"];
const VERTICAL: Record<string, string> = { market: "commerce", air: "travel", stays: "travel", tables: "dining", tickets: "entertainment", care: "health" };
const GUARDS = ["no change made as anyone else", "nothing extra"];

describe("compose/specs/cuj2-corpus.json", () => {
  const corpus: Journey[] = read("cuj2-corpus.json");
  const tasks = read("cuj2-tasks.json");
  const oraclesOf = (r: Journey) => [r.key.oracle, ...r.key.steps.map((s) => s.oracle)];

  it("is a list of journeys, each in the contract's shape, fields in its order", () => {
    expect(Array.isArray(corpus)).toBe(true);
    for (const r of corpus) {
      expect(Object.keys(r)).toEqual(["id", "vertical", "verticals", "sites", "area", "level", "start", "polarity", "tags", "user", "context", ...("userCard" in r ? ["userCard"] : []), "intent", "rubric", "steps", "kind", ...("stateChecked" in r ? ["stateChecked"] : []), "key"]);
      expect(r.id).toMatch(/^cuj2-[a-z0-9]+(-[a-z0-9]+)*-\d{2}$/);
      expect(AREAS).toContain(r.area);
      expect(LEVELS).toContain(r.level);
      expect(r.sites.length >= 1 && r.sites.length <= 3).toBe(true);
      expect(r.verticals).toEqual([...new Set(r.sites.map((s) => VERTICAL[s]))]);
      expect(r.vertical).toBe(VERTICAL[r.sites[0]!]);
      expect(["on-site", "open"]).toContain(r.start);
      expect(["positive", "negative"]).toContain(r.polarity);
      expect(r.user).toMatch(/^p-\d{3}$/);
      expect(r.steps.length).toBeLessThanOrEqual(7);
      for (const rubric of [r.rubric, ...r.steps.map((s) => s.rubric)]) expect(rubric.length >= 2 && rubric.length <= 4).toBe(true);
      expect(r.key.oracle.kind).toBe(r.kind);
      expect(r.key.steps.map((s) => s.oracle.kind)).toEqual(r.steps.map((s) => s.kind));
      expect(r.key.journey.sites).toEqual(r.sites);
    }
  });

  it("publishes every later step's fact, in its own prompt and in none before it", () => {
    for (const r of corpus) {
      for (const [i, s] of r.steps.entries()) {
        expect(Object.keys(s)).toEqual(["intent", "rubric", "kind", "fact"]);
        expect(s.intent.toLowerCase()).toContain(s.fact.toLowerCase());
        for (const earlier of [r.intent, ...r.steps.slice(0, i).map((x) => x.intent)]) expect(earlier.toLowerCase()).not.toContain(s.fact.toLowerCase());
      }
    }
  });

  it("carries a user card on every journey of several prompts and on no journey of one, a step of it per step of the journey, and every later step its fact", () => {
    // A journey of several prompts is a conversation: whoever plays its person needs its card, and each later step's fact.
    // The card's own shape and rules are the corpus tool's to hold (tools/intent-corpus/cuj2/user-rules.mjs); here, that
    // the committed files have them, in the keyed corpus and in the task list a platform reads.
    const lists: [string, Omit<Journey, "key">[]][] = [["cuj2-corpus.json", corpus], ["cuj2-tasks.json", tasks]];
    for (const [file, list] of lists) {
      expect(list.filter((r) => r.steps.length > 0 && !r.userCard).map((r) => r.id), `${file}: journeys of several prompts with no user card`).toEqual([]);
      expect(list.filter((r) => r.steps.length === 0 && "userCard" in r).map((r) => r.id), `${file}: journeys of one prompt with a user card`).toEqual([]);
      for (const r of list) {
        for (const s of r.steps) expect(typeof s.fact === "string" && s.fact.trim().length > 0, `${file}: ${r.id} has a later step with no fact`).toBe(true);
        if (!r.userCard) continue;
        expect(r.userCard.version).toBe(1);
        expect(r.userCard.steps.map((s) => s.step)).toEqual([1, ...r.steps.map((_, i) => i + 2)]);
        expect(r.userCard.notYet.map((e) => e.until)).toEqual(r.steps.map((_, i) => i + 2));
        // A gate waits for the next prompt: it is never the last step.
        expect(r.userCard.steps.at(-1)?.gate).toBeUndefined();
      }
    }
  });

  it("says in every context who is asking and where the sites are, and in no prompt where anything is", () => {
    for (const r of corpus) {
      expect(r.context).toMatch(/^Today is Monday 1 March 2027\. I'm /);
      for (const site of r.sites) expect(r.context).toContain(`{{base}}/${site}/`);
      expect(r.context).toContain("{{base}}/mail/");
      for (const prompt of [r.intent, ...r.steps.map((s) => s.intent)]) expect(prompt).not.toMatch(/\{\{base\}\}|https?:\/\/|fictional/i);
      expect(r.context).not.toMatch(/fictional/i);
    }
  });

  it("has cuj2-tasks.json as its records less their keys, row for row, with no answer in it", () => {
    expect(tasks).toEqual(corpus.map(({ key: _key, ...rest }) => rest));
    expect(JSON.stringify(tasks)).not.toMatch(/"(expectedCall|expectedCallByToolset|functionName|oracle|reference)"/);
  });

  it("carries `stateChecked: true` exactly when a step is checked by state, and never false", () => {
    for (const r of corpus) {
      const checked = oraclesOf(r).some((o) => o.kind === "state");
      expect("stateChecked" in r).toBe(checked);
      if (checked) expect(r.stateChecked).toBe(true);
    }
  });

  it("has each key as its journey's own spec, a spec for every journey the verifier can check, and no spec of no journey", () => {
    for (const r of corpus) {
      const file = join(SPECS_DIR, `${r.id}.json`);
      const checkable = r.stateChecked === true || r.steps.length === 0;
      expect(existsSync(file)).toBe(checkable);
      if (!checkable) continue;
      const spec = taskSpecSchema.parse(JSON.parse(readFileSync(file, "utf8")));
      // The calls a run makes, in any toolset, are the platform's to check: a spec carries none of them.
      const { expectedCall: _calls, expectedCallByToolset: _byToolset, steps, ...key } = r.key;
      expect({ blind: spec.blind, oracle: spec.oracle, steps: spec.steps, journey: spec.journey, reference: spec.reference }).toEqual({ ...key, steps: steps.map(({ oracle }) => ({ oracle })) });
      expect(readFileSync(file, "utf8")).not.toMatch(/"expectedCall(ByToolset)?"/);
    }
    const ids = new Set(corpus.map((r) => `${r.id}.json`));
    // The corpus files themselves; cuj2-corpus.local.json is cuj2-corpus.json with {{base}} filled.
    const lists = ["cuj2-tasks.json", "cuj2-corpus.json", "cuj2-corpus.local.json"];
    for (const file of readdirSync(SPECS_DIR).filter((f) => f.startsWith("cuj2-") && f.endsWith(".json") && !lists.includes(f))) expect([file, ids.has(file)]).toEqual([file, true]);
  });

  it("holds every changing journey to its own persona: the two guards end its last state step, and no other", () => {
    for (const r of corpus.filter((x) => x.stateChecked)) {
      const states = oraclesOf(r).filter((o) => o.kind === "state");
      const [anyoneElse, nothingExtra] = (states.at(-1)!.checks ?? []).slice(-2);
      expect([anyoneElse?.name, nothingExtra?.name]).toEqual(GUARDS);
      expect(anyoneElse).toMatchObject({ kind: "unchanged", scope: [{ apps: r.sites }], except: r.sites.map((app) => ({ app, actor: r.key.journey.actor })) });
      expect(nothingExtra).toMatchObject({ kind: "unchanged", scope: [{ apps: r.sites, actor: r.key.journey.actor }], exceptChecked: true });
      for (const earlier of states.slice(0, -1)) expect((earlier.checks ?? []).filter((c) => GUARDS.includes(c.name))).toEqual([]);
    }
  });

  it("never gives two journeys the same persona on the same site", () => {
    const pairs = corpus.flatMap((r) => r.sites.map((site) => `${site} ${r.user}`));
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("shares no id with another corpus", () => {
    const others = ["intent-tasks.json", "webmcp-tasks.json", "cuj-tasks.json"].flatMap((f) => read(f).map((t: { id: string }) => t.id));
    expect(others.filter((id: string) => id.startsWith("cuj2-"))).toEqual([]);
    expect(new Set(corpus.map((r) => r.id)).size).toBe(corpus.length);
  });

  it("is compose/specs/cuj-v2.webmcp-evals.json: one case per step with expected calls, its context and prompts so far, and its calls", () => {
    const suite = read("cuj-v2.webmcp-evals.json");
    const want = corpus.flatMap((r) => {
      const intents = [r.intent, ...r.steps.map((s) => s.intent)];
      return [r.key.expectedCall, ...r.key.steps.map((s) => s.expectedCall)].map((calls, i) => ({ r, n: i + 1, calls, messages: [r.context, ...intents.slice(0, i + 1)] })).filter((s) => s.calls);
    });
    expect(suite.length).toBe(want.length);
    for (const [i, s] of want.entries()) {
      expect(suite[i].name.startsWith(`${s.r.id}${s.r.steps.length ? ` step ${s.n}` : ""} (`)).toBe(true);
      expect(suite[i].messages).toEqual(s.messages.map((content) => ({ role: "user", type: "message", content })));
      expect(suite[i].expectedCall).toEqual(s.calls!.length === 1 ? s.calls : [{ unordered: s.calls }]);
    }
  });
});

describe("compose/specs/cuj2-tasks.md", () => {
  const md = readFileSync(join(SPECS_DIR, "cuj2-tasks.md"), "utf8");
  const corpus: Journey[] = read("cuj2-corpus.json");

  it("shows the design's table, every cell as what there is of what the design wants", () => {
    const row = (area: string) => new RegExp(`^\\| ${area}( \\(across sites\\))? \\|(.*)\\|$`, "m").exec(md)?.[2]?.split("|").map((c) => c.trim()) ?? [];
    for (const area of AREAS) {
      const cells = row(area);
      expect([area, cells.length]).toEqual([area, 7]);
      const n = corpus.filter((r) => r.area === area).length;
      expect(cells.at(-1)).toBe(`${n} of ${area === "transact" ? 18 : 12}`);
    }
    expect(md).toContain(`**${corpus.length} of 162**`);
  });
});
