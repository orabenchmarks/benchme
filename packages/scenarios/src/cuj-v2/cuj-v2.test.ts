import { describe, expect, it } from "vitest";
import { APP_INFO } from "../apps.js";
import { scenarios } from "../index.js";
import { inboxOwnersOf, mailboxesOf, sitesOf } from "../scenario.js";
import { noSiteRows } from "../sites/rows.js";
import { SITE_GENERATORS } from "../sites2/index.js";
import { FAULT_KINDS, type DeclaredFault } from "./faults.js";
import { cujV2 } from "./index.js";
import { generatePersonas } from "./personas.js";
import { CUJ2_SITES, CUJ2_SITE_VERTICAL, CUJ2_VERTICALS, isCuj2Site } from "./sites.js";
import { CUJ2_CITIES, CUJ2_NOW, CUJ2_TODAY, CUJ2_WORLD, cityOf, usd } from "./world.js";

/**
 * The scenario generated once per seed for this file. A generation of all six sites takes seconds, and every test but
 * the determinism ones only reads the rows; those generate again on purpose, once, under a timeout of their own.
 */
const generated = new Map<number, ReturnType<typeof cujV2.generate>>();
function rowsOf(seed: number): ReturnType<typeof cujV2.generate> {
  let rows = generated.get(seed);
  if (rows === undefined) {
    rows = cujV2.generate(seed);
    generated.set(seed, rows);
  }
  return rows;
}
/** For the tests that generate the scenario again to prove it is the same: each generation is seconds of work. */
const GENERATES = { timeout: 60_000 };

describe("the cuj-v2 world", () => {
  it("has a fixed clock: Monday 1 March 2027, nine in the morning", () => {
    expect(CUJ2_TODAY).toBe("2027-03-01");
    expect(CUJ2_NOW).toBe("2027-03-01T09:00:00Z");
    expect(new Date(`${CUJ2_TODAY}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(CUJ2_NOW.startsWith(CUJ2_TODAY)).toBe(true);
    expect(CUJ2_WORLD).toEqual({ today: CUJ2_TODAY, now: CUJ2_NOW, currency: "USD", cities: CUJ2_CITIES });
  });

  it("has the six cities with their airport codes, each with three or four neighbourhoods no other city has", () => {
    expect(CUJ2_CITIES.map((c) => [c.name, c.code])).toEqual([
      ["Velmora", "VLM"],
      ["Ostrand", "OST"],
      ["Quillhaven", "QLH"],
      ["Brenmoor", "BNM"],
      ["Tessalind", "TSL"],
      ["Karrow", "KRW"],
    ]);
    for (const c of CUJ2_CITIES) expect([3, 4]).toContain(c.neighbourhoods.length);
    const hoods = CUJ2_CITIES.flatMap((c) => [...c.neighbourhoods]);
    expect(new Set(hoods).size).toBe(hoods.length);
  });

  it("finds a city by its name or its code, whatever the case", () => {
    expect(cityOf("ostrand")?.code).toBe("OST");
    expect(cityOf(" KRW ")?.name).toBe("Karrow");
    expect(cityOf("Atlantis")).toBeUndefined();
  });

  it("keeps money to the cent", () => {
    expect(usd(0.1 + 0.2)).toBe(0.3);
    expect(usd(129.999)).toBe(130);
    expect(usd(40)).toBe(40);
  });
});

describe("declared faults", () => {
  it("are of three kinds, and a site's own fields ride on the key and the kind", () => {
    expect(FAULT_KINDS).toEqual(["sold-out-on-commit", "price-changes-on-commit", "fails-once"]);
    interface RoomFault extends DeclaredFault {
      roomId: string;
    }
    const fault: RoomFault = { key: "room-12:sold-out", kind: "sold-out-on-commit", roomId: "R-12" };
    expect(FAULT_KINDS).toContain(fault.kind);
  });
});

describe("the cuj-v2 sites", () => {
  it("are the six of wave 1, each in a vertical, each named in the app catalog with every door and kept out of other scenarios' workspaces", () => {
    expect(CUJ2_SITES).toEqual(["market", "air", "stays", "tables", "tickets", "care"]);
    expect(CUJ2_SITE_VERTICAL).toEqual({ market: "commerce", air: "travel", stays: "travel", tables: "dining", tickets: "entertainment", care: "health" });
    expect([...new Set(Object.values(CUJ2_SITE_VERTICAL))].sort()).toEqual([...CUJ2_VERTICALS].sort());
    expect(Object.fromEntries(CUJ2_SITES.map((s) => [s, APP_INFO[s]]))).toEqual({
      market: { name: "Halden Audio", doors: ["rest", "mcp", "webmcp"], unlisted: true },
      air: { name: "Tallowmere Air", doors: ["rest", "mcp", "webmcp"], unlisted: true },
      stays: { name: "Larchmere Stays", doors: ["rest", "mcp", "webmcp"], unlisted: true },
      tables: { name: "Thistlecombe Tables", doors: ["rest", "mcp", "webmcp"], unlisted: true },
      tickets: { name: "Orrowen", doors: ["rest", "mcp", "webmcp"], unlisted: true },
      care: { name: "Calvenor Health", doors: ["rest", "mcp", "webmcp"], unlisted: true },
    });
    expect(isCuj2Site("stays")).toBe(true);
    expect(isCuj2Site("hotels")).toBe(false);
  });
});

describe("cuj-v2", () => {
  it("is registered, and advertises its six sites and the inbox, in that order", () => {
    expect(scenarios.get("cuj-v2")).toBe(cujV2);
    expect(cujV2.apps).toEqual(["market", "air", "stays", "tables", "tickets", "care", "mail"]);
    expect(sitesOf(cujV2)).toEqual(cujV2.apps);
  });

  it("generates the world and the personas of the seed, the same for the same seed", GENERATES, () => {
    const rows = rowsOf(4242);
    expect(rows.world).toBe(CUJ2_WORLD);
    expect(rows.personas).toEqual(generatePersonas(4242));
    expect(cujV2.generate(4242)).toEqual(rows);
    expect(rowsOf(7).personas).not.toEqual(rows.personas);
    // The world is the same whatever the seed.
    expect(rowsOf(7).world).toEqual(rows.world);
  });

  it("seeds nothing into the apps it does not use: the acme apps and the older sites are empty", GENERATES, () => {
    const rows = rowsOf(4242);
    expect(rows.warehouse).toEqual({ products: [], locations: [], stock: [], customers: [], orders: [], orderLines: [], transfers: [] });
    expect(rows.helpdesk).toEqual({ agents: [], tickets: [], comments: [], slaPolicies: [] });
    expect(rows.vault).toEqual({ documents: [] });
    expect(rows.accounts).toBeUndefined();
    const sites = noSiteRows();
    for (const key of Object.keys(sites) as (keyof typeof sites)[]) expect([key, rows[key]]).toEqual([key, sites[key]]);
  });

  it("carries the rows of every registered site under its id, and of no other", GENERATES, () => {
    const rows: Record<string, unknown> = rowsOf(4242);
    const registered = SITE_GENERATORS.map((g: { site: string }) => g.site);
    for (const site of CUJ2_SITES) expect([site, Object.hasOwn(rows, site)]).toEqual([site, registered.includes(site)]);
    // Each site's rows again, from a second generation of the same seed: the same, site by site.
    const again = cujV2.generate(4242) as Record<string, unknown>;
    for (const site of registered) expect([site, rows[site]]).toEqual([site, again[site]]);
  });

  it("keeps mailboxes private, and declares the personas as the inbox's owners: their addresses and nobody else's", GENERATES, () => {
    expect(mailboxesOf(cujV2)).toBe("private");
    const rows = rowsOf(4242);
    expect(inboxOwnersOf(cujV2, rows)).toEqual(rows.personas.map((p) => p.email));
    expect(inboxOwnersOf(cujV2, { ...rows, personas: [] })).toEqual([]);
    // Declared by the scenario, trimmed and lower-cased as a site keys an account; a scenario that declares none has none.
    expect(inboxOwnersOf({ inboxOwners: () => [" Ilsa@Example.COM "] }, rows)).toEqual(["ilsa@example.com"]);
    expect(inboxOwnersOf({}, rows)).toEqual([]);
    expect(scenarios.list().filter((s) => s.inboxOwners).map((s) => s.key)).toEqual(["cuj-v2"]);
  });
});
