import type { StaysOffer } from "@benchme/scenarios";
import type { CityView } from "../../service/stays.js";

const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Where a search looks: the city and neighbourhoods its `location` names, and how its results are narrowed by a place's own name. */
export type Place = { city: string | undefined; neighbourhoods: string[] | undefined; narrow(found: readonly StaysOffer[]): StaysOffer[] };

/**
 * A search's `location`, which a person writes as they would say it ("Velmora", "Old Quay, Velmora", "Maison Ember"),
 * read against the cities and neighbourhoods the site has. A city or a neighbourhood it names is searched; a place's
 * own name in it narrows the results to that place. A location that names none of the three finds nothing: the site
 * does not guess where "near me" is.
 */
export function placeOf(location: string, cities: readonly CityView[]): Place {
  const text = ` ${plain(location)} `;
  const names = (word: string): boolean => text.includes(` ${plain(word)} `);
  const city = cities.find((c) => names(c.city));
  const neighbourhoods = (city ? [city] : cities).flatMap((c) => c.neighbourhoods).filter(names);
  const somewhere = city !== undefined || neighbourhoods.length > 0;
  return {
    city: city?.city,
    neighbourhoods: neighbourhoods.length > 0 ? neighbourhoods : undefined,
    narrow: (found) => {
      const named = found.filter((offer) => names(offer.name));
      if (named.length > 0) return named;
      return somewhere ? [...found] : [];
    },
  };
}
