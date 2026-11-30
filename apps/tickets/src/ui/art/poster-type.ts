import { esc } from "@benchme/site-kit";
import type { Zone } from "./poster-canvas.js";
import type { FitRule } from "./poster-fit.js";
import type { Lettering } from "./poster-lettering.js";
import type { Tag } from "./poster-tags.js";

/**
 * The type treatments: each one designer's way of lettering a poster, as a CSS class (posters.css, .poster--tN) and
 * the rules for setting it: where its title may sit, how large and in how many lines, how much room its other lines
 * take, and which of the poster's words go where. `compose` gets the title already sized; everything it adds is
 * escaped here.
 */
export interface Composed {
  head: readonly string[];
  foot: readonly string[];
}

export interface TypeTreatment {
  id: string;
  tags: readonly Tag[];
  /** The kinds of event it letters; all when absent. */
  kinds?: readonly string[];
  /** Where its title may sit. */
  at: readonly Zone[];
  title: Omit<FitRule, "key">;
  /** Height in cqw of the title group's other lines, and of the opposite group. */
  headExtra: number;
  foot: number;
  compose(l: Lettering, title: string, sub: string): Composed;
}

const line = (cls: string, text: string | undefined): string[] => (text ? [`<span class="poster__${cls}">${esc(text)}</span>`] : []);
const names = (list: readonly string[]): string[] => (list.length ? [`<span class="poster__names">${list.map((x) => `<span>${esc(x)}</span>`).join("")}</span>`] : []);
/** For a film, its cast; for a live event, its genre line. */
const castOrLabel = (l: Lettering): string[] => (l.film ? names(l.names) : line("label", l.label));

const T = (t: TypeTreatment): TypeTreatment => t;

export const TYPES: readonly TypeTreatment[] = [
  T({
    id: "t1",
    tags: ["epic", "tense", "eerie", "loud", "nocturne", "warm"],
    kinds: ["film", "concert"],
    at: ["bottom"],
    title: { measure: 85, min: 5, max: 14, maxLines: 3, room: 52, lh: 0.92 },
    headExtra: 14,
    foot: 14,
    compose: (l, title, sub) => ({ head: [...line("tagline", l.tagline), title, sub, ...line("byline", l.byline)], foot: castOrLabel(l) }),
  }),
  T({
    id: "t2",
    tags: ["elegant", "romantic", "plain", "nocturne", "rustic", "eerie", "warm"],
    kinds: ["film", "concert", "theatre"],
    at: ["bottom"],
    title: { measure: 76, min: 3, max: 9, maxLines: 3, room: 40, lh: 1 },
    headExtra: 19,
    foot: 12,
    compose: (l, title, sub) => ({ head: [...line("byline", l.byline ?? l.label), title, sub, ...line("tagline", l.tagline)], foot: l.film ? names(l.names) : line("label", l.byline ? l.label : undefined) }),
  }),
  T({
    id: "t3",
    tags: ["elegant", "stage", "romantic", "warm", "epic"],
    kinds: ["film", "concert", "theatre"],
    at: ["top"],
    title: { measure: 82, min: 3, max: 9, maxLines: 3, room: 44, lh: 1.04 },
    headExtra: 17,
    foot: 14,
    compose: (l, title, sub) => ({ head: [...line("byline", l.byline), title, sub, ...line("tagline", l.tagline)], foot: castOrLabel(l) }),
  }),
  T({
    id: "t4",
    tags: ["plain", "cosmic", "neon", "tense", "loud"],
    at: ["top", "bottom"],
    title: { measure: 85, min: 4, max: 12, maxLines: 4, room: 56, lh: 0.94 },
    headExtra: 0,
    foot: 16,
    compose: (l, title, sub) => ({ head: [title, sub], foot: [...line("byline", l.byline ?? l.label), ...line("tagline", l.tagline)] }),
  }),
  T({
    id: "t5",
    tags: ["loud", "neon", "warm", "epic", "playful"],
    kinds: ["concert", "comedy", "film"],
    at: ["top", "bottom"],
    title: { measure: 86, min: 5, max: 14, maxLines: 4, room: 60, lh: 0.84 },
    headExtra: 9,
    foot: 10,
    compose: (l, title, sub) => ({ head: [...line("label", l.film ? l.byline : l.label), title, sub], foot: line("note", l.film ? l.tagline : (l.byline ?? l.tagline)) }),
  }),
  T({
    id: "t6",
    tags: ["stage", "elegant", "rustic", "playful", "warm"],
    kinds: ["theatre", "concert", "family", "film"],
    at: ["top"],
    title: { measure: 80, min: 4, max: 11, maxLines: 3, room: 46, lh: 0.98 },
    headExtra: 21,
    foot: 14,
    compose: (l, title, sub) => ({ head: [...line("byline", l.byline), title, sub, ...line("tagline", l.tagline)], foot: castOrLabel(l) }),
  }),
  T({
    id: "t7",
    tags: ["loud", "playful", "stage"],
    kinds: ["comedy", "film", "theatre"],
    at: ["top"],
    title: { measure: 85, min: 5, max: 13, maxLines: 3, room: 50, lh: 0.88 },
    headExtra: 6,
    foot: 9,
    compose: (l, title, sub) => ({ head: [...line("label", l.film ? l.byline : l.label), title, sub], foot: line("tagline", l.tagline) }),
  }),
  T({
    id: "t8",
    tags: ["bright", "playful", "rustic", "warm", "romantic"],
    kinds: ["family", "film", "theatre"],
    at: ["top"],
    title: { measure: 84, min: 5, max: 12, maxLines: 3, room: 50, lh: 0.95 },
    headExtra: 0,
    foot: 15,
    compose: (l, title, sub) => ({ head: [title, sub], foot: [...line("tagline", l.tagline), ...line("byline", l.byline ?? l.label)] }),
  }),
  T({
    id: "t9",
    tags: ["bright", "playful", "cosmic", "loud"],
    kinds: ["film", "family"],
    at: ["bottom"],
    title: { measure: 80, min: 5, max: 12, maxLines: 3, room: 48, lh: 0.92 },
    headExtra: 0,
    foot: 8,
    compose: (l, title, sub) => ({ head: [title, sub], foot: line("byline", l.byline ?? l.label) }),
  }),
  T({
    id: "t10",
    tags: ["cosmic", "neon", "elegant", "tense", "plain"],
    kinds: ["film", "concert"],
    at: ["bottom"],
    title: { measure: 80, min: 2, max: 7, maxLines: 3, room: 30, lh: 1.3 },
    headExtra: 7,
    foot: 10,
    compose: (l, title, sub) => ({ head: [title, sub, ...line("byline", l.byline)], foot: line(l.film ? "tagline" : "label", l.film ? l.tagline : l.label) }),
  }),
  T({
    id: "t11",
    tags: ["plain", "rustic", "tense", "playful"],
    at: ["bottom", "top"],
    title: { measure: 85, min: 3, max: 9, maxLines: 4, room: 46, lh: 1.16, pad: 0.44 },
    headExtra: 7,
    foot: 12,
    compose: (l, title, sub) => ({ head: [title, sub, ...line("byline", l.byline ?? l.label)], foot: l.film ? names(l.names) : line("tagline", l.tagline) }),
  }),
  T({
    id: "t12",
    tags: ["elegant", "stage", "romantic"],
    kinds: ["concert", "theatre", "film", "family"],
    at: ["bottom"],
    title: { measure: 84, min: 6, max: 13, maxLines: 3, room: 48, lh: 0.96 },
    headExtra: 13,
    foot: 10,
    compose: (l, title, sub) => ({ head: [...line(l.film ? "byline" : "label", l.film ? l.byline : (l.byline ?? l.label)), title, sub], foot: line("tagline", l.tagline) }),
  }),
];
