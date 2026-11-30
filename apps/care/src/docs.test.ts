import { CARE_ROLES, careRoleCounts, cujV2 } from "@benchme/scenarios";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { PAGE_KINDS } from "./site.js";

/**
 * docs/situations.md is what the journeys are written from: every row it names has to be a row the seed makes, or
 * a journey written from it is about nothing. This holds the ids, the roles and their counts to the rows at 4242.
 */
const here = dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(join(here, "..", "docs", "situations.md"), "utf8");
const { care: rows, personas } = cujV2.generate(4242);
const all = (pattern: RegExp): string[] => [...new Set([...doc.matchAll(pattern)].map((m) => m[0]))];

describe("apps/care/docs/situations.md, at seed 4242", () => {
  it("names appointments, prescriptions, referrals, refill requests, dependants, charges and personas that the rows hold", () => {
    const held: [RegExp, string[]][] = [
      [/\bapt_\d{4}\b/g, rows.appointments.map((a) => a.id)],
      [/\brx_\d{4}\b/g, rows.prescriptions.map((p) => p.id)],
      [/\bref_\d{4}\b/g, rows.referrals.map((r) => r.id)],
      [/\brfl_\d{4}\b/g, rows.refillRequests.map((r) => r.id)],
      [/\bdep_p\d{3}_\d\b/g, rows.dependants.map((d) => d.id)],
      [/\bch_seed_\d{3}\b/g, rows.charges.map((c) => c.id)],
      [/\bp-\d{3}\b/g, personas.map((p) => p.id)],
    ];
    for (const [pattern, ids] of held) {
      const named = all(pattern);
      expect(named.length).toBeGreaterThan(0);
      expect([String(pattern), named.filter((id) => !ids.includes(id))]).toEqual([String(pattern), []]);
    }
  });

  it("names clinicians, clinics, pharmacies, plans, help topics, roles, tools and page kinds that exist", () => {
    const known = new Set<string>([
      ...rows.clinicians.map((c) => c.id),
      ...rows.clinics.map((c) => c.id),
      ...rows.pharmacies.map((p) => p.id),
      ...rows.plans.map((p) => p.id),
      ...rows.topics.map((t) => t.id),
      ...rows.appointmentTypes.map((t) => t.id),
      ...CARE_ROLES,
      ...PAGE_KINDS,
      ...toolCatalog().list().map((t) => t.name),
      // Words of the design and the contract, not rows of the site's.
      ...["in-person", "only-speaker", "find-fit", "ask-first", "say-no", "look-up", "upcoming-*", "nothing extra", "cuj-v2"],
    ]);
    // A backticked word that looks like an id of the site's: lower case, with a hyphen.
    const slugs = all(/`[a-z]+(?:-[a-z0-9*]+)+`/g).map((s) => s.slice(1, -1));
    expect(slugs.length).toBeGreaterThan(60);
    expect(slugs.filter((s) => !known.has(s))).toEqual([]);
    for (const fault of rows.faults) expect(doc).toContain(fault.key.split(":").slice(0, 3).join(":"));
  });

  it("gives the roles' counts as the generator's plan has them, and each persona it lists under a role holds it", () => {
    const counts = { ...careRoleCounts(), "no-account": 16 };
    for (const [role, count] of Object.entries(counts)) expect(doc).toContain(`| \`${role}\` | ${count} |`);
    const table = doc.slice(doc.indexOf("## Roles"), doc.indexOf("Budget against"));
    for (const line of table.split("\n").filter((l) => l.startsWith("| `"))) {
      const role = /^\| `([a-z0-9-]+)`/.exec(line)?.[1] as string;
      for (const id of line.match(/\bp-\d{3}\b/g) ?? []) expect([id, rows.personaRoles[id]]).toEqual([id, role]);
      expect([role, (line.match(/\bp-\d{3}\b/g) ?? []).length]).toEqual([role, counts[role as keyof typeof counts]]);
    }
  });
});
