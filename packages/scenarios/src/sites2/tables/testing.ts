import { houseRulesOf } from "./rules/content.js";
import { TABLES_CLOCK, type Clock } from "./rules/clock.js";
import type { DayState, TableRequest } from "./rules/offer.js";
import { WEEKDAYS, type Block, type DayHours, type Reservation, type Restaurant, type Weekday } from "./types.js";

/**
 * A restaurant made by hand, for the rules' own tests: every value is one a test can name, and a case changes one of
 * them. Not a row any workspace has.
 *
 * The world's today is Monday 1 March 2027, 09:00. This restaurant is shut on Mondays, serves dinner 18:00 to a last
 * seating at 21:30 every other day and lunch at the weekend, and its tables, policies and tasting menu are below.
 */
const DINNER = { opens: "18:00", lastSeating: "21:30", closes: "00:00" };
const LUNCH = { opens: "12:00", lastSeating: "14:30", closes: "16:00" };
const hours = Object.fromEntries(
  WEEKDAYS.map((day): [Weekday, DayHours] => [day, day === "monday" ? { lunch: null, dinner: null } : { lunch: day === "saturday" || day === "sunday" ? LUNCH : null, dinner: DINNER }]),
) as Record<Weekday, DayHours>;

export const TUESDAY = "2027-03-02";
export const THURSDAY = "2027-03-04";
export const FRIDAY = "2027-03-05";
export const SATURDAY = "2027-03-06";
/** A Tuesday weeks out: no prime-time rule, outside every cancellation window. */
export const QUIET = "2027-03-16";

export function fixtureRestaurant(over: Partial<Omit<Restaurant, "houseRules">> = {}): Restaurant {
  const draft: Omit<Restaurant, "houseRules"> = {
    id: "r-fix-01",
    name: "Osteria Fixture",
    city: "Ostrand",
    neighbourhood: "Saltmarket",
    address: "1 Quay Road, Saltmarket, Ostrand",
    phone: "555-0299",
    cuisine: "italian",
    priceBand: 3,
    typicalSpend: 60,
    rating: 4.5,
    reviews: 500,
    description: "A wood-fired Italian dining room on a quiet corner in Saltmarket.",
    dietary: ["vegetarian-menu"],
    features: ["terrace", "private-room", "step-free", "high-chairs"],
    dressCode: "smart-casual",
    corkage: { allowed: true, feePerBottle: 25 },
    serviceCharge: { percent: 12.5, minParty: 1 },
    hours,
    closedDay: "monday",
    closures: [{ date: "2027-03-17", reason: "a private event" }],
    areas: [
      { kind: "dining-room", name: "Dining room", tables: [{ seats: 2, count: 2 }, { seats: 4, count: 2 }, { seats: 6, count: 1 }] },
      { kind: "terrace", name: "Courtyard", tables: [{ seats: 2, count: 2 }], covered: false, heated: false, opensOn: "2027-04-01" },
      { kind: "bar", name: "Bar", tables: [{ seats: 2, count: 2 }] },
      { kind: "counter", name: "Chef's counter", tables: [{ seats: 2, count: 2 }, { seats: 4, count: 1 }] },
      { kind: "private-room", name: "Private room", tables: [{ seats: 10, count: 1 }], minParty: 6 },
    ],
    turnTimes: [{ upTo: 2, minutes: 90 }, { upTo: 4, minutes: 120 }, { upTo: 6, minutes: 150 }, { upTo: 99, minutes: 180 }],
    policy: {
      deposits: [
        { trigger: "party-size", minParty: 6, perPerson: 20 },
        { trigger: "prime-time", days: ["friday", "saturday"], from: "19:00", to: "20:30", perPerson: 15 },
        { trigger: "area", area: "private-room", perPerson: 25 },
      ],
      cancellation: { freeUntilHours: 48 },
      changes: { insideWindow: "refused" },
      maxOnlineParty: 8,
      privateDining: { maxParty: 16, minSpendPerPerson: 60 },
      children: { notSeatedIn: ["bar", "counter"], outBy: "21:00" },
    },
    setMenus: [
      { id: "r-fix-01-m1", name: "Tasting Menu", kind: "tasting", courses: 7, description: "Seven courses.", pricePerPerson: 95, pairing: { name: "wine pairing", pricePerPerson: 55 }, area: "dining-room", days: ["thursday", "friday", "saturday"], seatings: ["18:30", "21:00"], minutes: 150, minParty: 2, maxParty: 6, refundableUntilHours: 72, suits: ["vegetarian"] },
    ],
    ...over,
  };
  return { ...draft, houseRules: houseRulesOf(draft) };
}

/** A request for a table at the fixture, for two in the dining room on the quiet Tuesday at 19:00 unless a case says otherwise. */
export const ask = (over: Partial<TableRequest> = {}): TableRequest => ({ restaurantId: "r-fix-01", date: QUIET, time: "19:00", partySize: 2, children: 0, area: "dining-room", menuId: null, pairing: false, ...over });

/** An empty room: nobody else has anything. */
export const EMPTY: DayState = { blocks: [], reservations: [] };

export const block = (over: Partial<Block> = {}): Block => ({ restaurantId: "r-fix-01", date: QUIET, area: "dining-room", seats: 2, count: 1, from: "18:00", to: "23:30", ...over });

/** A reservation at the fixture: for two at 19:00 on the quiet Tuesday, with nothing paid, unless a case says otherwise. */
export const reservation = (over: Partial<Reservation> = {}): Reservation => ({
  id: "TC-1",
  restaurantId: "r-fix-01",
  email: "guest@inbox.example",
  guestName: "A Guest",
  date: QUIET,
  time: "19:00",
  partySize: 2,
  children: 0,
  area: "dining-room",
  tables: [2],
  minutes: 90,
  menuId: null,
  pairing: false,
  occasion: null,
  note: "",
  status: "confirmed",
  deposit: 0,
  depositReason: null,
  prepaid: 0,
  paid: 0,
  refunded: 0,
  kept: 0,
  chargeIds: [],
  bookedAt: "2027-02-20T12:00:00Z",
  cancelledAt: null,
  ...over,
});

/** The scenario's clock moved to an instant, for a window's edge. */
export const at = (now: string): Clock => ({ today: now.slice(0, 10), now });
export { TABLES_CLOCK };
