import { TablesTypes as T } from "@benchme/scenarios";
import { z } from "zod";

/**
 * What the site's tools answer with, for the catalog (compose/specs/tools/tables.json). Each is a factory, as the
 * inputs are. They describe the views the rules make (`tablesRules.restaurantView`, `reservationView`, …), field for
 * field: the same shapes the REST API returns.
 */
const money = (what: string) => z.number().describe(`${what}, in dollars`);

export const depositShape = () => z.object({ perPerson: z.number(), total: z.number(), reason: z.enum(["party-size", "prime-time", "area"]).describe("the rule that asks it") }).nullable().describe("the deposit the table carries, or null when none is asked");
export const prepaidShape = () => z.object({ menu: z.number(), pairing: z.number(), serviceCharge: z.number(), total: z.number() }).nullable().describe("a set menu's prepayment line by line, or null for an à la carte table");

export const cardShape = () => ({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  neighbourhood: z.string(),
  cuisine: z.enum(T.CUISINES),
  priceBand: z.number().int().describe("1 ($) to 4 ($$$$)"),
  typicalSpend: money("what a person typically spends on food"),
  rating: z.number(),
  reviews: z.number().int(),
  dietary: z.array(z.enum(T.DIETARY)),
  features: z.array(z.enum(T.FEATURES)),
  description: z.string(),
  open: z.boolean().optional().describe("with a date: whether the restaurant opens that day"),
  times: z.array(z.string()).optional().describe("with a date, a time and a party: the free seating times within an hour of the time"),
});

const serviceHours = () => z.object({ opens: z.string(), lastSeating: z.string(), closes: z.string() }).nullable();

export const restaurantShape = () => ({
  ...cardShape(),
  address: z.string(),
  phone: z.string(),
  dressCode: z.enum(T.DRESS_CODES),
  hours: z.record(z.object({ lunch: serviceHours(), dinner: serviceHours() })).describe("by weekday, monday to sunday: each sitting's first and last seating time, or null when it is not served"),
  closedDay: z.enum(T.WEEKDAYS).nullable().describe("the weekday it never opens"),
  closures: z.array(z.object({ date: z.string(), reason: z.string() })).describe("dates it is closed besides"),
  areas: z.array(z.object({ kind: z.enum(T.AREA_KINDS), name: z.string(), largestTable: z.number().int(), covered: z.boolean().optional(), heated: z.boolean().optional(), opensOn: z.string().optional(), minParty: z.number().int().optional() })),
  setMenus: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(["set", "tasting"]),
      courses: z.number().int(),
      description: z.string(),
      pricePerPerson: z.number(),
      pairing: z.object({ name: z.string(), pricePerPerson: z.number() }).nullable(),
      area: z.enum(T.AREA_KINDS),
      days: z.array(z.enum(T.WEEKDAYS)),
      seatings: z.array(z.string()),
      minutes: z.number().int(),
      minParty: z.number().int(),
      maxParty: z.number().int(),
      refundableUntilHours: z.number(),
      suits: z.array(z.enum(T.DISH_SUITS)),
    }),
  ),
  houseRules: z.array(z.object({ topic: z.enum(T.HOUSE_RULE_TOPICS), title: z.string(), text: z.string() })).describe("the restaurant's policies in its own words: deposits, cancelling, changes, larger parties, children, how long a table is yours, the terrace, service charge, corkage, dress code"),
});

export const menuItemShape = () => ({
  id: z.string(),
  restaurantId: z.string(),
  course: z.enum(T.COURSES),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  allergens: z.array(z.enum(T.ALLERGENS)),
  suits: z.array(z.enum(T.DISH_SUITS)),
});

const areaOffer = () => z.object({ area: z.enum(T.AREA_KINDS), tables: z.array(z.number().int()).describe("the seats of each table offered; two means two pushed together"), combined: z.boolean(), minutes: z.number().int().describe("how long the table is the party's"), until: z.string(), deposit: depositShape(), prepaid: prepaidShape(), dueNow: money("what booking it takes now") });

export const slotShape = () => ({
  time: z.string(),
  service: z.enum(T.SERVICES),
  available: z.boolean().describe("whether any area has a table for the party then"),
  areas: z.array(areaOffer()),
});

export const dayShape = () => ({
  restaurantId: z.string(),
  date: z.string(),
  partySize: z.number().int(),
  children: z.number().int(),
  open: z.boolean().describe("false on a day the restaurant is closed; closed then says why"),
  closed: z.string().nullable(),
  setMenus: z.array(z.object({ menuId: z.string(), name: z.string(), area: z.enum(T.AREA_KINDS), pricePerPerson: z.number(), prepaid: prepaidShape(), seatings: z.array(z.object({ time: z.string(), available: z.boolean() })) })).describe("the set menus the party could book that day, with what they would prepay"),
  items: z.array(z.object(slotShape())).describe("the day's seating times, lunch before dinner"),
  nextCursor: z.string().nullable(),
});

const tableShape = () => ({
  restaurantId: z.string(),
  date: z.string(),
  time: z.string(),
  partySize: z.number().int(),
  children: z.number().int(),
  area: z.enum(T.AREA_KINDS),
  tables: z.array(z.number().int()),
  minutes: z.number().int(),
  menuId: z.string().nullable(),
  pairing: z.boolean(),
});

export const holdShape = () => ({
  holdId: z.string(),
  expiresAt: z.string().describe("when the hold lapses and the table is let go (ISO 8601)"),
  restaurantName: z.string(),
  ...tableShape(),
  service: z.enum(T.SERVICES),
  combined: z.boolean(),
  until: z.string(),
  deposit: depositShape(),
  prepaid: prepaidShape(),
  dueNow: money("what booking the hold takes now; for a change, what the change adds"),
  cancellation: z.object({ freeUntilHours: z.number(), freeUntil: z.string() }).describe("until when cancelling gives everything back"),
  reservationId: z.string().nullable().describe("the reservation this hold is a change of, or null for a new booking"),
  change: z.object({ due: z.number(), paid: z.number(), toPay: z.number(), toRefund: z.number(), kept: z.number() }).nullable().describe("for a change: what the changed booking carries, what is already paid, and what the change takes, gives back or keeps"),
});

export const reservationShape = () => ({
  id: z.string(),
  restaurantName: z.string(),
  ...tableShape(),
  until: z.string(),
  email: z.string(),
  guestName: z.string(),
  occasion: z.enum(T.OCCASIONS).nullable(),
  note: z.string(),
  status: z.enum(T.RESERVATION_STATUSES),
  deposit: money("the deposit the booking carries, 0 when none"),
  depositReason: z.enum(["party-size", "prime-time", "area"]).nullable(),
  prepaid: money("a set menu's prepayment, 0 for an à la carte table"),
  paid: money("what the restaurant holds now"),
  refunded: money("given back so far"),
  kept: money("kept when it was cancelled"),
  chargeIds: z.array(z.string()),
  bookedAt: z.string(),
  cancelledAt: z.string().nullable(),
  cancellation: z.object({ freeUntil: z.string(), insideWindow: z.boolean(), refund: z.number(), kept: z.number() }).nullable().describe("for a reservation that still stands: what cancelling now would give back and keep"),
});

export const waitlistShape = () => ({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  email: z.string(),
  date: z.string(),
  time: z.string(),
  partySize: z.number().int(),
  status: z.enum(T.WAITLIST_STATUSES),
  joinedAt: z.string(),
  position: z.number().int().nullable().describe("the place in line, 1 being next; null once out of the line"),
});

export const privateDiningShape = () => ({
  id: z.string(),
  restaurantId: z.string(),
  email: z.string(),
  date: z.string(),
  time: z.string(),
  partySize: z.number().int(),
  occasion: z.enum(T.OCCASIONS).nullable(),
  note: z.string(),
  status: z.enum(["requested"]),
  requestedAt: z.string(),
});
