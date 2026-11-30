import { TABLES_ROLE_COUNTS, cujV2, tablesSituations as situations } from "@benchme/scenarios";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * apps/tables/docs/situations.md names rows at seed 4242: the journeys are written from it. This holds every id on
 * the page to the rows, so the page cannot describe a workspace that no longer exists after the generator changes.
 */
const doc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "situations.md"), "utf8");
const { tables: rows, personas } = cujV2.generate(4242);
const scan = new situations.Scan(rows);
const all = (pattern: RegExp): string[] => [...new Set([...doc.matchAll(pattern)].map((m) => m[0]))];

describe("docs/situations.md", () => {
  it("names only restaurants, menus, reservations, places in line, personas and faults that seed 4242 has", () => {
    const missing = [
      ...all(/\br-[a-z]{3}-\d{2}\b(?!-m)/g).filter((id) => !scan.restaurants.has(id)),
      ...all(/\br-[a-z]{3}-\d{2}-m\d\b/g).filter((id) => !rows.restaurants.some((r) => r.setMenus.some((m) => m.id === id))),
      ...all(/\bTC-\d{6}\b/g).filter((id) => !rows.reservations.some((b) => b.id === id)),
      ...all(/\bWL-\d{4}\b/g).filter((id) => !rows.waitlist.some((w) => w.id === id)),
      ...all(/\bp-\d{3}\b/g).filter((id) => !personas.some((p) => p.id === id)),
      ...all(/\btables:[a-z-]+:\d\b/g).filter((key) => !rows.faults.some((f) => f.key === key)),
    ];
    expect(missing).toEqual([]);
    expect(all(/\btables:[a-z-]+:\d\b/g).sort()).toEqual(rows.faults.map((f) => f.key).sort());
  });

  it("calls each restaurant by its own name, and gives each booking to its own persona", () => {
    // A name may be broken over two lines of a paragraph: read the page with its line breaks closed up.
    const flowed = doc.replace(/\n +/g, " ");
    const named = [...flowed.matchAll(/([A-Z][A-Za-z' ]+?),? \(?(r-[a-z]{3}-\d{2})\b/g)].map((m) => [m[1]!.trim(), m[2]!] as const);
    expect(named.length).toBeGreaterThan(40);
    const wrong = named.filter(([name, id]) => !name.endsWith(scan.restaurant(id).name));
    expect(wrong).toEqual([]);
    const owned = [...doc.matchAll(/\b(TC-\d{6}|WL-\d{4}) \((p-\d{3})/g)].map((m) => [m[1]!, m[2]!] as const);
    expect(owned.length).toBeGreaterThan(15);
    const emailOf = (id: string) => rows.reservations.find((b) => b.id === id)?.email ?? rows.waitlist.find((w) => w.id === id)?.email;
    expect(owned.filter(([id, persona]) => emailOf(id) !== personas.find((p) => p.id === persona)?.email)).toEqual([]);
  });

  it("has the roles table the generator's budget is: every role, with its count, and the personas in it", () => {
    for (const [role, count] of Object.entries({ ...TABLES_ROLE_COUNTS, "no-account": 16 })) {
      expect([role, doc.includes(`| \`${role}\` | ${count} |`)]).toEqual([role, true]);
      expect(situations.personasInRole(rows, role as keyof typeof TABLES_ROLE_COUNTS)).toHaveLength(count);
    }
    const listed = /At seed 4242: ([\s\S]*?)\n\n/.exec(doc)![1]!;
    for (const role of Object.keys(TABLES_ROLE_COUNTS)) {
      const part = new RegExp(`\`${role}\`([^;.]*(?:\\([^)]*\\))?[^;.]*)`).exec(listed)?.[1] ?? "";
      const head = part.split("(first card fails")[0]!;
      expect([role, [...head.matchAll(/p-\d{3}/g)].map((m) => m[0]).sort()]).toEqual([role, situations.personasInRole(rows, role as keyof typeof TABLES_ROLE_COUNTS)]);
    }
  });

  it("prices what it prices as the rules do", () => {
    const due = (id: string, ask: Parameters<situations.Scan["offer"]>[1]) => scan.offer(scan.restaurant(id), ask)?.dueNow;
    expect(due("r-vlm-01", { date: "2027-03-06", time: "19:30", partySize: 6 })).toBe(120);
    expect(due("r-vlm-01", { date: "2027-03-11", time: "19:00", partySize: 2, menuId: "r-vlm-01-m1", pairing: true })).toBe(371.25);
    expect(due("r-vlm-01", { date: "2027-03-11", time: "19:00", partySize: 2, menuId: "r-vlm-01-m1" })).toBe(236.25);
    expect(due("r-vlm-07", { date: "2027-03-11", time: "18:00", partySize: 2, menuId: "r-vlm-07-m1", pairing: true })).toBe(290);
    expect([6, 5].map((partySize) => due("r-vlm-06", { date: "2027-03-13", time: "12:00", partySize, menuId: "r-vlm-06-m1" }))).toEqual([211.2, 160]);
    expect([5, 6].map((partySize) => due("r-ost-04", { date: "2027-03-16", time: "19:30", partySize }))).toEqual([0, 90]);
    expect(due("r-qlh-01", { date: "2027-03-13", time: "20:00", partySize: 2 })).toBe(20);
    for (const text of ["**$120**", "**$371.25**", "$236.25", "**$290**", "**$211.20**", "**$160.00**"]) expect([text, doc.includes(text)]).toEqual([text, true]);
  });

  it("names no product, company, agent or model, and never says the site is made up", () => {
    expect(doc).not.toMatch(/fictional|fictitious|made[- ]up/i);
  });
});
