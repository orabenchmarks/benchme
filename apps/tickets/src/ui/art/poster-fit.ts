import { CHARS, WIDTHS } from "./poster-metrics.js";

/**
 * Fitting lettering to a poster. Sizes are in cqw (hundredths of the poster's width), so a title that fits at one
 * width fits at every width; the widths come from the real faces (poster-metrics). Fitting picks the largest size
 * class at which every word fits the measure and the lines fit the room.
 */

/** Title size classes (.poster__title--s1 … s14), in cqw. */
export const TITLE_SIZES = [5, 5.75, 6.5, 7.25, 8, 9, 10, 11.25, 12.5, 14, 16, 18, 20.5, 23] as const;
/** Sub-title size classes (.poster__sub--s1 … s8), in cqw. */
export const SUB_SIZES = [3.2, 3.7, 4.3, 5, 5.8, 6.7, 7.8, 9] as const;

const TABLES = new Map<string, Map<string, number>>();
function table(key: string): Map<string, number> {
  let t = TABLES.get(key);
  if (!t) {
    const row = (WIDTHS[key] ?? "").split(",").map(Number);
    t = new Map([...CHARS].map((ch, i) => [ch, (row[i] ?? 550) / 1000]));
    TABLES.set(key, t);
  }
  return t;
}

/** A word's advance in em in the face `key`: real widths, an average for anything unmeasured, 3% to spare. */
export function emWidth(text: string, key: string): number {
  const t = table(key);
  const fallback = t.get("n") ?? 0.55;
  let w = 0;
  for (const ch of text) w += t.get(ch) ?? t.get(ch.toUpperCase()) ?? fallback;
  return w * 1.03;
}

export interface Fit {
  /** 1-based size class. */
  cls: number;
  /** The size in cqw. */
  size: number;
  lines: number;
}

export interface FitRule {
  /** The metrics row ("t1/title"). */
  key: string;
  /** Line length in cqw. */
  measure: number;
  /** Size classes allowed, 1-based, smallest and largest. */
  min: number;
  max: number;
  maxLines: number;
  /** Room for the block in cqw, and its line height. */
  room: number;
  lh: number;
  /** Extra width a line carries (padding of a reversed bar), in em. */
  pad?: number;
}

/** How many lines `words` set greedily into `measure`. */
function lineCount(words: readonly number[], space: number, measure: number): number {
  let lines = 1;
  let at = 0;
  for (const w of words) {
    if (at === 0) at = w;
    else if (at + space + w <= measure) at += space + w;
    else {
      lines++;
      at = w;
    }
  }
  return lines;
}

/** The largest size class at which `text` fits the rule; the smallest allowed when nothing does. */
export function fit(text: string, rule: FitRule, sizes: readonly number[]): Fit {
  const words = text.split(/\s+/).filter(Boolean);
  const em = words.map((w) => emWidth(w, rule.key));
  const space = emWidth(" ", rule.key);
  for (let cls = rule.max; cls >= rule.min; cls--) {
    const size = sizes[cls - 1] as number;
    const measure = rule.measure - (rule.pad ?? 0) * size;
    if (Math.max(...em) * size > measure) continue;
    const lines = lineCount(em.map((w) => w * size), space * size, measure);
    if (lines <= rule.maxLines && lines * size * rule.lh <= rule.room) return { cls, size, lines };
  }
  const size = sizes[rule.min - 1] as number;
  return { cls: rule.min, size, lines: lineCount(em.map((w) => w * size), space * size, rule.measure) };
}
