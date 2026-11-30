import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { int, substream } from "../../prng.js";
import { siteGenerator } from "../registry.js";
import { Booker, type SeededCharge } from "./gen/booker.js";
import { articlesOf } from "./gen/content.js";
import { ROLE_HISTORIES, type HistoryContext } from "./gen/history.js";
import { airportsOf, fleetOf } from "./gen/network.js";
import { operationsOf } from "./gen/operations.js";
import { plannedOutages, plant } from "./gen/plant.js";
import { personasIn, rolesOf } from "./gen/roles.js";
import { WINDOW_DAYS, departuresOf, flightsOf, skippedDates } from "./gen/schedule.js";
import { AIRLINE, AIR_POLICY, FARE_FAMILY_INFO } from "./policy.js";
import { addDays } from "./rules/clock.js";
import { departureKey } from "./rules/index-of.js";
import { AIR_ROLES, type AirRole, type AirRows, type LoyaltyMember, type Operation, type TravelCredit } from "./types.js";

/** What the generator gives beyond the rows the rules read: the charges the personas' trips were paid with. */
export type AirSiteRows = AirRows & { charges: SeededCharge[] };

/** The roles whose personas are Tailwind members without the tier that gives anything: a member number is not a benefit. */
const BREEZE_ROLES: readonly AirRole[] = ["twins", "past", "upcoming-flex"];

/**
 * Tallowmere Air's rows for a seed: the network and its schedule for the 120 days from the world's today (and the
 * weeks before it, for the personas' past trips), how full each departure is, what operations knows for the coming
 * week, every persona's role and history on the site, the declared faults, and the situations planted for the
 * journeys. Each part draws from a stream of its own (`air:<part>`), so a part added later moves nothing an answer
 * key was derived from.
 */
export function airRows(seed: number, world: World, personas: readonly Persona[]): AirSiteRows {
  const stream = (part: string) => substream(seed, `air:${part}`);
  const airports = airportsOf(world);
  const aircraft = fleetOf(stream("fleet"));
  const flights = flightsOf(stream("schedule"));
  const outages = plannedOutages(stream("outages"), flights, world.today);
  const skipped = new Set([...skippedDates(stream("skipped"), flights, world.today), ...outages.skipped]);
  const departures = departuresOf(stream("loads"), flights, aircraft, world.today, skipped);

  const personaRoles = rolesOf(stream("roles"), personas);
  const memberRng = stream("members");
  const members: LoyaltyMember[] = personas
    .filter((p) => personaRoles[p.id] === "tier" || BREEZE_ROLES.includes(personaRoles[p.id]!))
    .map((p) => ({ email: p.email, memberNumber: `TW-${int(memberRng, 100000, 999999)}`, tier: personaRoles[p.id] === "tier" ? ("gale" as const) : ("breeze" as const), since: int(memberRng, 2019, 2026) }));

  // The schedule as the rules read it while history is written: no trips yet, and operations not yet decided.
  const base: AirRows = {
    airline: { ...AIRLINE },
    clock: { today: world.today, now: world.now },
    window: { first: world.today, last: addDays(world.today, WINDOW_DAYS - 1) },
    airports,
    aircraft,
    flights,
    departures,
    operations: [],
    policy: AIR_POLICY,
    fareFamilies: [...FARE_FAMILY_INFO],
    articles: articlesOf(AIR_POLICY, airports),
    members,
    credits: [],
    trips: [],
    personaRoles,
    faults: [],
    planted: [],
  };

  const credits: TravelCredit[] = [];
  const asked: Operation[] = [];
  const booker = new Booker(base, seed, new Map(members.map((m) => [m.email, m])));
  for (const role of AIR_ROLES) {
    const history = ROLE_HISTORIES[role];
    if (!history) continue;
    for (const [nth, persona] of personasIn(personas, personaRoles, role).entries()) {
      // A stream per persona: one persona's trips do not move another's.
      const rng = substream(seed, `air:history:${persona.id}`);
      const ctx: HistoryContext = { rows: base, rng, booker: booker.drawFrom(rng), credits, operations: asked };
      history(ctx, persona, nth);
    }
  }
  const { trips, charges } = booker;

  const reserved = new Set(trips.flatMap((t) => t.itineraries.flatMap((it) => it.segments.map((s) => departureKey(s.flightNumber, s.date)))));
  const operations = operationsOf(stream("operations"), flights, departures, world.today, asked, reserved);

  const used = new Set([...reserved, ...operations.map((o) => departureKey(o.flightNumber, o.date))]);
  const planted = [...outages.planted];
  const roleOfEmail = new Map(personas.map((p) => [p.email, personaRoles[p.id]!]));
  const faults = plant({ rows: base, rng: stream("plant"), used, planted }, trips, roleOfEmail);

  return { ...base, operations, credits, trips, faults, planted, charges };
}

export const airSite = siteGenerator("air", (seed, { world, personas }) => airRows(seed, world, personas));
