import { DomainError } from "@benchme/site-kit";

const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Somewhere the site is: a clinic or a pharmacy, by its own name, with the city and neighbourhood it is in. */
export type Somewhere = { id: string; name: string; city: string; neighbourhood: string };

/**
 * Where a search looks: the city and the neighbourhood its `location` names, and the places it names by their own
 * name. `known` is false for a location that names none of the three: nowhere the site has.
 */
export type Place<T extends Somewhere> = { city: string | undefined; neighbourhood: string | undefined; named: T[]; known: boolean };

/**
 * A search's `location`, which a person writes as they would say it ("Brenmoor", "Cinder Yard, Brenmoor", "Fernley
 * Pharmacy"), read against the places the site has. A city or a neighbourhood it names is searched. A place is named
 * when the location carries its whole name, or, where it names no city and no neighbourhood, is a part of the
 * place's name (a chain's name names its branches). A location that names nothing the site has finds nothing: the
 * site does not guess where "near me" is. No location at all is everywhere.
 */
export function placeOf<T extends Somewhere>(location: string | undefined, places: readonly T[]): Place<T> {
  const says = plain(location ?? "");
  if (says === "") return { city: undefined, neighbourhood: undefined, named: [], known: true };
  const names = (word: string): boolean => ` ${says} `.includes(` ${plain(word)} `);
  const city = [...new Set(places.map((p) => p.city))].find(names);
  // The longest first, so a neighbourhood whose name begins with another's is read whole.
  const neighbourhood = [...new Set(places.filter((p) => !city || p.city === city).map((p) => p.neighbourhood))].sort((a, b) => b.length - a.length).find(names);
  const whole = places.filter((p) => names(p.name));
  const named = whole.length > 0 || city !== undefined || neighbourhood !== undefined ? whole : places.filter((p) => ` ${plain(p.name)} `.includes(` ${says} `));
  return { city, neighbourhood, named, known: city !== undefined || neighbourhood !== undefined || named.length > 0 };
}

/**
 * The plan an `insurancePlan` names, among those the site takes: by the plan's own name, as a person writes it.
 * Refuses (UNKNOWN_PLAN) a name that is none of them, saying which there are, so a plan the site does not take is
 * never read as one nobody is in network for.
 */
export function planNamed<P extends { id: string; name: string }>(insurancePlan: string, plans: readonly P[]): P {
  const says = ` ${plain(insurancePlan)} `;
  const named = plans.filter((p) => says.includes(` ${plain(p.name)} `)).sort((a, b) => b.name.length - a.name.length)[0];
  if (!named) throw new DomainError("UNKNOWN_PLAN", `No plan taken here is named "${insurancePlan.trim()}". The plans are: ${plans.map((p) => p.name).join(", ")}.`, 404);
  return named;
}
