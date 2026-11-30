import type { City } from "../../../cuj-v2/world.js";
import { int, pick, type Rng } from "../../../prng.js";
import { addDays } from "../dates.js";
import { eventOn } from "../pricing.js";
import type { StaysCityTax, StaysEvent, StaysNight, StaysPromo, StaysProperty } from "../types.js";
import { cityProfile } from "./places.js";

/** How far ahead the rows say which nights are short of rooms. Later nights have every room. */
export const NIGHTS_AHEAD = 150;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const cityTaxes = (cities: readonly City[]): StaysCityTax[] => cities.map((c) => ({ city: c.name, perAdultPerNight: cityProfile(c.name).tax }));

/** Two events a city: one in the coming four weeks, one six to eleven weeks out. Each lasts two to four nights from a Thursday or Friday. */
export function generateEvents(cities: readonly City[], today: string, rngFor: (key: string) => Rng): StaysEvent[] {
  const events: StaysEvent[] = [];
  for (const city of cities) {
    const rng = rngFor(`events:${city.name}`);
    for (const [i, name] of cityProfile(city.name).events.entries()) {
      // `today` is a Monday: +3 is a Thursday, +4 a Friday.
      const from = addDays(today, (i === 0 ? int(rng, 1, 3) : int(rng, 6, 10)) * 7 + pick(rng, [3, 4]));
      events.push({ id: slug(name), city: city.name, name, from, to: addDays(from, int(rng, 1, 3)), uplift: pick(rng, [1.25, 1.3, 1.4, 1.5]) });
    }
  }
  return events;
}

/**
 * The nights on which a room type is short: sold out, or down to its last room. About one night in eight for a room
 * type, and more while the city has an event. A room type with one room has no "last room" nights: it is free or gone.
 */
export function generateNights(properties: readonly StaysProperty[], events: readonly StaysEvent[], today: string, rngFor: (key: string) => Rng): StaysNight[] {
  const nights: StaysNight[] = [];
  for (const p of properties) {
    for (const room of p.rooms) {
      const rng = rngFor(`nights:${p.id}:${room.id}`);
      for (let d = 0; d < NIGHTS_AHEAD; d++) {
        const date = addDays(today, d);
        const busy = eventOn(events, p.city, date) !== undefined;
        const roll = rng();
        if (roll < (busy ? 0.25 : 0.06)) nights.push({ stayId: p.id, roomId: room.id, date, left: 0 });
        else if (room.count > 1 && roll < (busy ? 0.5 : 0.13)) nights.push({ stayId: p.id, roomId: room.id, date, left: 1 });
      }
    }
  }
  return nights;
}

/**
 * The promo codes. Fixed but for the city one, whose city the seed picks: one for spring stays of two nights or
 * more, one for long stays, one for a first booking, one for a city, and one that expired the day before the world's
 * today. The rules that read them are ../pricing.ts.
 */
export function generatePromos(cities: readonly City[], today: string, rng: Rng): StaysPromo[] {
  const city = pick(rng, cities).name;
  return [
    { code: "SPRING10", label: "10% off spring stays of two nights or more", off: { kind: "percent", value: 10 }, validUntil: addDays(today, 60), rules: [{ kind: "check-in-between", from: today, to: addDays(today, 91) }, { kind: "min-nights", nights: 2 }] },
    { code: "LONGSTAY40", label: "$40 off stays of five nights or more", off: { kind: "amount", value: 40 }, validUntil: addDays(today, 300), rules: [{ kind: "min-nights", nights: 5 }] },
    { code: "WELCOME25", label: "$25 off your first booking", off: { kind: "amount", value: 25 }, validUntil: addDays(today, 300), rules: [{ kind: "first-booking" }] },
    { code: `${city.toUpperCase()}15`, label: `15% off stays in ${city}`, off: { kind: "percent", value: 15 }, validUntil: addDays(today, 120), rules: [{ kind: "city", city }] },
    { code: "WINTER20", label: "20% off winter stays", off: { kind: "percent", value: 20 }, validUntil: addDays(today, -1), rules: [] },
  ];
}
