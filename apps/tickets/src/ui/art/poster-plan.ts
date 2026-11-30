import type { ArtLayout, Zone } from "./poster-canvas.js";
import { type Fit, fit, SUB_SIZES, TITLE_SIZES } from "./poster-fit.js";
import { LAYOUTS } from "./poster-layouts.js";
import { splitTitle } from "./poster-lettering.js";
import { type Motif, motifFor } from "./poster-motifs.js";
import { type Palette, PALETTES } from "./poster-palettes.js";
import { contrast, hash, weighted } from "./poster-rng.js";
import { affinity, type Tag, tagsFor } from "./poster-tags.js";
import { TYPES, type TypeTreatment } from "./poster-type.js";

/**
 * A poster's design, decided once from what it is (kind, genre, id, title) and shared by its art and its lettering:
 * which layout draws it, in which palette, lettered by which treatment, with its title at the top or the bottom and
 * at what size. Each choice is a weighted pick by its own hash of the id, weighted by how well the item's moods meet
 * the genre's, so two films of one genre rarely land on the same layout, palette and hand together.
 */
export interface Plan {
  layout: ArtLayout;
  palette: Palette;
  type: TypeTreatment;
  at: Zone;
  motif: Motif;
  seed: number;
  head: string;
  sub?: string;
  title: Fit;
  subFit?: Fit;
  /** The heights (in the poster's 400×600 units) the lettering takes at the top and the bottom. */
  calmTop: number;
  calmBot: number;
  inks: Inks;
}

/** The lettering's colours, each chosen to read on the art under it. */
export interface Inks {
  ink: string;
  ink2: string;
  accent: string;
  ground: string;
  top: string;
  bottom: string;
  /** Whether the title's ink is the light one (dark art under it). */
  lightInk: boolean;
}

export interface PlanSubject {
  id: string;
  kind: string;
  genre: string;
  title: string;
}

/** A pick among the items that share at least `least` of the moods wanted (fewer if none do), weighted by how many. */
function pickBy<T extends { tags: readonly Tag[] }>(items: readonly T[], wanted: readonly Tag[], h: number, ok: (x: T) => boolean, least = 1): T {
  const scored = items.filter(ok).map((item) => ({ item, weight: affinity(item.tags, wanted) }));
  for (let need = least; need >= 1; need--) {
    const pool = scored.filter((x) => x.weight >= need);
    if (pool.length) return weighted(pool, h);
  }
  return weighted(scored.map((x) => ({ item: x.item, weight: 1 })), h);
}

const better = (on: string, a: string, b: string): string => (contrast(on, a) >= contrast(on, b) ? a : b);

function inksFor(layout: ArtLayout, p: Palette, at: Zone): Inks {
  const other: Zone = at === "top" ? "bottom" : "top";
  const ground = layout.tone(p, at);
  const ink = better(ground, p.inkLight, p.inkDark);
  const ink2 = better(layout.tone(p, other), p.inkLight, p.inkDark);
  const accent = [p.accent, p.accent2, p.hi].find((c) => contrast(c, ground) >= 3.2) ?? ink;
  return { ink, ink2, accent, ground, top: layout.tone(p, "top"), bottom: layout.tone(p, "bottom"), lightInk: ink === p.inkLight };
}

/** The largest sub-title size class no bigger than about half the title. */
const subMax = (titleSize: number): number => Math.max(1, SUB_SIZES.filter((s) => s <= titleSize * 0.56).length);

/**
 * The salt every pick is hashed with. Any value gives a fair spread; this one was chosen (by trying a few thousand
 * against the catalogue) so that neighbours in the listings and films of one genre come out least alike.
 */
export const SALT = "s1224";

export function plan(s: PlanSubject): Plan {
  return planWith(s, SALT);
}

export function planWith(s: PlanSubject, salt: string): Plan {
  const wanted = tagsFor(s.kind, s.genre);
  const h = (what: string) => hash(`${salt}|${s.id}|${what}`);
  const type = pickBy(TYPES, wanted, h("type"), (t) => !t.kinds || t.kinds.includes(s.kind), 2);
  const at = type.at[h("at") % type.at.length] as Zone;
  const layout = pickBy(LAYOUTS, wanted, h("layout"), (l) => !l.kinds || l.kinds.includes(s.kind), 2);
  const palette = pickBy(PALETTES, wanted, h("palette"), (p) => layout.pal === "any" || (layout.pal === "light") === p.light);
  const { head, sub } = splitTitle(s.title);
  const title = fit(head, { key: `${type.id}/title`, ...type.title }, TITLE_SIZES);
  const subFit = sub ? fit(sub, { key: `${type.id}/sub`, measure: type.title.measure, min: 1, max: subMax(title.size), maxLines: 2, room: 99, lh: 1.2 }, SUB_SIZES) : undefined;
  const headH = 8 + type.headExtra + title.lines * title.size * type.title.lh + (subFit ? subFit.lines * subFit.size * 1.2 + 2 : 0);
  const near = headH * 4 + 12;
  const far = type.foot * 4;
  return {
    layout,
    palette,
    type,
    at,
    motif: motifFor(s.title, s.genre),
    seed: h("art"),
    head,
    sub,
    title,
    subFit,
    calmTop: at === "top" ? near : far,
    calmBot: at === "top" ? far : near,
    inks: inksFor(layout, palette, at),
  };
}
