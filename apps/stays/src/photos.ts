import type { StaysKind } from "@benchme/scenarios";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/stays/public: one level up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "public");

/** A photograph of the pool, as a page uses one: its path under public/, and the words for it. */
export interface Photo {
  rel: string;
  alt: string;
}

/**
 * The site's photographs: a pool of CC0 and public-domain pictures (public/img, fetched by tools/fetch-images.mjs,
 * provenance in its manifest.json), named by what they show. The rows say nothing about pictures: a property is
 * given its photographs here, the same every time, by where it comes in its city and what it has, so no page ever
 * shows a pool the property does not have, and two neighbours in one list never share a front.
 *
 * Left out of the pool: room-06 and room-11 (an unmade bed, a dated television) and exterior-hotel-03 (a street at
 * dusk, too dark for a list). A front that shows a kind of country (mountains behind a lake, palms by the sea) is
 * kept for the cities where that is the country: `SCENIC`.
 */
const files = new Set((JSON.parse(readFileSync(join(PUBLIC_DIR, "img", "manifest.json"), "utf8")) as { file: string }[]).map((m) => m.file));
const pool = (prefix: string, skip: readonly string[] = []): string[] => [...files].filter((f) => f.startsWith(prefix) && !skip.includes(f)).sort();

/** Fronts that only some cities could have, by the city's name. Every other front could stand in any of them. */
const SCENIC: Readonly<Record<string, readonly string[]>> = {
  "exterior-hotel-04": ["Karrow", "Tessalind"],
  "exterior-hotel-01": ["Quillhaven"],
  "exterior-house-02": ["Karrow"],
};
/** The fronts a city's places may have, its own scenic ones first, then the rest turned by where the city comes, so two cities do not open with the same front. */
function fronts(list: readonly string[], city: string, cityIndex: number): string[] {
  const own = list.filter((f) => SCENIC[f]?.includes(city));
  const plain = list.filter((f) => !SCENIC[f]);
  return [...own, ...plain.map((_, i) => plain[(i + cityIndex * 2) % plain.length] as string)];
}

const POOL = {
  hotel: pool("exterior-hotel-", ["exterior-hotel-03"]),
  house: pool("exterior-house-"),
  block: pool("exterior-apartment-"),
  room: pool("room-", ["room-06", "room-11"]),
  flat: pool("apartment-"),
  lobby: pool("lobby-"),
  dining: pool("dining-"),
  bath: pool("bath-"),
  view: pool("view-"),
};
const rel = (file: string) => `img/${file}.jpg`;
const at = (list: readonly string[], i: number): string => list[((i % list.length) + list.length) % list.length] as string;

/** A small, stable number from a string: the same property gets the same pictures in every workspace. */
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export interface Pictured {
  id: string;
  name: string;
  kind: StaysKind;
  city: string;
  amenities: readonly string[];
  extras: readonly { id: string }[];
}

/**
 * Where a property comes among its city's properties of the same sort of front (hotels and boutique hotels share
 * one pool of buildings). `cityIndex` and `placeInCity` come from the catalog's own order, so the fronts of one
 * city's properties are all different.
 */
export interface Place {
  cityIndex: number;
  placeInCity: number;
}

/** The first picture a list shows for a property: its front, or for an apartment its living room. */
export function leadPhoto(p: Pick<Pictured, "kind" | "name" | "city">, place: Place): Photo {
  if (p.kind === "apartment") return { rel: rel(at(POOL.flat, place.cityIndex * 2 + place.placeInCity)), alt: `Inside ${p.name}` };
  if (p.kind === "guesthouse") return { rel: rel(at(fronts(POOL.house, p.city, place.cityIndex), place.placeInCity)), alt: `${p.name} from the street` };
  return { rel: rel(at(fronts(POOL.hotel, p.city, place.cityIndex), place.placeInCity)), alt: `${p.name} from the street` };
}

/** The picture of one of a property's room types: each of its rooms a different one. */
export function roomPhoto(p: Pictured, roomIndex: number, roomName: string): Photo {
  if (p.kind === "apartment") return { rel: rel(at(POOL.flat, (hash(p.id) % POOL.flat.length) + 1 + roomIndex)), alt: `${roomName} at ${p.name}` };
  return { rel: rel(at(POOL.room, (hash(p.id) % POOL.room.length) + roomIndex * 3)), alt: `${roomName} at ${p.name}` };
}

/** A property's gallery: its front, its rooms, and a picture for each thing it actually has. */
export function galleryOf(p: Pictured, place: Place, rooms: readonly string[]): Photo[] {
  const h = hash(p.id);
  const shots: Photo[] = [leadPhoto(p, place), ...rooms.slice(0, 3).map((name, i) => roomPhoto(p, i, name))];
  if (p.kind === "apartment") shots.push({ rel: rel(at(POOL.block, place.cityIndex + place.placeInCity)), alt: `${p.name} from the street` });
  else shots.push({ rel: rel(at(POOL.lobby, h)), alt: `The lounge at ${p.name}` });
  if (p.extras.some((e) => e.id === "breakfast")) shots.push({ rel: rel(at(POOL.dining, h >> 3)), alt: `Breakfast at ${p.name}` });
  shots.push({ rel: rel(at(POOL.bath, h >> 5)), alt: `A bathroom at ${p.name}` });
  if (p.amenities.includes("pool")) shots.push({ rel: rel("pool-03"), alt: `The pool at ${p.name}` });
  if (p.amenities.includes("terrace") || p.amenities.includes("garden")) shots.push({ rel: rel("pool-04"), alt: `The terrace at ${p.name}` });
  shots.push({ rel: rel(at(POOL.view, h >> 7)), alt: `The view from ${p.name}` });
  // No picture twice in one gallery.
  return shots.filter((s, i) => shots.findIndex((x) => x.rel === s.rel) === i);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** A city's own photograph, or a street front where the pool has none for it. */
export const cityPhoto = (city: string): Photo => ({ rel: rel(files.has(`city-${slug(city)}`) ? `city-${slug(city)}` : at(POOL.hotel, hash(city))), alt: city });

export const HERO: Photo = { rel: rel("hero-02"), alt: "A walled harbour town of pale stone above a clear sea" };
export const LOUNGE: Photo = { rel: rel("hero-01"), alt: "A timber-lined lounge with sofas and a stove, looking out over a lake" };
export const BREAKFAST: Photo = { rel: rel("dining-01"), alt: "A breakfast room with tables laid" };
