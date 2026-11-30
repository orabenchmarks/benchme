import type { City } from "../../../cuj-v2/world.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { STAYS_KINDS, type StaysAmenity, type StaysExtra, type StaysKind, type StaysPlan, type StaysPlanId, type StaysProperty, type StaysRoom } from "../types.js";
import { describeProperty } from "./copy.js";
import { NAME_PATTERNS, STREET_KINDS, STREET_WORDS, cityProfile, neighbourhoodProfile } from "./places.js";

/** How many properties of each kind a city has: eight in the first and third city, seven in the others, 44 in all. */
const KINDS_PER_CITY: readonly (readonly StaysKind[])[] = [
  ["hotel", "hotel", "hotel", "boutique", "boutique", "apartment", "apartment", "guesthouse"],
  ["hotel", "hotel", "boutique", "boutique", "apartment", "apartment", "guesthouse"],
];

const chance = (rng: Rng, p: number) => rng() < p;
const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const round5 = (n: number) => Math.round(n / 5) * 5;

/** [amenity, how likely a property of the kind has it]. Wi-fi is everywhere. */
const AMENITY_ODDS: Readonly<Record<StaysKind, readonly (readonly [StaysAmenity, number])[]>> = {
  hotel: [["lift", 0.9], ["air-conditioning", 0.8], ["restaurant", 0.7], ["bar", 0.7], ["parking", 0.6], ["gym", 0.5], ["laundry", 0.4], ["ev-charging", 0.3], ["terrace", 0.3]],
  boutique: [["bar", 0.6], ["air-conditioning", 0.6], ["terrace", 0.5], ["restaurant", 0.4], ["garden", 0.4], ["lift", 0.4], ["parking", 0.3], ["spa", 0.15]],
  apartment: [["kitchen", 1], ["laundry", 0.8], ["lift", 0.5], ["parking", 0.5], ["air-conditioning", 0.5], ["terrace", 0.4], ["ev-charging", 0.2]],
  guesthouse: [["garden", 0.7], ["parking", 0.7], ["terrace", 0.3], ["restaurant", 0.1]],
};

type RoomPlan = { name: string; sleeps: number; maxAdults: number; beds: string; size: [number, number]; factor: number; count: [number, number]; savers: boolean };
const ROOMS: Readonly<Record<StaysKind, readonly RoomPlan[]>> = {
  hotel: [
    { name: "Classic Double", sleeps: 2, maxAdults: 2, beds: "1 queen bed", size: [18, 22], factor: 1, count: [4, 8], savers: true },
    { name: "Classic Twin", sleeps: 2, maxAdults: 2, beds: "2 single beds", size: [18, 22], factor: 1, count: [3, 6], savers: true },
    { name: "Deluxe King", sleeps: 3, maxAdults: 3, beds: "1 king bed and a sofa bed", size: [26, 32], factor: 1.25, count: [2, 5], savers: true },
    { name: "Family Room", sleeps: 4, maxAdults: 3, beds: "1 king bed and 2 single beds", size: [30, 38], factor: 1.45, count: [2, 4], savers: true },
    { name: "Junior Suite", sleeps: 3, maxAdults: 2, beds: "1 king bed and a day bed", size: [38, 46], factor: 1.8, count: [1, 2], savers: false },
  ],
  boutique: [
    { name: "Cosy Double", sleeps: 2, maxAdults: 2, beds: "1 double bed", size: [14, 17], factor: 0.85, count: [2, 3], savers: true },
    { name: "Courtyard Double", sleeps: 2, maxAdults: 2, beds: "1 queen bed", size: [19, 24], factor: 1, count: [2, 4], savers: true },
    { name: "Loft Room", sleeps: 3, maxAdults: 3, beds: "1 king bed and a single bed", size: [26, 32], factor: 1.3, count: [1, 2], savers: true },
    { name: "Garden Suite", sleeps: 4, maxAdults: 3, beds: "1 king bed and a sofa bed for two", size: [36, 44], factor: 1.75, count: [1, 1], savers: false },
  ],
  apartment: [
    { name: "Studio", sleeps: 2, maxAdults: 2, beds: "1 double bed", size: [28, 34], factor: 1, count: [1, 3], savers: true },
    { name: "One-Bedroom Apartment", sleeps: 4, maxAdults: 3, beds: "1 queen bed and a sofa bed for two", size: [42, 52], factor: 1.3, count: [1, 3], savers: true },
    { name: "Two-Bedroom Apartment", sleeps: 6, maxAdults: 4, beds: "1 queen bed, 2 single beds and a sofa bed for two", size: [64, 80], factor: 1.75, count: [1, 2], savers: true },
  ],
  guesthouse: [
    { name: "Single Room", sleeps: 1, maxAdults: 1, beds: "1 single bed", size: [10, 12], factor: 0.7, count: [1, 2], savers: false },
    { name: "Double Room", sleeps: 2, maxAdults: 2, beds: "1 double bed", size: [14, 18], factor: 1, count: [2, 3], savers: false },
    { name: "Twin Room", sleeps: 2, maxAdults: 2, beds: "2 single beds", size: [14, 18], factor: 1, count: [1, 2], savers: false },
    { name: "Family Room", sleeps: 4, maxAdults: 2, beds: "1 double bed and bunk beds", size: [20, 26], factor: 1.4, count: [1, 1], savers: false },
  ],
};

/** The base rate of a plain double, before the city's level: a range by kind and star class. */
function baseDouble(rng: Rng, kind: StaysKind, stars: number | null): number {
  if (kind === "hotel") return stars === 5 ? int(rng, 240, 330) : stars === 4 ? int(rng, 140, 190) : int(rng, 95, 130);
  if (kind === "boutique") return stars === 5 ? int(rng, 210, 270) : int(rng, 150, 200);
  return kind === "apartment" ? int(rng, 110, 180) : int(rng, 70, 105);
}

function plansOf(rng: Rng, kind: StaysKind, breakfastPrice: number | null): StaysPlan[] {
  const plans: StaysPlan[] = [];
  if (kind === "apartment") {
    plans.push({ id: "flexible", name: "Standard rate", cancellation: { kind: "half-until", days: pick(rng, [7, 14]) }, discountPct: 0, breakfastPerAdult: 0 });
  } else {
    plans.push({ id: "flexible", name: "Flexible rate", cancellation: { kind: "free-until", days: pick(rng, kind === "guesthouse" ? [3, 7] : [1, 2, 3]) }, discountPct: 0, breakfastPerAdult: 0 });
  }
  if (kind !== "guesthouse" || chance(rng, 0.5)) plans.push({ id: "non-refundable", name: "Saver rate", cancellation: { kind: "non-refundable" }, discountPct: pick(rng, [10, 12, 15]), breakfastPerAdult: 0 });
  // Breakfast on the rate costs less than breakfast added on: the reason to choose the rate.
  if (breakfastPrice !== null && kind !== "apartment") plans.push({ id: "breakfast", name: "Bed & breakfast", cancellation: plans[0]!.cancellation, discountPct: 0, breakfastPerAdult: breakfastPrice - pick(rng, [3, 4, 5]) });
  return plans;
}

function extrasOf(rng: Rng, kind: StaysKind, stars: number | null, amenities: readonly StaysAmenity[], checkOutUntil: string): StaysExtra[] {
  const extras: StaysExtra[] = [];
  if (kind !== "apartment" || chance(rng, 0.3)) {
    const price = kind === "guesthouse" ? int(rng, 9, 13) : kind === "apartment" ? int(rng, 11, 14) : stars === 5 ? int(rng, 24, 30) : int(rng, 14, 21);
    extras.push({ id: "breakfast", label: "Breakfast", detail: kind === "apartment" ? "A basket of bread, fruit and coffee at your door each morning." : "Served each morning in the breakfast room.", price, per: "adult-night" });
  }
  if (amenities.includes("parking")) extras.push({ id: "parking", label: "Parking", detail: "A reserved space on site.", price: int(rng, 12, 28), per: "night" });
  if (kind !== "apartment" && chance(rng, 0.8)) extras.push({ id: "late-checkout", label: "Late check-out", detail: `Keep the room until 14:00 instead of ${checkOutUntil}.`, price: pick(rng, [20, 25, 30, 40]), per: "stay" });
  if ((kind === "hotel" && (stars ?? 0) >= 4) || (kind === "boutique" && chance(rng, 0.5))) extras.push({ id: "airport-transfer", label: "Airport transfer", detail: "A car from the airport to the door, one way.", price: pick(rng, [35, 45, 55, 60]), per: "stay" });
  return extras;
}

function roomsOf(rng: Rng, kind: StaysKind, double: number, plans: readonly StaysPlan[], stepFreeEntrance: boolean, views: readonly string[]): StaysRoom[] {
  const menu = ROOMS[kind];
  // Always the first (the plain double or the studio), then one to three of the others, in the menu's order.
  const others = shuffle(rng, menu.slice(1)).slice(0, int(rng, 1, Math.min(3, menu.length - 1)));
  const chosen = menu.filter((r, i) => i === 0 || others.includes(r));
  const rooms = chosen.map((r): StaysRoom => {
    const offered = plans.filter((p) => p.id !== "non-refundable" || r.savers).map((p): StaysPlanId => p.id);
    return {
      id: slug(r.name), name: r.name, sleeps: r.sleeps, maxAdults: r.maxAdults, beds: r.beds, sizeSqm: int(rng, r.size[0], r.size[1]), stepFree: false,
      view: chance(rng, 0.6) ? pick(rng, views) : null, count: int(rng, r.count[0], r.count[1]), baseNightly: round5(double * r.factor), plans: offered,
    };
  });
  if (stepFreeEntrance && chance(rng, kind === "hotel" ? 0.75 : 0.5)) {
    if (kind === "hotel") {
      rooms.push({ id: "accessible-double", name: "Accessible Double", sleeps: 2, maxAdults: 2, beds: "1 queen bed", sizeSqm: int(rng, 24, 28), stepFree: true, view: null, count: int(rng, 1, 2), baseNightly: round5(double * 1.05), plans: plans.map((p) => p.id) });
    } else (rooms[int(rng, 0, rooms.length - 1)] as StaysRoom).stepFree = true;
  }
  return rooms.sort((a, b) => a.baseNightly - b.baseNightly);
}

function propertyOf(rng: Rng, kind: StaysKind, city: City, neighbourhood: string, name: string): StaysProperty {
  const hood = neighbourhoodProfile(neighbourhood);
  const stars = kind === "hotel" ? pick(rng, [3, 3, 4, 4, 4, 5]) : kind === "boutique" ? pick(rng, [4, 4, 5]) : kind === "guesthouse" && chance(rng, 0.5) ? 3 : null;
  const amenities: StaysAmenity[] = ["wifi", ...AMENITY_ODDS[kind].filter(([, p]) => chance(rng, p)).map(([a]) => a)];
  if (kind === "hotel" && stars === 5) {
    for (const a of ["pool", "spa", "restaurant", "bar", "lift"] as const) if (!amenities.includes(a)) amenities.push(a);
  } else if (kind === "hotel" && stars === 4 && chance(rng, 0.35)) amenities.push("pool");
  const setting = shuffle(rng, hood.settings).slice(0, int(rng, 2, Math.min(3, hood.settings.length)));
  const checkOutUntil = pick(rng, ["10:00", "11:00", "11:00", "12:00"]);
  const extras = extrasOf(rng, kind, stars, amenities, checkOutUntil);
  const plans = plansOf(rng, kind, extras.find((e) => e.id === "breakfast")?.price ?? null);
  const stepFreeEntrance = chance(rng, kind === "hotel" ? 0.8 : kind === "guesthouse" ? 0.2 : amenities.includes("lift") ? 0.8 : 0.3);
  const views = [...(setting.includes("by the water") || setting.includes("near the port") ? ["the water"] : []), ...(setting.includes("hilltop views") ? ["the rooftops"] : []), ...(amenities.includes("garden") ? ["the garden"] : []), "the courtyard", "the street"];
  const double = Math.round(baseDouble(rng, kind, stars) * cityProfile(city.name).priceLevel);
  const petsAllowed = chance(rng, kind === "guesthouse" ? 0.6 : kind === "apartment" ? 0.4 : 0.25);
  const base: Omit<StaysProperty, "summary" | "description" | "highlights"> = {
    id: slug(name), name, kind, city: city.name, neighbourhood,
    address: `${int(rng, 2, 88)} ${pick(rng, STREET_WORDS)} ${pick(rng, STREET_KINDS)}, ${neighbourhood}, ${city.name}`,
    stars, setting, amenities,
    distanceToCentreKm: Math.round((hood.centreKm[0] + rng() * (hood.centreKm[1] - hood.centreKm[0])) * 10) / 10,
    checkInFrom: pick(rng, ["14:00", "15:00", "15:00", "16:00"]), checkOutUntil, stepFreeEntrance,
    weekendUplift: pick(rng, [1.15, 1.2, 1.2, 1.25, 1.3]),
    minNights: kind === "apartment" ? pick(rng, [2, 2, 3]) : 1,
    memberDiscountPct: pick(rng, [0, 0, 8, 10, 10, 12]),
    lateChangeFee: pick(rng, [15, 20, 25, 30]),
    children: { welcome: !(kind === "boutique" && chance(rng, 0.25)) },
    pets: petsAllowed ? { allowed: true, feePerStay: pick(rng, [15, 20, 25, 35]), max: pick(rng, [1, 2]) } : { allowed: false, feePerStay: 0, max: 0 },
    fees: kind === "apartment" ? [{ id: "cleaning", label: "Cleaning fee", amount: pick(rng, [35, 45, 55, 70]), per: "stay" }] : kind === "hotel" && stars === 5 ? [{ id: "service", label: "Service charge", amount: pick(rng, [8, 10, 12]), per: "night" }] : [],
    plans, extras,
    rooms: roomsOf(rng, kind, double, plans, stepFreeEntrance, views),
  };
  return { ...base, ...describeProperty(rng, base, hood.about) };
}

/**
 * The site's properties: seven or eight in each city of the world, of every kind, spread over the city's
 * neighbourhoods, each named with a word no other has. `rngFor` gives each property a stream of its own, so adding a
 * city or a kind moves no other property's rows.
 */
export function generateProperties(cities: readonly City[], words: readonly string[], rngFor: (key: string) => Rng): StaysProperty[] {
  const properties: StaysProperty[] = [];
  const patterns = new Map(STAYS_KINDS.map((kind) => [kind, shuffle(rngFor(`patterns:${kind}`), NAME_PATTERNS[kind])]));
  const named = new Map<StaysKind, number>();
  let at = 0;
  for (const [c, city] of cities.entries()) {
    const kinds = KINDS_PER_CITY[c === 0 || c === 2 ? 0 : 1] as readonly StaysKind[];
    const hoods = shuffle(rngFor(`hoods:${city.name}`), city.neighbourhoods);
    for (const [i, kind] of kinds.entries()) {
      const turn = named.get(kind) ?? 0;
      named.set(kind, turn + 1);
      const own = patterns.get(kind) as string[];
      const name = (own[turn % own.length] as string).replace("%", words[at++ % words.length] as string);
      properties.push(propertyOf(rngFor(`property:${city.name}:${i}`), kind, city, hoods[i % hoods.length] as string, name));
    }
  }
  return properties;
}
