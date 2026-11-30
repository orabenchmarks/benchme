import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { TICKETS_CREDIT_FIRST_NAMES, TICKETS_CREDIT_LAST_NAMES, TICKETS_FILMS, TICKETS_FILM_LANGUAGES, type TicketsFilmEntry } from "./catalog-films.js";
import { TICKETS_LIVE, TICKETS_LIVE_TICKET_TYPES } from "./catalog-live.js";
import { ticketsSlug } from "./generate-venues.js";
import { TICKETS_TICKET_TYPES, type TicketsEvent, type TicketsFormat } from "./types.js";

/** How long a film of each genre runs, in minutes: the seed draws within the range. */
const RUNTIMES: Readonly<Record<string, readonly [number, number]>> = {
  family: [82, 102],
  animation: [84, 106],
  documentary: [88, 108],
  horror: [92, 116],
  comedy: [94, 118],
};
const LONGER: readonly [number, number] = [104, 164];
/** The genres shown in 3D, on the Vista screen, and in a language other than English, when the seed picks the film. */
const IN_3D = ["action", "adventure", "animation", "science fiction", "family"];
const ON_VISTA = ["action", "adventure", "science fiction", "drama", "thriller", "animation"];
const TRANSLATED = ["drama", "thriller", "romance", "animation", "horror", "comedy"];
const [HOW_MANY_3D, HOW_MANY_VISTA, HOW_MANY_TRANSLATED] = [12, 14, 8];

const person = (rng: Rng) => `${pick(rng, TICKETS_CREDIT_FIRST_NAMES)} ${pick(rng, TICKETS_CREDIT_LAST_NAMES)}`;

/** The first `count` films of the genres named, in the seed's order: who gets a format or a language is a draw, how many is not. */
function chosen(seed: number, what: string, genres: readonly string[], count: number): Set<string> {
  const eligible = TICKETS_FILMS.filter((f) => genres.includes(f.genre)).map((f) => f.title);
  return new Set(shuffle(substream(seed, `tickets:films:${what}`), eligible).slice(0, count));
}

function filmEvent(seed: number, entry: TicketsFilmEntry, sets: { in3d: Set<string>; onVista: Set<string>; translated: Set<string> }): TicketsEvent {
  const id = ticketsSlug(entry.title);
  const rng = substream(seed, `tickets:film:${id}`);
  const [min, max] = RUNTIMES[entry.genre] ?? LONGER;
  const formats: TicketsFormat[] = ["2d", ...(sets.in3d.has(entry.title) ? (["3d"] as const) : []), ...(sets.onVista.has(entry.title) ? (["large"] as const) : [])];
  const language = sets.translated.has(entry.title) ? pick(rng, TICKETS_FILM_LANGUAGES) : "English";
  const cast = new Set<string>();
  while (cast.size < 4) cast.add(person(rng));
  const [director, ...actors] = [...cast] as [string, ...string[]];
  return {
    id,
    kind: "film",
    title: entry.title,
    genre: entry.genre,
    tagline: entry.tagline,
    synopsis: entry.synopsis,
    runtimeMinutes: int(rng, min, max),
    interval: false,
    ageRule: entry.rating,
    language,
    subtitles: language === "English" ? null : "English",
    formats,
    people: [{ role: "Director", name: director }, ...actors.map((name) => ({ role: "Cast", name }))],
    ticketTypes: [...TICKETS_TICKET_TYPES],
  };
}

/** What is on: the forty films, then the thirty live events, each under an id made of its title. */
export function ticketsEvents(seed: number): TicketsEvent[] {
  const sets = { in3d: chosen(seed, "3d", IN_3D, HOW_MANY_3D), onVista: chosen(seed, "vista", ON_VISTA, HOW_MANY_VISTA), translated: chosen(seed, "language", TRANSLATED, HOW_MANY_TRANSLATED) };
  const films = TICKETS_FILMS.map((entry) => filmEvent(seed, entry, sets));
  const live = TICKETS_LIVE.map(
    (entry): TicketsEvent => ({
      id: ticketsSlug(entry.title),
      kind: entry.kind,
      title: entry.title,
      genre: entry.genre,
      tagline: entry.tagline,
      synopsis: entry.synopsis,
      runtimeMinutes: entry.runtimeMinutes,
      interval: entry.interval,
      ageRule: entry.ageRule,
      language: "English",
      subtitles: null,
      formats: ["live"],
      people: entry.performers.map((name) => ({ role: "Performer", name })),
      ticketTypes: [...TICKETS_LIVE_TICKET_TYPES[entry.kind]],
    }),
  );
  return [...films, ...live];
}
