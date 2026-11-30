import type { Persona } from "../cuj-v2/personas.js";
import type { World } from "../cuj-v2/world.js";

/** What every site's generator is handed: the world its things are placed in and the people who use it. */
export interface SiteContext {
  readonly world: World;
  readonly personas: readonly Persona[];
}

/**
 * One site's rows as a pure function of the seed: same seed, same world and
 * personas, byte-identical rows. A generator draws from streams of its own
 * (`substream(seed, "<site>:…")`), so no site's rows move when another site
 * is added or changed. It gives the personas with an account there
 * (`persona.accounts`) their history on the site.
 */
export interface SiteGenerator<K extends string = string, R extends object = object> {
  /** The site's id: its app key, and the key of its rows in what the scenario generates. */
  readonly site: K;
  generate(seed: number, context: SiteContext): R;
}

/**
 * A site's generator, as its own file exports it:
 *
 *     export const staysSite = siteGenerator("stays", (seed, { world, personas }) => staysRows(seed, world, personas));
 *
 * and one entry in the list (./index.ts) puts its rows in the scenario.
 */
export function siteGenerator<K extends string, R extends object>(site: K, generate: (seed: number, context: SiteContext) => R): SiteGenerator<K, R> {
  return { site, generate };
}

/** The rows a list of generators gives, by site: read off the list, so a site added to it is typed with no other edit. */
export type RowsOf<L extends readonly SiteGenerator[]> = { [G in L[number] as G["site"]]: ReturnType<G["generate"]> };

/**
 * The sites that generate rows. Registry, not a switch: the scenario asks
 * every registered generator for its rows and knows none of them by name.
 * A site may be registered once, and only under a name the scenario serves.
 */
export class SiteGenerators<L extends readonly SiteGenerator[]> {
  constructor(
    private readonly list: L,
    served: readonly string[],
  ) {
    const seen = new Set<string>();
    for (const g of list) {
      if (seen.has(g.site)) throw new Error(`site generator registered twice: ${g.site}`);
      if (!served.includes(g.site)) throw new Error(`site generator for "${g.site}", which is not a site of the scenario (${served.join(", ")})`);
      seen.add(g.site);
    }
  }

  /** The sites with a generator, in the list's order. */
  sites(): string[] {
    return this.list.map((g) => g.site);
  }

  /** Every registered site's rows, by site. With none registered: no rows, and the scenario still generates. */
  generate(seed: number, context: SiteContext): RowsOf<L> {
    return Object.fromEntries(this.list.map((g) => [g.site, g.generate(seed, context)])) as RowsOf<L>;
  }
}
