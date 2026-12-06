import { scenarios, type Scenario } from "@benchme/scenarios";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DirectoryTaskLists, PUBLIC_LIST_NAME, publicTaskOf } from "./task-lists.js";
import { toolCatalogsDirOf, toolsetCatalogsDirBeside } from "./tool-catalogs.js";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SPECS_DIR = join(ROOT, "compose/specs");
const PUBLIC_LISTS = new DirectoryTaskLists(SPECS_DIR);
const read = (path: string): unknown => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const withCorpus = scenarios.list().filter((s) => s.docs.corpus);

describe("the public task lists", () => {
  it.each(withCorpus.map((s) => [s.key, s] as const))("%s: the list its corpus names, every record of it, in the page's terms", (_key, s) => {
    const list = PUBLIC_LISTS.listOf(s)!;
    const rows = read(s.docs.corpus!.public) as Record<string, unknown>[];
    expect(list).toHaveLength(s.docs.corpus!.tasks);
    expect(list.map((t) => t.id)).toEqual(rows.map((r) => r.id));
    for (const t of list) expect(t.steps.every((step) => step.prompt.length > 0 && (step.check === "state" || step.check === "json"))).toBe(true);
  });

  it("reads each corpus's shape: a conversation's steps and their criteria, a level and its very hard flag, an app or apps, an oracle or a kind", () => {
    const step = (prompt: string, check: "state" | "json", rubric: string[] = []) => ({ prompt, check, rubric });
    expect(publicTaskOf({ id: "a", intent: "Do it.", app: "warehouse", oracle: "state", summary: "It is done.", surfaces: ["pages"] })).toEqual({ id: "a", sites: ["warehouse"], area: null, level: null, veryHard: false, steps: [step("Do it.", "state")] });
    expect(publicTaskOf({ id: "b", intent: "Which?", app: "hotels", oracle: "json", rubric: ["Right."] })).toEqual({ id: "b", sites: ["hotels"], area: null, level: null, veryHard: false, steps: [step("Which?", "json", ["Right."])] });
    expect(publicTaskOf({ id: "c", intent: "Book it.", apps: ["flights", "hotels"], app: "flights", area: "plan-across-sites", level: "hard", veryHard: true, kind: "state", rubric: ["One."], steps: [{ intent: "And?", kind: "json", rubric: ["Two."] }] })).toEqual({
      id: "c",
      sites: ["flights", "hotels"],
      area: "plan-across-sites",
      level: "hard",
      veryHard: true,
      steps: [step("Book it.", "state", ["One."]), step("And?", "json", ["Two."])],
    });
    // cuj-v2's records name their sites `sites`, and carry a vertical, a level of four and no very hard flag.
    expect(
      publicTaskOf({ id: "e", vertical: "travel", verticals: ["travel", "dining"], sites: ["air", "tables"], area: "plan", level: "very-hard", start: "on-site", polarity: "positive", tags: [], user: "p-007", context: "Today is …", intent: "Plan it.", rubric: ["One."], steps: [{ intent: "Book it.", kind: "state", rubric: ["Two."] }], kind: "json" }),
    ).toEqual({ id: "e", sites: ["air", "tables"], area: "plan", level: "very-hard", veryHard: false, steps: [step("Plan it.", "json", ["One."]), step("Book it.", "state", ["Two."])] });
    // A list's summary is never carried: some name the right outcome outright.
    expect(Object.keys(publicTaskOf({ id: "d", intent: "x", summary: "the answer" }))).not.toContain("summary");
  });

  it("refuses to read anything but a public list: a keyed corpus or an answer key is no list, even beside the public ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "benchme-lists-"));
    for (const f of ["cuj-tasks.json", "cuj-corpus.json", "intent-order-01.json"]) copyFileSync(join(SPECS_DIR, f), join(dir, f));
    const lists = new DirectoryTaskLists(dir);
    const named = (path: string) => ({ key: "x", docs: { page: "README.md", corpus: { tasks: 1, seed: 1, public: path, keyed: "k", derivations: "d" } } }) as Pick<Scenario, "key" | "docs">;
    expect(lists.listOf(named("compose/specs/cuj-tasks.json"))).toHaveLength(120);
    for (const path of ["compose/specs/cuj-corpus.json", "compose/specs/intent-order-01.json", "compose/specs/../specs/cuj-corpus.json", "cuj-tasks.json/../cuj-corpus.json"]) expect([path, lists.listOf(named(path))]).toEqual([path, null]);
    expect([PUBLIC_LIST_NAME.test("cuj-tasks.json"), PUBLIC_LIST_NAME.test("cuj-corpus.json"), PUBLIC_LIST_NAME.test("intent-order-01.json"), PUBLIC_LIST_NAME.test(".cuj-tasks.json")]).toEqual([true, false, false, false]);
  });

  it("is no list where it cannot be read: no corpus, no directory, no file, not JSON, not a list", () => {
    const dir = mkdtempSync(join(tmpdir(), "benchme-lists-"));
    writeFileSync(join(dir, "broken-tasks.json"), "{ not json");
    writeFileSync(join(dir, "object-tasks.json"), '{"id":"a"}');
    const named = (path: string) => ({ key: "x", docs: { page: "README.md", corpus: { tasks: 1, seed: 1, public: path, keyed: "k", derivations: "d" } } }) as Pick<Scenario, "key" | "docs">;
    expect(new DirectoryTaskLists(dir).listOf(scenarios.get("shops-v1"))).toBeNull();
    expect(new DirectoryTaskLists(null).listOf(scenarios.get("cuj-v1"))).toBeNull();
    for (const f of ["missing-tasks.json", "broken-tasks.json", "object-tasks.json"]) expect([f, new DirectoryTaskLists(dir).listOf(named(f))]).toEqual([f, null]);
  });
});

describe("the image", () => {
  const dockerfile = readFileSync(join(ROOT, "docker/app.Dockerfile"), "utf8");

  it("carries the scenarios' public lists and the sites' tool catalogs beside the gateway, each by name, and nothing else from the corpus directory", () => {
    const copies = [...dockerfile.matchAll(/^COPY\s+(?!--from)(.+)$/gm)].map((m) => (m[1] as string).trim().split(/\s+/));
    const fromSpecs = copies.filter((args) => args.some((a) => a.startsWith("compose/")));
    const [line, catalogs, ...toolsets] = fromSpecs as [string[], string[], ...string[][]];
    expect(line.at(-1)).toBe("./apps/gateway/tasks/");
    const sources = line.slice(0, -1);
    expect(sources.every((src) => src.startsWith("compose/specs/") && PUBLIC_LIST_NAME.test(src.slice("compose/specs/".length)))).toBe(true);
    expect(new Set(sources)).toEqual(new Set(withCorpus.map((s) => s.docs.corpus!.public)));
    // The catalogs: every catalog file the repository has, in tools/ beside the lists, where the gateway looks for them.
    expect(catalogs.at(-1)).toBe("./apps/gateway/tasks/tools/");
    expect(new Set(catalogs.slice(0, -1))).toEqual(new Set(readdirSync(join(SPECS_DIR, "tools")).map((f) => `compose/specs/tools/${f}`)));
    expect(catalogs.slice(0, -1).every((src) => /^compose\/specs\/tools\/[a-z][a-z0-9-]*\.json$/.test(src))).toBe(true);
    expect(toolCatalogsDirOf("/app/apps/gateway/tasks")).toBe("/app/apps/gateway/tasks/tools");
    // The other toolsets' catalogs: every one the repository has, each by name, in the folder of its toolset beside tools/.
    const setsDir = join(SPECS_DIR, "toolsets");
    const sets = readdirSync(setsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect(sets.length).toBeGreaterThan(0);
    expect(new Set(toolsets.map((args) => args.at(-1)))).toEqual(new Set(sets.map((id) => `./apps/gateway/tasks/toolsets/${id}/`)));
    expect(toolsets).toHaveLength(sets.length);
    for (const args of toolsets) {
      const id = (args.at(-1) as string).split("/").at(-2) as string;
      expect([id, new Set(args.slice(0, -1))]).toEqual([id, new Set(readdirSync(join(setsDir, id)).map((f) => `compose/specs/toolsets/${id}/${f}`))]);
      expect([id, args.slice(0, -1).every((src) => /^compose\/specs\/toolsets\/[a-z][a-z0-9-]*@[0-9][0-9.]*\/[a-z][a-z0-9-]*\.json$/.test(src))]).toEqual([id, true]);
    }
    expect(toolsetCatalogsDirBeside("/app/apps/gateway/tasks/tools")).toBe("/app/apps/gateway/tasks/toolsets");
    // And nothing copies the whole of compose/ or its specs, or the whole context: no glob, no directory.
    expect(dockerfile).not.toMatch(/^COPY\s+(?:\S+\s+)*compose\/?(?:specs\/?)?\s/m);
    expect(dockerfile).not.toMatch(/^COPY\s+.*compose\/specs\/\*/m);
    expect(dockerfile).not.toMatch(/^COPY\s+(?:--\S+\s+)*\.\s/m);
  });
});
