import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { int, pick, substream } from "../../prng.js";
import { siteGenerator } from "../registry.js";
import { Booker } from "./generate/booker.js";
import { plantHistories } from "./generate/history.js";
import { menuOf } from "./generate/menus.js";
import { Evenings, ordinaryBlocks } from "./generate/occupancy.js";
import { planRestaurants, shapeEvenings, type Plan } from "./generate/plants.js";
import { draftRestaurants, type Draft } from "./generate/restaurants.js";
import { assignRoles } from "./generate/roles.js";
import { finish } from "./generate/tune.js";
import { CLOSURE_REASONS } from "./generate/vocabulary.js";
import { addDays, bookableDates, weekdayOf, type Clock } from "./rules/clock.js";
import type { TablesFault, TablesRows } from "./types.js";

/** The faults the plan's restaurants are about, as the rows declare them (docs/scenarios/cuj-v2-build.md, Faults). */
function faultsOf(plan: Plan): TablesFault[] {
  return [
    ...plan.soldOut.map((f, i): TablesFault => ({ key: `tables:last-table-goes:${i + 1}`, kind: "sold-out-on-commit", restaurantId: f.r.id, date: f.date, time: f.time, area: "dining-room", seats: 2 })),
    ...plan.priceChange.map((f, i): TablesFault => ({ key: `tables:deposit-changes:${i + 1}`, kind: "price-changes-on-commit", restaurantId: f.r.id, date: f.date, perPerson: f.perPerson })),
    ...plan.failsOnce.map((f, i, all): TablesFault => ({ key: `tables:${f.operation.replace("_", "-")}-fails-once:${all.slice(0, i).filter((x) => x.operation === f.operation).length + 1}`, kind: "fails-once", restaurantId: f.r.id, operation: f.operation })),
  ];
}

/** One or two dated closures for about half the restaurants, on evenings nothing else has been put on. */
function closeSomeDays(rng: () => number, drafts: readonly Draft[], evenings: Evenings, taken: ReadonlySet<string>, clock: Clock): void {
  const dates = bookableDates(clock).slice(3);
  for (const r of drafts) {
    for (let n = rng() < 0.5 ? int(rng, 1, 2) : 0; n > 0; n--) {
      const date = pick(rng, dates);
      if (evenings.isClaimed(r, date) || taken.has(`${r.id} ${date}`) || r.closedDay === weekdayOf(date) || r.closures.some((c) => c.date === date)) continue;
      r.closures.push({ date, reason: pick(rng, CLOSURE_REASONS) });
    }
  }
}

/**
 * Thistlecombe Tables' rows for a seed: sixty restaurants in the world's six cities, the tables other guests hold
 * over the sixty bookable days, and the personas' own history. Every part draws from a stream of its own
 * (`substream(seed, "tables:…")`), so a part added later moves nothing an answer key was derived from.
 *
 * The order matters and is the design: restaurants are drawn, then shaped by the plants; evenings are filled, then
 * shaped; the personas' bookings are then made by the site's own rules against what is free; closures are dated on
 * evenings nothing was put on; and only then are the house rules written, from each restaurant's final values.
 */
export function tablesRows(seed: number, world: World, personas: readonly Persona[]): TablesRows {
  const clock: Clock = { today: world.today, now: world.now };
  const stream = (part: string) => substream(seed, `tables:${part}`);
  const { drafts, pairs } = draftRestaurants(stream("restaurants"), world);
  const plan = planRestaurants(stream("plants"), drafts, pairs, clock);
  const evenings = new Evenings(ordinaryBlocks(stream("blocks"), drafts, clock));
  shapeEvenings(plan, evenings);

  const shaped = new Set([...evenings.claimed].map((key) => key.split(" ")[0] as string));
  for (const m of plan.nearMisses) for (const r of [m.tempting, m.fits]) shaped.add(r.id);
  for (const r of plan.tastingHosts) shaped.add(r.id);
  const personaRoles = assignRoles(stream("roles"), personas);
  const booker = new Booker(stream("history"), clock, drafts, evenings, { faulty: plan.faulty, shaped });
  plantHistories(personas, personaRoles, { rng: stream("history:choices"), clock, booker, plan, drafts });
  // Two more full houses already have a line, of other guests only: somewhere to join third, or fourth.
  for (const [k, full] of plan.full.slice(2, 4).entries()) for (const party of [2, 4, 2].slice(0, 2 + k)) booker.wait(full.r, full.date, "19:30", party, null);

  const booked = new Set(booker.reservations.map((b) => `${b.restaurantId} ${b.date}`));
  // The Friday a planted change would move to is kept open too: it was claimed when it was emptied.
  closeSomeDays(stream("closures"), drafts, evenings, booked, clock);
  const restaurants = drafts.map(finish);
  const menus = stream("menus");
  const horizon = addDays(clock.today, -1);
  return {
    restaurants,
    menuItems: restaurants.flatMap((r) => menuOf(menus, r)),
    blocks: evenings.all().filter((b) => b.date > horizon),
    reservations: booker.reservations,
    waitlist: booker.waitlist,
    charges: booker.charges,
    faults: faultsOf(plan),
    personaRoles,
  };
}

export const tablesSite = siteGenerator("tables", (seed, { world, personas }) => tablesRows(seed, world, personas));
