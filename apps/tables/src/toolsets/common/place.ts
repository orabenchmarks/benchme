import type { tablesRules as rules } from "@benchme/scenarios";

type Card = Pick<rules.RestaurantCard, "city" | "neighbourhood" | "name">;

const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Where a search looks: the city and the neighbourhood its `location` names, and how its results are narrowed by a restaurant's own name. */
export type Place = { city: string | undefined; neighbourhood: string | undefined; narrow<C extends Card>(found: readonly C[]): C[] };

/**
 * A search's `location`, which a person writes as they would say it ("Velmora", "Old Quay, Velmora", "Fern Thai
 * Kitchen"), read against the cities and neighbourhoods the site's restaurants are in. A city or a neighbourhood it
 * names is what the site's own search is asked for; a restaurant's own name in it narrows the results to that
 * restaurant. A location that names none of the three finds nothing: the site does not guess where "near me" is.
 * Left out, every city is searched.
 */
export function placeOf(location: string | undefined, everywhere: readonly Card[]): Place {
  if (location === undefined) return { city: undefined, neighbourhood: undefined, narrow: (found) => [...found] };
  const text = ` ${plain(location)} `;
  const names = (word: string): boolean => text.includes(` ${plain(word)} `);
  const city = [...new Set(everywhere.map((card) => card.city))].find(names);
  const neighbourhood = [...new Set(everywhere.filter((card) => city === undefined || card.city === city).map((card) => card.neighbourhood))].find(names);
  const somewhere = city !== undefined || neighbourhood !== undefined;
  return {
    city,
    neighbourhood,
    narrow: (found) => {
      const named = found.filter((card) => names(card.name));
      if (named.length > 0) return named;
      return somewhere ? [...found] : [];
    },
  };
}
