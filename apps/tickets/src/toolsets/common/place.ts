const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Venue = { id: string; name: string; city: string; neighbourhood: string };

/** Where a search looks: the venue or the city its `location` names. `nowhere` when it was given and names neither. */
export type Place = { venueId: string | undefined; city: string | undefined; nowhere: boolean };

/**
 * A search's `location`, which a person writes as they would say it ("Velmora", "Orrowen Heathgate", "the Lantern
 * Hall, Velmora"), read against the venues the site has. A venue is named by its name, with or without a leading
 * "The", or by its neighbourhood; a city by its name. A venue is the narrower of the two, so it is the one searched
 * when both are named. A location that names neither finds nothing: the site does not guess where "near me" is.
 */
export function placeOf(location: string | undefined, venues: readonly Venue[]): Place {
  if (location === undefined) return { venueId: undefined, city: undefined, nowhere: false };
  const text = ` ${plain(location)} `;
  const names = (word: string): boolean => plain(word) !== "" && text.includes(` ${plain(word)} `);
  const venue = venues.find((v) => names(v.name) || names(v.name.replace(/^the\s+/i, "")) || names(v.neighbourhood));
  const city = [...new Set(venues.map((v) => v.city))].find(names);
  return venue ? { venueId: venue.id, city: undefined, nowhere: false } : { venueId: undefined, city, nowhere: city === undefined };
}
