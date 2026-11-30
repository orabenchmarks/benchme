/**
 * Larchmere Stays' part of a plan: what a room costs a signed-in member for some nights, which rooms of a city can be
 * had, the calls of a quote and a booking, and the checks of a booking. Every price is the site's own rule
 * (`priceStay`, `stayRefusal`, `staysInventory`: packages/scenarios, sites2/stays), over the seeded rows; a plan never
 * books at a place a declared fault is about (`staysFaultedIds`).
 */
import { freeToCancel, priceStay, stayNights, stayRefusal, staysFaultedIds, staysInventory } from "../../../../../packages/scenarios/dist/index.js";
import { addDays, call, from, oneOfValues, pattern, row } from "../../kit.mjs";

export const STAYS = "stays";
const BOOKINGS = "/api/v1/bookings";
const CHARGES = "/api/v1/charges";

/** The stays rows as a plan reads them. */
export function indexStays(rows, world) {
  return { rows, world, inventory: staysInventory(rows.properties, rows.nights, rows.bookings), faulted: staysFaultedIds(rows) };
}

/** How many bookings an account has made on the site: a first-booking code needs none. */
const priorOf = (s, persona) => s.rows.bookings.filter((b) => b.email === persona.email.toLowerCase()).length;

/**
 * Every room of `city` a signed-in member could book for those nights, priced, cheapest first: one option per
 * (place, room, rate plan) that takes the party, is free every night and passes `keep(property, room, plan)`.
 */
export function stayOptions(s, persona, { city, neighbourhood, checkIn, checkOut, adults = 1, children = 0, keep = () => true }) {
  const out = [];
  for (const property of s.rows.properties) {
    if (property.city !== city || (neighbourhood && property.neighbourhood !== neighbourhood) || s.faulted.has(property.id)) continue;
    for (const room of property.rooms) {
      for (const planId of room.plans) {
        const plan = property.plans.find((p) => p.id === planId);
        if (!plan || !keep(property, room, plan)) continue;
        const request = { stayId: property.id, roomId: room.id, ratePlan: planId, checkIn, checkOut, adults, children, pets: 0, extras: [] };
        if (stayRefusal(s.rows, s.inventory, request, s.world.today)) continue;
        const priced = priceStay(s.rows, request, { member: true, priorBookings: priorOf(s, persona) }, s.world.today);
        if (priced.ok) out.push({ property, room, plan, request, price: priced.value, total: priced.value.total });
      }
    }
  }
  return out.sort((a, b) => a.total - b.total || a.property.id.localeCompare(b.property.id) || a.room.id.localeCompare(b.room.id));
}

/**
 * The cheapest option, or null when the cheapest is not one place on one rate: rooms of one place that cost the same
 * on the same rate are the same answer to "the cheapest place", so the option carries every such room (`rooms`), and
 * its key accepts any of them.
 */
export function cheapestOf(options) {
  const [first] = options;
  if (!first) return null;
  const tied = options.filter((o) => o.total === first.total);
  if (tied.some((o) => o.property.id !== first.property.id || o.plan.id !== first.plan.id)) return null;
  return { ...first, rooms: tied.map((o) => o.room.id) };
}

/** A rate that can be cancelled today for everything back. */
export const freeCancel = (s, checkIn) => (_property, _room, plan) => freeToCancel(plan.cancellation, checkIn, s.world.today);

/** The fewest rooms of an option's type left over its nights: a plan books where a second booking would still find one. */
export const roomsLeft = (s, o) => Math.min(...o.price.nights.map((n) => s.inventory.left(o.property.id, o.room.id, n.date)));

/** The calls: a quote of the stay, and the booking made against it. */
export const quoteStay = (o, label = "stay quote") =>
  call("quote_stay", { stayId: o.request.stayId, roomId: o.request.roomId, ratePlan: o.request.ratePlan, checkIn: o.request.checkIn, checkOut: o.request.checkOut, adults: o.request.adults, ...(o.request.children ? { children: o.request.children } : {}) }, { site: STAYS, label, ...(o.rooms?.length > 1 ? { as: { roomId: oneOfValues(o.rooms) } } : {}) });
export const bookStay = (methodId, quoteLabel = "stay quote") => call("book_stay", { quoteId: from(quoteLabel, (q) => q.quoteId, pattern("^q_")), payment: { methodId } }, { site: STAYS });
export const searchStays = (query) => call("search_stays", query, { site: STAYS });

/**
 * The checks of a stay booked by the persona: one confirmed booking of theirs at that place from that night, in that
 * room on that rate, to that night, at that total; made as them in its own turn; and its charge to the card.
 */
export function stayBookedChecks(me, o, methodId, name = "stay booked") {
  return [
    row(name, STAYS, me.mine(BOOKINGS), {
      where: { stayId: o.request.stayId, checkIn: o.request.checkIn, status: "confirmed" },
      // Rooms of the place alike in price and rate are one answer: the room is checked only where it was the only one.
      expect: { ...(o.rooms?.length > 1 ? {} : { roomId: o.request.roomId }), ratePlan: o.request.ratePlan, checkOut: o.request.checkOut, adults: o.request.adults, total: o.total },
      count: { max: 1 },
      entity: { type: "booking", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, STAYS, { type: "booking", id: `@${name}` }, "create"),
    row(`${name}: paid`, STAYS, me.mine(CHARGES), { expect: { amount: o.total, refunded: 0, method: { id: methodId } } }),
  ];
}

/**
 * What a plan claims on stays, in the stays journeys' own words (../stays/kit.mjs): `stays:stay:<place>:<monday>`
 * for every week a stay's nights (and the night after) fall in. A plan whose answer reads a search (the cheapest of a
 * city or a neighbourhood) claims every place it searched, so no other journey books there those weeks.
 */
const mondayOf = (date) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
export const weekClaims = (stayId, checkIn, checkOut) => [...new Set([...stayNights(checkIn, checkOut), checkOut].map(mondayOf))].map((m) => `stays:stay:${stayId}:${m}`);
export const searchClaims = (s, { city, neighbourhood, checkIn, checkOut }) => s.rows.properties.filter((p) => p.city === city && (!neighbourhood || p.neighbourhood === neighbourhood)).flatMap((p) => weekClaims(p.id, checkIn, checkOut));
