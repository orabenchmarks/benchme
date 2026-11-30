import { pick, shuffle, type Rng } from "../../../prng.js";
import type { StaysAmenity, StaysKind, StaysProperty } from "../types.js";

type Described = Omit<StaysProperty, "summary" | "description" | "highlights">;

const OPENERS: Readonly<Record<StaysKind, readonly string[]>> = {
  hotel: [
    "A well-run city hotel in {hood}, with a front desk that is there at any hour.",
    "{rooms} rooms over {hood}, kept by a team that has been here for years.",
    "An address in {hood} that regulars come back to: unfussy, comfortable, properly staffed.",
  ],
  boutique: [
    "A handful of rooms in a restored house in {hood}, each one arranged differently.",
    "A small house hotel in {hood}: original floors, good linen, nobody in a hurry.",
    "An old merchant's house in {hood}, now a quiet place to stay with a dozen keys at most.",
  ],
  apartment: [
    "Self-contained apartments in {hood}, each with a kitchen and a door of its own.",
    "Bright apartments in {hood} for stays of a few nights or a few weeks.",
    "A converted building in {hood}: apartments with room to cook, work and unpack properly.",
  ],
  guesthouse: [
    "A family-run guesthouse in {hood}, with a few rooms and breakfast made to order.",
    "A small guesthouse in {hood}: the owners live in, and it shows.",
    "Simple, spotless rooms in {hood}, looked after by the people who own the house.",
  ],
};

const SETTING_LINES: Readonly<Record<string, string>> = {
  "quiet street": "The street is quiet after dark; most guests mention how well they slept.",
  "by the water": "The water is a minute's walk from the door.",
  "near the station": "The station is close enough to arrive on foot with a suitcase.",
  "in the old town": "It sits inside the old town, where the streets are too narrow for much traffic.",
  "city centre": "Everything in the centre is within a short walk.",
  "near the port": "The port and the ferry terminal are around the corner.",
  "park nearby": "There is a park at the end of the street for a run or a slow morning.",
  "lively at night": "The streets around it are lively in the evening, with places to eat on every side.",
  "hilltop views": "From the upper floors you look out over the rooftops.",
};

const AMENITY_LINES: Partial<Record<StaysAmenity, string>> = {
  pool: "an indoor pool",
  spa: "a small spa with a sauna",
  gym: "a gym open all day",
  restaurant: "its own restaurant",
  bar: "a bar that stays open late",
  garden: "a walled garden",
  terrace: "a terrace for the evening",
  kitchen: "a full kitchen in every apartment",
  laundry: "a washing machine",
  parking: "parking on site",
  "ev-charging": "chargers for electric cars",
};

const HIGHLIGHTS: Partial<Record<StaysAmenity | string, string>> = {
  pool: "Indoor pool",
  spa: "Spa and sauna",
  restaurant: "Restaurant on site",
  garden: "Walled garden",
  terrace: "Terrace",
  kitchen: "Full kitchen",
  parking: "Parking on site",
  "ev-charging": "EV charging",
  "quiet street": "Quiet at night",
  "by the water": "By the water",
  "near the station": "Near the station",
  "in the old town": "In the old town",
  "near the port": "Near the port",
  "hilltop views": "Rooftop views",
  "park nearby": "Park nearby",
};

const list = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/**
 * What a property's page says about it, from what the rows say it is: nothing here claims an amenity, a setting or a
 * policy the property's own fields do not carry, so a guest reading the page and one reading the facts agree.
 */
export function describeProperty(rng: Rng, p: Described, hoodAbout: string): Pick<StaysProperty, "summary" | "description" | "highlights"> {
  const rooms = p.rooms.reduce((sum, r) => sum + r.count, 0);
  const opener = pick(rng, OPENERS[p.kind]).replace("{hood}", `${p.neighbourhood}, ${hoodAbout}`).replace("{rooms}", rooms === 1 ? "One" : String(rooms));
  const settings = p.setting.map((s) => SETTING_LINES[s]).filter((s): s is string => Boolean(s));
  const has = p.amenities.map((a) => AMENITY_LINES[a]).filter((s): s is string => Boolean(s));
  const second = [
    has.length > 0 ? `It has ${list(has)}.` : "It keeps things simple: a good bed, a hot shower and fast wi-fi.",
    p.children.welcome ? "" : "The house is for adults only.",
    p.pets.allowed ? `Dogs and cats are welcome, up to ${p.pets.max === 1 ? "one" : "two"} a room.` : "",
    p.stepFreeEntrance ? "The entrance is step-free." : "",
    `Check-in is from ${p.checkInFrom} and check-out is by ${p.checkOutUntil}.`,
  ].filter(Boolean);
  const highlights = shuffle(rng, [...p.setting, ...p.amenities].map((k) => HIGHLIGHTS[k]).filter((s): s is string => Boolean(s))).slice(0, 4);
  if (p.memberDiscountPct > 0) highlights.push(`Members save ${p.memberDiscountPct}%`);
  return {
    summary: `${p.kind === "boutique" ? "Boutique hotel" : p.kind[0]!.toUpperCase() + p.kind.slice(1)} in ${p.neighbourhood} · ${p.distanceToCentreKm} km from the centre`,
    description: [`${opener} ${settings.join(" ")}`.trim(), second.join(" ")],
    highlights,
  };
}
