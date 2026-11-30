/**
 * The world every cuj-v2 site shares: one clock, six cities, one currency. It
 * is the same in every workspace whatever the seed, so "this Friday" and
 * "Ostrand" mean one thing on every site, which is what makes a plan across
 * sites checkable (docs/scenarios/cuj-v2-design.md, section 3).
 */

/** Today, in the world: a Monday. A rule that depends on "now" reads this clock, never the wall clock. */
export const CUJ2_TODAY = "2027-03-01";
/** The moment a workspace opens at, on that Monday morning (ISO 8601, UTC). */
export const CUJ2_NOW = "2027-03-01T09:00:00Z";
/** Money is US dollars everywhere, as a number with two decimals (`usd`). */
export const CUJ2_CURRENCY = "USD";

export interface City {
  /** The name a person says: "Ostrand". */
  readonly name: string;
  /** The city's airport code: "OST". */
  readonly code: string;
  /** Where in the city a site places its things (a hotel, a restaurant, a clinic), so two sites can be near each other. */
  readonly neighbourhoods: readonly string[];
}

export interface World {
  readonly today: string;
  readonly now: string;
  readonly currency: typeof CUJ2_CURRENCY;
  readonly cities: readonly City[];
}

/** The six cities. Every site places its things in these, by name, in one of the city's neighbourhoods. */
export const CUJ2_CITIES = [
  { name: "Velmora", code: "VLM", neighbourhoods: ["Old Quay", "Marrowgate", "Thornfield", "Lantern Row"] },
  { name: "Ostrand", code: "OST", neighbourhoods: ["Harbourside", "Saltmarket", "Kestrel Heights"] },
  { name: "Quillhaven", code: "QLH", neighbourhoods: ["Inkwell Quarter", "Fenwater", "Gullsreach", "Millbank"] },
  { name: "Brenmoor", code: "BNM", neighbourhoods: ["Heathgate", "Cinder Yard", "Moorside"] },
  { name: "Tessalind", code: "TSL", neighbourhoods: ["Lindenwalk", "Vessel Square", "Copperlane", "Northbank"] },
  { name: "Karrow", code: "KRW", neighbourhoods: ["Stonebridge", "Wren Gardens", "Low Karrow"] },
] as const satisfies readonly City[];

export type CityName = (typeof CUJ2_CITIES)[number]["name"];
export type CityCode = (typeof CUJ2_CITIES)[number]["code"];

export const CUJ2_WORLD: World = { today: CUJ2_TODAY, now: CUJ2_NOW, currency: CUJ2_CURRENCY, cities: CUJ2_CITIES };

/** A city by its name or its airport code, whatever the case; undefined for anywhere else. */
export function cityOf(nameOrCode: string, world: World = CUJ2_WORLD): City | undefined {
  const wanted = nameOrCode.trim().toLowerCase();
  return world.cities.find((c) => c.name.toLowerCase() === wanted || c.code.toLowerCase() === wanted);
}

/** An amount of money as the sites keep it: dollars, rounded to the cent. Sums of prices go through here, so 0.1 + 0.2 is 0.30. */
export function usd(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}
