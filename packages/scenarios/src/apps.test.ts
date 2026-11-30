import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_INFO, unlistedApps } from "./apps.js";
import { scenarios } from "./index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** A comma list as the gateway reads one. */
const list = (value: string) => value.split(",").map((x) => x.trim()).filter(Boolean);

/**
 * The gateway's APP_TARGETS keys and UNLISTED_APPS in a deployment file this repository ships. Both are read as
 * text: the gateway's block is the one that carries UNLISTED_APPS, and its APP_TARGETS is the last one before it.
 */
function gatewayLists(path: string): { served: string[]; unlisted: string[] } {
  const text = readFileSync(join(ROOT, path), "utf8");
  // compose.yaml: `UNLISTED_APPS: a,b`; the chart: `- name: UNLISTED_APPS` and its `value: "a,b"` on the next line.
  const unlisted = /^\s*UNLISTED_APPS:\s*(\S+)\s*$/m.exec(text) ?? /name: UNLISTED_APPS\s*\n\s*value:\s*"([^"]*)"/.exec(text);
  if (!unlisted) throw new Error(`${path}: no UNLISTED_APPS`);
  const before = text.slice(0, unlisted.index);
  const targets = before.slice(before.lastIndexOf("APP_TARGETS"));
  // Keys of the JSON object, whether its quotes are plain (compose) or escaped (the chart's printf).
  const served = [...targets.matchAll(/\\?"([a-z0-9-]+)\\?":\\?"http/g)].map((m) => m[1] as string);
  if (served.length === 0) throw new Error(`${path}: no APP_TARGETS before UNLISTED_APPS`);
  return { served, unlisted: list(unlisted[1] as string) };
}

describe("apps that belong to the scenarios that name them", () => {
  it("are the sites of the journey scenarios, the guide and the site network", () => {
    expect(unlistedApps().sort()).toEqual(
      ["hotels", "flights", "dining", "pizza", "cinema", "sports", "homes", "clinic", "events", "market", "air", "stays", "tables", "tickets", "care", "guide", "web"].sort(),
    );
  });

  // An unlisted app is advertised only by a scenario that names it, so one that no scenario names would be served to nobody.
  it("are each named by a scenario", () => {
    const named = new Set(scenarios.list().flatMap((s) => s.apps ?? []));
    expect(unlistedApps().filter((key) => !named.has(key))).toEqual([]);
  });

  // The gateway keeps an app out of other scenarios' workspaces by its own UNLISTED_APPS, not by the catalog. So every
  // deployment file is held to the catalog: an app it serves is in its UNLISTED_APPS exactly when the catalog says so.
  it.each(["compose.yaml", "compose.cuj-v2.yaml", "charts/benchme/templates/apps.yaml"])("%s lists as unlisted exactly the served apps the catalog marks so", (path) => {
    const { served, unlisted } = gatewayLists(path);
    expect(served).toContain("mail");
    const known = served.filter((key) => Object.hasOwn(APP_INFO, key));
    expect(known.filter((key) => unlisted.includes(key)).sort()).toEqual(known.filter((key) => APP_INFO[key]?.unlisted === true).sort());
  });
});

// The stack a cuj-v2 run starts (compose.cuj-v2.yaml) is cuj-v2's alone: a site added to the scenario and left out of
// it could not be minted there, and an app of another scenario would only cost the run memory.
describe("the stack of cuj-v2 alone", () => {
  const PATH = "compose.cuj-v2.yaml";
  const text = readFileSync(join(ROOT, PATH), "utf8");
  const { served } = gatewayLists(PATH);

  it("serves exactly the apps cuj-v2 names, and the verifier", () => {
    expect([...served].sort()).toEqual([...(scenarios.get("cuj-v2").apps ?? []), "verify"].sort());
  });

  it("runs every app it serves as compose.yaml defines it, after its own migration", () => {
    for (const app of served) {
      expect([app, text]).toEqual([app, expect.stringMatching(new RegExp(`^  ${app}:\\n    extends: \\{ file: compose\\.yaml, service: ${app} \\}`, "m"))]);
      expect([app, text]).toEqual([app, expect.stringMatching(new RegExp(`^  migrate-${app}:\\n    extends: \\{ file: compose\\.yaml, service: migrate-${app} \\}`, "m"))]);
    }
  });
});
