/**
 * What a poster says, from its subject: the title (split at a colon into the act and the show, as a bill sets it),
 * a by-line ("A film by …", "… presents", "With …"), the cast, the tagline, and for a live event a line for its
 * genre. Never a rating, a date, a price or the site's name: the page shows those.
 */
export interface LetteringSubject {
  kind: string;
  genre: string;
  title: string;
  tagline?: string;
  people?: readonly { role: string; name: string }[];
}

export interface Lettering {
  head: string;
  sub?: string;
  byline?: string;
  names: readonly string[];
  tagline?: string;
  /** The genre as a bill would name it; empty for a film. */
  label: string;
  film: boolean;
}

/** Typographer's apostrophes and dashes. */
export const typo = (s: string): string => s.replace(/'/g, "’").replace(/ - /g, " – ");

/** Head and sub of a title: "Sable Arcade: Neon Requiem" → act "Sable Arcade", show "Neon Requiem". */
export function splitTitle(title: string): { head: string; sub?: string } {
  const t = typo(title.trim());
  const at = t.indexOf(": ");
  return at > 0 ? { head: t.slice(0, at), sub: t.slice(at + 2) } : { head: t };
}

const LABELS: Readonly<Record<string, string>> = {
  "concert/funk and soul": "Funk & soul",
  "theatre/drama": "A play",
  "theatre/farce": "A farce",
  "theatre/mystery": "A mystery",
  "theatre/musical": "A musical",
  "theatre/historical drama": "A history play",
  "comedy/stand-up": "Stand-up comedy",
  "comedy/improv": "Improv comedy",
  "family/family musical": "A musical for families",
  "family/family show": "A show for families",
  "family/family ballet": "Ballet for families",
  "family/science show": "A science show",
};

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const joinNames = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Whether a performer is already named by the title ("The Low Tides" in "Calder Finch & the Low Tides: …"). */
function named(name: string, title: string): boolean {
  const core = name
    .toLowerCase()
    .replace(/^the /, "")
    .replace(/,.*$/, "")
    .replace(/ (company|and crew|& crew|players|rep)$/, "");
  return title.toLowerCase().includes(core);
}

const COMPANY = /\b(company|players|rep|ballet|orchestra|philharmonia|quartet|trio|ensemble|choir|crew|theatre|band)\b/i;

/** The line naming who is on: a company presents, a conductor conducts, people are "with". */
function presenters(names: readonly string[], kind: string): string | undefined {
  if (names.length === 0) return undefined;
  const [first] = names as [string];
  if (names.length === 1 && /^an? /i.test(first)) return cap(first);
  const conductor = /^(.*), conductor$/i.exec(first);
  if (names.length === 1 && conductor) return `Conducted by ${conductor[1]}`;
  if (names.length === 1 && COMPANY.test(first) && kind !== "concert") return `${first} ${/players$/i.test(first) ? "present" : "presents"}`;
  return `With ${joinNames(names)}`;
}

export function lettering(s: LetteringSubject): Lettering {
  const { head, sub } = splitTitle(s.title);
  const people = s.people ?? [];
  const tagline = s.tagline ? typo(s.tagline) : undefined;
  if (s.kind === "film") {
    const director = people.find((p) => /direct/i.test(p.role));
    const cast = people.filter((p) => /cast|star/i.test(p.role)).map((p) => p.name);
    return { head, sub, byline: director ? `A film by ${director.name}` : undefined, names: cast.slice(0, 3), tagline, label: "", film: true };
  }
  const others = people.map((p) => p.name).filter((name) => !named(name, s.title));
  const label = LABELS[`${s.kind}/${s.genre.toLowerCase()}`] ?? cap(s.genre);
  return { head, sub, byline: presenters(others, s.kind), names: [], tagline, label, film: false };
}
