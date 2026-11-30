import type { Motif } from "./poster-motif-kit.js";
import { LIVING } from "./poster-motifs-living.js";
import { THINGS } from "./poster-motifs-things.js";

export type { Ink, Motif } from "./poster-motif-kit.js";

/** Every motif, by id. A new one is an entry in THINGS or LIVING; nothing here changes. */
export const MOTIFS: readonly Motif[] = [...THINGS, ...LIVING];
const BY_ID = new Map(MOTIFS.map((x) => [x.id, x]));

/** What a genre draws when its title names nothing drawable. */
const GENRE_MOTIF: Readonly<Record<string, string>> = {
  drama: "window",
  thriller: "eye",
  family: "balloon",
  animation: "balloon",
  "science fiction": "satellite",
  adventure: "compass",
  comedy: "star",
  horror: "eyes",
  action: "car",
  romance: "moon",
  documentary: "figure",
  "indie rock": "star",
  "singer-songwriter": "moon",
  "funk and soul": "trumpet",
  electronic: "disco",
  classical: "violin",
  rock: "bolt",
  folk: "violin",
  "club night": "disco",
  jazz: "trumpet",
  farce: "door",
  mystery: "teacup",
  musical: "star",
  "historical drama": "crown",
  "stand-up": "mic",
  improv: "mic",
  "puppet theatre": "mask",
  "family musical": "star",
  "family show": "balloon",
  "family ballet": "snowflake",
  "science show": "flask",
};

const wordsOf = (title: string): string[] =>
  title
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .split(/[^a-z]+/)
    .filter(Boolean);

/** Whether `key` names `word`: the word itself, or (for longer keys) a word built on it ("moonkite" holds "kite"). */
const names = (key: string, word: string): boolean => word === key || (key.length >= 4 && word.includes(key));

/**
 * The motif a title calls up: the highest-ranked motif one of its words names (the earlier word on a tie), else its
 * genre's, else a star. A multi-word key ("all night") is looked for in the whole title.
 */
export function motifFor(title: string, genre: string): Motif {
  const words = wordsOf(title);
  const flat = ` ${words.join(" ")} `;
  let best: { m: Motif; at: number } | null = null;
  for (const m of MOTIFS) {
    for (const key of m.words) {
      const at = key.includes(" ") ? (flat.includes(` ${key} `) ? flat.indexOf(` ${key} `) : -1) : words.findIndex((w) => names(key, w));
      if (at < 0) continue;
      if (!best || m.rank > best.m.rank || (m.rank === best.m.rank && at < best.at)) best = { m, at };
    }
  }
  return best?.m ?? BY_ID.get(GENRE_MOTIF[genre.toLowerCase()] ?? "star") ?? (MOTIFS[0] as Motif);
}

export const motifById = (id: string): Motif | undefined => BY_ID.get(id);
