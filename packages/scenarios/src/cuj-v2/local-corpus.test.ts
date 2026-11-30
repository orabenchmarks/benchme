import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// The corpus tool's own reading of the address (tools/intent-corpus/cuj2/local.mjs): the test holds the files to the
// one place the address comes from, the cuj-v2 stack's compose file.
import { fillBase, sharedWorkspace, stackAddress } from "../../../../tools/intent-corpus/cuj2/local.mjs";
import { cujV2 } from "./index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const LOCAL = "compose/specs/cuj2-corpus.local.json";
const corpus = cujV2.docs.corpus!;
const address: string = sharedWorkspace(stackAddress(join(ROOT, "compose.cuj-v2.yaml")), cujV2.key, corpus.seed);

/**
 * Every place where `local` is not `neutral` with each `{{base}}` of its strings filled by the address, by path. Two
 * twins differ nowhere else: the same keys, the same lengths, the same numbers, booleans and nulls.
 */
function differences(neutral: unknown, local: unknown, path = "$"): string[] {
  if (typeof neutral === "string") return local === neutral.split("{{base}}").join(address) ? [] : [path];
  if (Array.isArray(neutral)) return Array.isArray(local) && local.length === neutral.length ? neutral.flatMap((v, i) => differences(v, local[i], `${path}[${i}]`)) : [path];
  if (neutral !== null && typeof neutral === "object") {
    if (local === null || typeof local !== "object" || Array.isArray(local)) return [path];
    const n = neutral as Record<string, unknown>;
    const l = local as Record<string, unknown>;
    return [...new Set([...Object.keys(n), ...Object.keys(l)])].flatMap((k) => (Object.hasOwn(n, k) && Object.hasOwn(l, k) ? differences(n[k], l[k], `${path}.${k}`) : [`${path}.${k}`]));
  }
  return Object.is(neutral, local) ? [] : [path];
}

describe("cuj-v2's corpus for benchme on one machine (cuj2-corpus.local.json)", () => {
  it("names the shared cuj-v2 workspace at the address the cuj-v2 stack serves", () => {
    expect(address).toBe("http://127.0.0.1:8080/w/shared-cuj-v2-4242");
  });

  it("holds no {{base}} anywhere", () => {
    expect(read(LOCAL)).not.toContain("{{base}}");
  });

  it("is the keyed corpus, record for record, each differing from its twin only where a {{base}} was filled", () => {
    const neutral = JSON.parse(read(corpus.keyed)) as { id: string }[];
    const local = JSON.parse(read(LOCAL)) as { id: string }[];
    expect(local.map((r) => r.id)).toEqual(neutral.map((r) => r.id));
    expect(differences(neutral, local)).toEqual([]);
  });

  // The corpus may hold no journey yet: the same comparison on a record shaped like one, with {{base}} at every depth.
  it("fills every {{base}} of a record, however deep, and changes nothing else", () => {
    const record = {
      id: "cuj2-stays-x-01",
      context: "Larchmere Stays is at {{base}}/stays/ and my mail arrives at {{base}}/mail/.",
      level: "hard",
      stateChecked: true,
      user: null,
      steps: [{ intent: "And then?", rubric: ["Signed in at {{base}}/stays/"], kind: "state" }],
      key: { reference: { calls: 3, writes: 1 }, oracle: { kind: "json", expect: { link: { value: "{{base}}/stays/stays/x" } } } },
    };
    const filled = fillBase(record, address);
    expect(JSON.stringify(filled)).not.toContain("{{base}}");
    expect(filled.context).toBe(`Larchmere Stays is at ${address}/stays/ and my mail arrives at ${address}/mail/.`);
    expect(differences(record, filled)).toEqual([]);
    // And the comparison bites: a twin that differs anywhere else, or keeps a {{base}}, is caught there.
    expect(differences(record, { ...filled, key: { ...filled.key, reference: { calls: 4, writes: 1 } } })).toEqual(["$.key.reference.calls"]);
    expect(differences(record, { ...filled, context: record.context })).toEqual(["$.context"]);
    expect(differences(record, { ...filled, extra: 1 })).toEqual(["$.extra"]);
  });

  it("is described where the corpus files are, and its address in the README's cuj-v2 section", () => {
    expect(read("compose/specs/README.md")).toContain("cuj2-corpus.local.json");
    expect(read("README.md")).toContain(address);
  });
});
