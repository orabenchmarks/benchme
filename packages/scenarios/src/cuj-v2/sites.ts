/**
 * The sites of cuj-v2, wave 1 (docs/scenarios/cuj-v2-design.md, section 3): a
 * site's id is its app key, the gateway's name for it and the key of its rows
 * in what the scenario generates. A site's name is in the app catalog
 * (../apps.ts); the vertical it belongs to is here, where the corpus and the
 * tool catalog read it.
 */
export const CUJ2_SITES = ["market", "air", "stays", "tables", "tickets", "care"] as const;
export type Cuj2Site = (typeof CUJ2_SITES)[number];

/** A kind of business. A journey belongs to one, and a tool carries its site's. */
export const CUJ2_VERTICALS = ["commerce", "travel", "dining", "entertainment", "health"] as const;
export type Cuj2Vertical = (typeof CUJ2_VERTICALS)[number];

export const CUJ2_SITE_VERTICAL: Readonly<Record<Cuj2Site, Cuj2Vertical>> = {
  market: "commerce",
  air: "travel",
  stays: "travel",
  tables: "dining",
  tickets: "entertainment",
  care: "health",
};

export const isCuj2Site = (key: string): key is Cuj2Site => (CUJ2_SITES as readonly string[]).includes(key);
