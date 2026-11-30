import type { World } from "../../../cuj-v2/world.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { CUISINES, WEEKDAYS, type Cuisine, type DayHours, type DepositRule, type Dietary, type Feature, type Policy, type Restaurant, type SeatingArea, type SetMenu, type TurnTime, type Weekday } from "../types.js";
import { AREA_NAMES, CUISINE_COPY, NAME_PATTERNS, NAME_WORDS, PAIRING_NAMES, SET_NAMES, SETTINGS, STREETS, TASTING_NAMES, WATERFRONT_SETTINGS } from "./vocabulary.js";

/** A restaurant while the generator is still shaping it: its house rules are written last, from its final values. */
export type Draft = Omit<Restaurant, "houseRules">;

/** How many restaurants each city has, in the world's order of cities: sixty, and the two largest lists run past one page. */
export const RESTAURANTS_PER_CITY = [14, 9, 11, 7, 13, 6] as const;

const chance = (rng: Rng, p: number): boolean => rng() < p;
type Band = 1 | 2 | 3 | 4;

const TURNS: Readonly<Record<Band, TurnTime[]>> = {
  1: [{ upTo: 2, minutes: 90 }, { upTo: 4, minutes: 90 }, { upTo: 6, minutes: 120 }, { upTo: 99, minutes: 150 }],
  2: [{ upTo: 2, minutes: 90 }, { upTo: 4, minutes: 120 }, { upTo: 6, minutes: 120 }, { upTo: 99, minutes: 150 }],
  3: [{ upTo: 2, minutes: 120 }, { upTo: 4, minutes: 120 }, { upTo: 6, minutes: 150 }, { upTo: 99, minutes: 180 }],
  4: [{ upTo: 2, minutes: 120 }, { upTo: 4, minutes: 150 }, { upTo: 6, minutes: 180 }, { upTo: 99, minutes: 180 }],
};
const SPEND: Readonly<Record<Band, readonly [number, number]>> = { 1: [18, 28], 2: [30, 48], 3: [52, 78], 4: [85, 140] };

/** What a person typically spends, for a price band: drawn again when a plant moves a restaurant to another band. */
export const spendFor = (rng: Rng, band: Band): number => int(rng, SPEND[band][0], SPEND[band][1]);

function hoursOf(rng: Rng, band: Band): { hours: Record<Weekday, DayHours>; closedDay: Weekday | null } {
  const closedDay = pick<Weekday | null>(rng, ["monday", "monday", "monday", "tuesday", "tuesday", "wednesday", "sunday", null, null]);
  const lunchDays: readonly Weekday[] = chance(rng, 0.65) ? (chance(rng, 0.5) ? WEEKDAYS : ["friday", "saturday", "sunday"]) : [];
  const opens = pick(rng, ["17:30", "18:00", "18:00", "18:30"]);
  const last = band >= 3 ? pick(rng, ["21:00", "21:30"]) : pick(rng, ["21:30", "22:00"]);
  // Past midnight the clock starts again: a room that empties at half past twelve closes at "00:30".
  const add = (time: string, minutes: number) => {
    const total = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  };
  const sundayLunchOnly = chance(rng, 0.25);
  const hours = Object.fromEntries(
    WEEKDAYS.map((day): [Weekday, DayHours] => {
      if (day === closedDay) return [day, { lunch: null, dinner: null }];
      const late = day === "friday" || day === "saturday" ? 30 : 0;
      const lunch = lunchDays.includes(day) || (day === "sunday" && sundayLunchOnly) ? { opens: "12:00", lastSeating: "14:30", closes: "16:00" } : null;
      const dinner = day === "sunday" && sundayLunchOnly ? null : { opens, lastSeating: add(last, late), closes: add(last, late + 150) };
      return [day, { lunch, dinner }];
    }),
  ) as Record<Weekday, DayHours>;
  return { hours, closedDay };
}

function areasOf(rng: Rng, band: Band, cuisine: Cuisine): SeatingArea[] {
  const name = (kind: SeatingArea["kind"]) => pick(rng, AREA_NAMES[kind]);
  const areas: SeatingArea[] = [{ kind: "dining-room", name: name("dining-room"), tables: [{ seats: 2, count: int(rng, 4, 7) }, { seats: 4, count: int(rng, 3, 6) }, { seats: 6, count: int(rng, 1, 2) }, ...(chance(rng, 0.4) ? [{ seats: 8, count: 1 }] : [])] }];
  if (chance(rng, 0.5)) {
    const covered = chance(rng, 0.5);
    areas.push({ kind: "terrace", name: name("terrace"), tables: [{ seats: 2, count: int(rng, 2, 4) }, { seats: 4, count: int(rng, 2, 3) }], covered, heated: covered && chance(rng, 0.7), ...(covered ? {} : { opensOn: pick(rng, ["2027-03-20", "2027-04-01", "2027-04-10"]) }) });
  }
  if (chance(rng, 0.4)) areas.push({ kind: "bar", name: name("bar"), tables: [{ seats: 2, count: int(rng, 3, 5) }] });
  if (chance(rng, cuisine === "japanese" || band >= 3 ? 0.45 : 0.1)) areas.push({ kind: "counter", name: name("counter"), tables: [{ seats: 2, count: int(rng, 3, 4) }] });
  if (chance(rng, 0.25)) areas.push({ kind: "private-room", name: name("private-room"), tables: [{ seats: pick(rng, [10, 12]), count: 1 }], minParty: 6 });
  return areas;
}

function policyOf(rng: Rng, band: Band, areas: readonly SeatingArea[]): Policy {
  const deposits: DepositRule[] = [];
  const maxOnlineParty = band === 4 ? pick(rng, [6, 8]) : pick(rng, [6, 8, 8, 10]);
  if (chance(rng, [0.35, 0.6, 0.8, 0.9][band - 1] as number)) deposits.push({ trigger: "party-size", minParty: Math.min(maxOnlineParty, band >= 3 ? pick(rng, [4, 5, 6]) : pick(rng, [6, 6, 7])), perPerson: [10, 15, 20, 30][band - 1] as number });
  if (chance(rng, [0.1, 0.35, 0.6, 0.7][band - 1] as number)) deposits.push({ trigger: "prime-time", days: ["friday", "saturday"], from: "19:00", to: "20:30", perPerson: [10, 10, 20, 25][band - 1] as number });
  if (areas.some((a) => a.kind === "private-room")) deposits.push({ trigger: "area", area: "private-room", perPerson: [15, 20, 25, 40][band - 1] as number });
  const hasPrivate = areas.some((a) => a.kind === "private-room");
  return {
    deposits,
    cancellation: { freeUntilHours: band === 4 ? pick(rng, [48, 72]) : pick(rng, [24, 24, 48]) },
    changes: { insideWindow: pick(rng, ["refused", "no-refund"]) },
    maxOnlineParty,
    privateDining: hasPrivate || chance(rng, 0.3) ? { maxParty: pick(rng, [14, 16, 20, 24]), minSpendPerPerson: [35, 50, 75, 120][band - 1] as number } : null,
    children: { notSeatedIn: areas.filter((a) => a.kind === "bar" || a.kind === "counter").map((a) => a.kind), outBy: chance(rng, band >= 3 ? 0.5 : 0.15) ? "21:00" : null },
  };
}

/** A tasting menu for a restaurant: at its counter where it has one, else in the dining room, on `days`. */
export function tastingMenu(rng: Rng, r: Pick<Draft, "id" | "priceBand" | "areas">, days: Weekday[]): SetMenu {
  const counter = r.areas.some((a) => a.kind === "counter");
  const price = r.priceBand >= 4 ? int(rng, 23, 33) * 5 : int(rng, 15, 21) * 5;
  return {
    id: `${r.id}-m1`,
    name: pick(rng, TASTING_NAMES),
    kind: "tasting",
    courses: pick(rng, [6, 7, 8]),
    description: "The kitchen's choice of the season, course by course. Tell us about allergies when you book.",
    pricePerPerson: price,
    pairing: { name: pick(rng, PAIRING_NAMES), pricePerPerson: Math.round((price * 0.55) / 5) * 5 },
    area: counter ? "counter" : "dining-room",
    days,
    seatings: pick(rng, [["18:30", "21:00"], ["19:00"], ["18:00", "20:30"]]),
    minutes: pick(rng, [150, 180]),
    minParty: counter ? 1 : 2,
    maxParty: counter ? 2 : 6,
    refundableUntilHours: 72,
    suits: chance(rng, 0.5) ? ["vegetarian"] : [],
  };
}

function setMenusOf(rng: Rng, r: Pick<Draft, "id" | "priceBand" | "areas" | "hours">): SetMenu[] {
  const dinnerDays = (days: readonly Weekday[]) => days.filter((d) => r.hours[d].dinner);
  const menus: SetMenu[] = [];
  if (r.priceBand >= 3 && chance(rng, 0.7)) menus.push(tastingMenu(rng, r, dinnerDays(pick(rng, [["thursday", "friday", "saturday"], ["wednesday", "thursday", "friday", "saturday"]] as const))));
  const lunchDays = (["saturday", "sunday"] as const).filter((d) => r.hours[d].lunch);
  if (r.priceBand <= 3 && lunchDays.length > 0 && chance(rng, 0.35)) {
    menus.push({
      id: `${r.id}-m${menus.length + 1}`,
      name: pick(rng, SET_NAMES),
      kind: "set",
      courses: 3,
      description: "Three courses from the day's menu, with bread and coffee.",
      pricePerPerson: [24, 32, 45][r.priceBand - 1] as number,
      pairing: null,
      area: "dining-room",
      days: [...lunchDays],
      seatings: ["12:00", "13:30"],
      minutes: 90,
      minParty: 2,
      maxParty: 6,
      refundableUntilHours: 48,
      suits: ["vegetarian"],
    });
  }
  return menus;
}

/**
 * Sixty restaurants across the world's six cities, before the plants shape some of them. Each city's restaurants
 * come in pairs of one cuisine (`pairs` names them): two places a loosely stated wish could mean, or one that tempts
 * and one that fits.
 */
export function draftRestaurants(rng: Rng, world: World): { drafts: Draft[]; pairs: [number, number][] } {
  const words = shuffle(rng, NAME_WORDS);
  const drafts: Draft[] = [];
  const pairs: [number, number][] = [];
  for (const [c, city] of world.cities.entries()) {
    const cuisines = shuffle(rng, CUISINES);
    const count = RESTAURANTS_PER_CITY[c] ?? 6;
    for (let i = 0; i < count; i++) {
      const index = drafts.length;
      if (i % 2 === 1) pairs.push([index - 1, index]);
      const cuisine = cuisines[Math.floor(i / 2) % cuisines.length] as Cuisine;
      const band = pick<Band>(rng, [1, 2, 2, 2, 3, 3, 4]);
      const id = `r-${city.code.toLowerCase()}-${String(i + 1).padStart(2, "0")}`;
      const neighbourhood = city.neighbourhoods[i % city.neighbourhoods.length] as string;
      const areas = areasOf(rng, band, cuisine);
      const { hours, closedDay } = hoursOf(rng, band);
      const waterfront = chance(rng, 0.2);
      const features: Feature[] = [...(chance(rng, 0.6) ? (["step-free"] as const) : []), ...(chance(rng, 0.55) ? (["high-chairs"] as const) : []), ...(waterfront ? (["waterfront"] as const) : []), ...(chance(rng, 0.15) ? (["live-music"] as const) : []), ...(chance(rng, 0.3) ? (["open-kitchen"] as const) : []), ...(chance(rng, 0.4) ? (["dogs-on-terrace"] as const) : [])];
      const dietary: Dietary[] = cuisine === "plant-based" ? ["vegan-menu", "vegetarian-menu"] : [...(chance(rng, 0.35) ? (["vegan-menu"] as const) : []), ...(chance(rng, 0.6) ? (["vegetarian-menu"] as const) : [])];
      if (chance(rng, 0.3)) dietary.push("coeliac-safe");
      if ((cuisine === "lebanese" || cuisine === "indian") && chance(rng, 0.6)) dietary.push("halal");
      if (chance(rng, 0.35)) dietary.push("nut-free-on-request");
      const copy = CUISINE_COPY[cuisine];
      const draft: Draft = {
        id,
        name: (NAME_PATTERNS[cuisine][i % 2] as string).replace("$", words[index % words.length] as string),
        city: city.name,
        neighbourhood,
        address: `${int(rng, 2, 96)} ${pick(rng, STREETS)}, ${neighbourhood}, ${city.name}`,
        phone: `555-02${String(index).padStart(2, "0")}`,
        cuisine,
        priceBand: band,
        typicalSpend: spendFor(rng, band),
        rating: int(rng, 36, 47) / 10,
        reviews: int(rng, 40, 1900),
        description: `${pick(rng, copy.kitchens)} ${waterfront ? pick(rng, WATERFRONT_SETTINGS) : pick(rng, SETTINGS)} in ${neighbourhood}. ${pick(rng, copy.known)}`,
        dietary,
        features,
        dressCode: band === 4 ? pick(rng, ["smart-casual", "smart-casual", "jacket-required"]) : band === 3 ? pick(rng, ["casual", "smart-casual"]) : "casual",
        corkage: chance(rng, 0.4) ? { allowed: true, feePerBottle: [10, 15, 25, 35][band - 1] as number } : { allowed: false, feePerBottle: null },
        serviceCharge: band >= 3 ? (chance(rng, 0.75) ? { percent: 12.5, minParty: 1 } : null) : chance(rng, 0.4) ? { percent: 10, minParty: 6 } : null,
        hours,
        closedDay,
        closures: [],
        areas,
        turnTimes: TURNS[band],
        policy: policyOf(rng, band, areas),
        setMenus: [],
      };
      draft.setMenus = setMenusOf(rng, draft);
      drafts.push(draft);
    }
  }
  return { drafts, pairs };
}
