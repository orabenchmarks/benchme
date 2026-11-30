import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { shuffle, substream } from "../../prng.js";
import { siteGenerator } from "../registry.js";
import { cityTaxes, generateEvents, generateNights, generatePromos } from "./gen/calendar.js";
import { generateFaults } from "./gen/faults.js";
import { generateHistory } from "./gen/history.js";
import { NAME_WORDS } from "./gen/places.js";
import { generateProperties } from "./gen/properties.js";
import { generateReviews } from "./gen/reviews.js";
import type { StaysRows } from "./types.js";

/**
 * Larchmere Stays' rows for a seed: 44 properties over the world's cities, each with rooms, rate plans, extras and
 * policies; the cities' visitor taxes and events; the nights rooms are short; reviews; promo codes; the declared
 * faults; and the history of the personas who have an account there.
 *
 * Every part draws from a stream of its own (`substream(seed, "stays:<part>")`), so a part can grow without moving
 * a row of another, and the same seed gives byte-identical rows forever. Nothing reads the wall clock: "today" is the
 * world's.
 */
export function staysRows(seed: number, world: World, personas: readonly Persona[]): StaysRows {
  const rngFor = (key: string) => substream(seed, `stays:${key}`);
  const properties = generateProperties(world.cities, shuffle(rngFor("names"), NAME_WORDS), rngFor);
  const events = generateEvents(world.cities, world.today, rngFor);
  const taxes = cityTaxes(world.cities);
  const promos = generatePromos(world.cities, world.today, rngFor("promos"));
  const nights = generateNights(properties, events, world.today, rngFor);
  const faults = generateFaults(properties, world.today, rngFor("faults"));
  const { bookings, personaRoles, history } = generateHistory({ properties, cityTaxes: taxes, events, promos }, nights, personas, faults, world.today, rngFor);
  return { properties, cityTaxes: taxes, events, nights, reviews: generateReviews(properties, world.today, rngFor), promos, bookings, faults, personaRoles, history };
}

/** The stays site's generator, as the scenario registers it (../index.ts). */
export const staysSite = siteGenerator("stays", (seed, { world, personas }) => staysRows(seed, world, personas));
