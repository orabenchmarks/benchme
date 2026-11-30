import type { TablesTypes as T } from "@benchme/scenarios";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/tables/public: two levels up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");

/** A photograph as a page uses one: its path under public/, and the words for what it shows. */
export interface Photo {
  rel: string;
  alt: string;
}

/**
 * The site's photographs: a pool of CC0 pictures (public/img, fetched by tools/fetch-images.mjs, provenance in its
 * manifest.json, the words for each in captions.json), named by what they show: dishes by cuisine, rooms, terraces,
 * counters, bars. The rows say nothing about pictures. A restaurant is given its pictures here, the same in every
 * workspace: dishes of its own cuisine first, turned by where it comes among the restaurants of that cuisine (so two
 * of one cuisine in one city lead with different plates), then the rooms it has. A page takes each picture once
 * (`PhotoPicker`): no page shows the same photograph twice.
 */
const IMG = join(PUBLIC_DIR, "img");
const FILES = new Set((JSON.parse(readFileSync(join(IMG, "manifest.json"), "utf8")) as { file: string }[]).map((m) => m.file));
const CAPTIONS = JSON.parse(readFileSync(join(IMG, "captions.json"), "utf8")) as Record<string, string>;

const photo = (file: string): Photo => ({ rel: `img/${file}.jpg`, alt: CAPTIONS[file] ?? "" });
const pool = (prefix: string): Photo[] => [...FILES].filter((f) => f.startsWith(prefix) && /-\d\d$/.test(f)).sort().map(photo);

const DISHES = new Map<string, Photo[]>();
const dishesOf = (cuisine: string): Photo[] => {
  if (!DISHES.has(cuisine)) DISHES.set(cuisine, pool(`dish-${cuisine}-`));
  return DISHES.get(cuisine) as Photo[];
};
const ANY = pool("dish-any-");
const ROOMS = pool("room-");
const TERRACES = pool("terrace-");
const COUNTERS = pool("counter-");
const BARS = pool("bar-");
const EDITORIAL = pool("editorial-");

const turned = <X>(list: readonly X[], by: number): X[] => list.map((_, i) => list[(i + by) % list.length] as X);

/** A small, stable number from a string: the same restaurant gets the same rooms in every workspace. */
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export const HERO: Photo = photo("hero-02");
export const HERO_DAY: Photo = photo("hero-01");
/** Beside the sign-up card: a courtyard laid for lunch. */
export const JOIN_PHOTO: Photo = photo("terrace-01");
export const editorial = (n: number): Photo => EDITORIAL[n % EDITORIAL.length] as Photo;
export const cityPhoto = (city: string): Photo => photo(`city-${city.toLowerCase()}`);
/** A cuisine's own picture: its first dish. */
export const cuisinePhoto = (cuisine: string): Photo => dishesOf(cuisine)[0] ?? (ANY[0] as Photo);
export const areaPhotos: Readonly<Record<T.AreaKind, readonly Photo[]>> = { "dining-room": ROOMS, terrace: TERRACES, bar: BARS, counter: COUNTERS, "private-room": turned(ROOMS, 4) };

/** Every restaurant's place among those of its cuisine (by id): what turns its plates. */
export class PhotoBook {
  private readonly order = new Map<string, number>();
  private readonly rows = new Map<string, Pick<T.Restaurant, "id" | "cuisine" | "areas">>();

  constructor(restaurants: readonly Pick<T.Restaurant, "id" | "cuisine" | "areas">[]) {
    const seen = new Map<string, number>();
    for (const r of [...restaurants].sort((a, b) => a.id.localeCompare(b.id))) {
      const n = seen.get(r.cuisine) ?? 0;
      seen.set(r.cuisine, n + 1);
      this.order.set(r.id, n);
      this.rows.set(r.id, r);
    }
  }

  /** The pictures a restaurant may be shown with, its best first: its cuisine's plates, its rooms, then any plate. */
  candidates(id: string, cuisine?: string): Photo[] {
    const r = this.rows.get(id);
    const n = this.order.get(id) ?? 0;
    const h = hash(id);
    const kinds = r ? r.areas.map((a) => a.kind) : ["dining-room" as const];
    const rooms = kinds.flatMap((k) => (areaPhotos[k].length ? [areaPhotos[k][h % areaPhotos[k].length] as Photo] : []));
    return [...turned(dishesOf(r?.cuisine ?? cuisine ?? ""), n), ...rooms, ...turned(ANY, h % Math.max(1, ANY.length)), ...turned(ROOMS, h % ROOMS.length)];
  }

  /** The one picture a restaurant leads with where it is shown alone (a summary, a reservation). */
  lead(id: string): Photo {
    return this.candidates(id)[0] ?? (ANY[0] as Photo);
  }

  /** A restaurant's gallery: three of its cuisine's plates, its dining room, each other room it has, and a plate any kitchen makes. */
  gallery(id: string): Photo[] {
    const r = this.rows.get(id);
    const n = this.order.get(id) ?? 0;
    const h = hash(id);
    const dishes = turned(dishesOf(r?.cuisine ?? ""), n);
    const rooms = (r?.areas ?? []).map((a) => areaPhotos[a.kind][(h + a.kind.length) % areaPhotos[a.kind].length] as Photo);
    const shots = [dishes[0], rooms[0], dishes[1], ...rooms.slice(1), dishes[2], ANY[h % ANY.length]].filter((p): p is Photo => p !== undefined);
    return shots.filter((s, i) => shots.findIndex((x) => x.rel === s.rel) === i);
  }
}

/** The pictures one page has shown: each is taken once, so no photograph appears twice on a page. */
export class PhotoPicker {
  private readonly used = new Set<string>();

  /** The first of `candidates` the page has not shown yet (the first of them all, if it has shown every one). */
  take(candidates: readonly Photo[]): Photo {
    const chosen = candidates.find((p) => !this.used.has(p.rel)) ?? candidates[0] ?? (ANY[0] as Photo);
    this.used.add(chosen.rel);
    return chosen;
  }

  /** Marks pictures the page shows by other means (a gallery, a hero). */
  mark(...photos: readonly Photo[]): void {
    for (const p of photos) this.used.add(p.rel);
  }
}
