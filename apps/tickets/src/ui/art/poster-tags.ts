/**
 * The moods a poster can have. A genre asks for a few; every layout, palette and type treatment says which it suits,
 * and the pick favours the ones that share the most. Adding a genre is a line here, not an edit to any registry.
 */
export type Tag = "eerie" | "tense" | "warm" | "epic" | "bright" | "playful" | "elegant" | "loud" | "neon" | "plain" | "cosmic" | "nocturne" | "romantic" | "rustic" | "stage";

const GENRES: Readonly<Record<string, readonly Tag[]>> = {
  "film/drama": ["warm", "elegant", "plain", "nocturne", "rustic"],
  "film/thriller": ["tense", "nocturne", "eerie"],
  "film/family": ["bright", "playful", "warm"],
  "film/animation": ["bright", "playful", "cosmic"],
  "film/science fiction": ["cosmic", "neon", "tense", "plain"],
  "film/adventure": ["epic", "warm", "rustic"],
  "film/comedy": ["playful", "loud", "bright", "plain"],
  "film/horror": ["eerie", "tense"],
  "film/action": ["epic", "loud", "tense", "neon"],
  "film/romance": ["romantic", "warm", "nocturne", "elegant"],
  "film/documentary": ["plain", "rustic"],
  "concert/indie rock": ["loud", "warm", "nocturne"],
  "concert/singer-songwriter": ["warm", "romantic", "plain", "nocturne"],
  "concert/funk and soul": ["loud", "warm", "playful"],
  "concert/electronic": ["neon", "cosmic"],
  "concert/classical": ["elegant", "plain"],
  "concert/rock": ["loud", "epic", "neon"],
  "concert/folk": ["rustic", "warm", "elegant"],
  "concert/club night": ["neon", "loud"],
  "concert/jazz": ["elegant", "nocturne", "romantic"],
  "theatre/drama": ["elegant", "stage", "nocturne", "plain"],
  "theatre/farce": ["playful", "stage", "loud"],
  "theatre/mystery": ["tense", "stage", "nocturne"],
  "theatre/musical": ["stage", "bright", "warm", "elegant"],
  "theatre/historical drama": ["elegant", "stage", "epic"],
  "comedy/stand-up": ["loud", "stage", "playful"],
  "comedy/improv": ["playful", "loud", "stage"],
  "family/puppet theatre": ["playful", "bright", "stage"],
  "family/family musical": ["bright", "playful", "stage"],
  "family/family show": ["bright", "playful", "epic"],
  "family/family ballet": ["elegant", "bright", "stage"],
  "family/science show": ["bright", "playful", "cosmic"],
};

const KINDS: Readonly<Record<string, readonly Tag[]>> = {
  film: ["nocturne", "tense", "warm", "epic"],
  concert: ["loud", "warm", "neon"],
  theatre: ["stage", "elegant"],
  comedy: ["loud", "playful", "stage"],
  family: ["bright", "playful"],
};

/** The moods a subject asks for: its genre's, else its kind's, else a night out's. */
export function tagsFor(kind: string, genre: string): readonly Tag[] {
  return GENRES[`${kind}/${genre.toLowerCase()}`] ?? KINDS[kind] ?? ["nocturne", "warm", "plain"];
}

/** How well an item's tags meet a subject's: one for each shared tag, a half more when the subject's first (strongest) is among them. */
export function affinity(item: readonly Tag[], wanted: readonly Tag[]): number {
  return wanted.reduce((s, t, i) => s + (item.includes(t) ? (i === 0 ? 1.5 : 1) : 0), 0);
}
