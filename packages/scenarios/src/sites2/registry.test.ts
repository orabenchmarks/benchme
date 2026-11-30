import { describe, expect, it } from "vitest";
import { generatePersonas } from "../cuj-v2/personas.js";
import { CUJ2_WORLD } from "../cuj-v2/world.js";
import { substream } from "../prng.js";
import { SiteGenerators, siteGenerator, type RowsOf, type SiteContext } from "./registry.js";

const context: SiteContext = { world: CUJ2_WORLD, personas: generatePersonas(4242) };

/** Two sites in miniature, as a site's own file would export them. */
const stays = siteGenerator("stays", (seed, { world, personas }) => ({
  hotels: world.cities.map((c) => `${c.name} Hotel`),
  guests: personas.filter((p) => p.accounts.includes("stays")).map((p) => p.email),
  draw: substream(seed, "stays")(),
}));
const air = siteGenerator("air", (seed, { world }) => ({ airports: world.cities.map((c) => c.code), draw: substream(seed, "air")() }));

describe("the site generators", () => {
  it("with none registered, generates no rows and does not throw", () => {
    const none = new SiteGenerators([] as const, ["stays", "air"]);
    expect(none.sites()).toEqual([]);
    expect(none.generate(4242, context)).toEqual({});
  });

  it("gives each registered site's rows under its id, from the seed, the world and the personas", () => {
    const sites = new SiteGenerators([stays, air] as const, ["stays", "air", "care"]);
    expect(sites.sites()).toEqual(["stays", "air"]);
    const rows = sites.generate(4242, context);
    expect(Object.keys(rows)).toEqual(["stays", "air"]);
    expect(rows.stays.hotels).toEqual(["Velmora Hotel", "Ostrand Hotel", "Quillhaven Hotel", "Brenmoor Hotel", "Tessalind Hotel", "Karrow Hotel"]);
    expect(rows.stays.guests).toHaveLength(32);
    expect(rows.air.airports).toEqual(["VLM", "OST", "QLH", "BNM", "TSL", "KRW"]);
    expect(sites.generate(4242, context)).toEqual(rows);
    expect(sites.generate(4243, context).stays.draw).not.toBe(rows.stays.draw);
  });

  it("a site added to the list moves no other site's rows", () => {
    const alone = new SiteGenerators([stays] as const, ["stays", "air"]).generate(4242, context);
    const both = new SiteGenerators([air, stays] as const, ["stays", "air"]).generate(4242, context);
    expect(both.stays).toEqual(alone.stays);
  });

  it("types the rows off the list: a site's rows are its generator's", () => {
    const rows: RowsOf<readonly [typeof stays, typeof air]> = new SiteGenerators([stays, air] as const, ["stays", "air"]).generate(1, context);
    const draw: number = rows.air.draw;
    const guests: string[] = rows.stays.guests;
    expect(typeof draw).toBe("number");
    expect(Array.isArray(guests)).toBe(true);
  });

  it("refuses a site registered twice, and a site the scenario does not serve", () => {
    expect(() => new SiteGenerators([stays, stays] as const, ["stays"])).toThrow(/registered twice: stays/);
    expect(() => new SiteGenerators([air] as const, ["stays"])).toThrow(/"air", which is not a site of the scenario/);
  });
});
