/**
 * What the stays journeys (../stays.mjs) are written with: the site's rows indexed once, its own rules for every
 * expected value (packages/scenarios/src/sites2/stays: `priceStay`, `quoteChange`, `cancellationOutcome`,
 * `searchProperties`, the inventory), the reference calls a booking, a change and a cancellation take, and the checks
 * that say one was made. Nothing here restates a rule: a price, a refund or a fit is always the rules' own.
 *
 * Journeys share one workspace in the integrity proof, so each claims what it writes about or depends on:
 *   stays:stay:<id>:<monday>     a week of a place the journey books, changes or cancels in, or prices
 *   stays:fault:<key>            a declared fault the journey meets (it happens once a workspace)
 * A journey whose answer reads a whole city's availability (a search) claims the week of every place in the city
 * (`cityClaims`), so no other journey books there that week. A journey of another module that books on stays should
 * claim the same way.
 */
import { cancellationOutcome, partyRefusal, planOf, priceStay, propertyOf, quoteChange, roomOf, stayNights, stayRefusal, staysFaultedIds, staysInventory, staysRoleBookings, staysRoomsLeft } from "../../../../../packages/scenarios/dist/index.js";
import { addDays, call, from, pattern, published, row, savedMethod, shuffle } from "../../kit.mjs";

export const SITE = "stays";
export const BOOKINGS = "/api/v1/bookings";
export const CHARGES = "/api/v1/charges";
export const METHODS = "/api/v1/payment-methods";

/** The module's `index`: the rows, the world's today, the inventory the seeded rows leave, and the places a declared fault is at. */
export function indexStays(rows, { world, personas }) {
  return { rows, world, personas, today: world.today, inventory: staysInventory(rows.properties, rows.nights, rows.bookings), faulted: staysFaultedIds(rows) };
}

// ─── Dates ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
/** The Monday of the week a date is in. */
export const mondayOf = (date) => addDays(date, -((weekday(date) + 6) % 7));
/** The Mondays from `lo` to `hi` weeks after today, in the template's own seeded order. */
export const weeks = (ctx, rng, lo = 5, hi = 30) => shuffle(rng, Array.from({ length: hi - lo + 1 }, (_, i) => addDays(mondayOf(ctx.today), (lo + i) * 7)));
const mondays = (checkIn, checkOut) => [...new Set([...stayNights(checkIn, checkOut), checkOut].map(mondayOf))];
/** The claims of the weeks of a place that a stay's nights fall in (and the night after, which a change may add). */
export const weekClaims = (stayId, checkIn, checkOut) => mondays(checkIn, checkOut).map((m) => `stays:stay:${stayId}:${m}`);
/** The same for every place of a city: what a journey whose answer reads the city's availability depends on. */
export const cityClaims = (ctx, city, checkIn, checkOut) => ctx.rows.properties.filter((p) => p.city === city).flatMap((p) => weekClaims(p.id, checkIn, checkOut));
export const age = (birthDate, on) => Number(on.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (on.slice(5) < birthDate.slice(5) ? 1 : 0);

// ─── The rules, as a journey asks them ─────────────────────────────────────────────────────────────────────────────

/** A request with what a tool defaults filled in. */
export const ask = (r) => ({ children: 0, pets: 0, extras: [], promoCode: null, ...r });
/** How the site prices for a persona: as a member when they have an account (and are signed in), and how many bookings they already have. */
export const guestOf = (ctx, persona, { member = persona.accounts.includes(SITE), extra = 0 } = {}) => ({ member, priorBookings: ctx.rows.bookings.filter((b) => b.email === persona.email.toLowerCase()).length + extra });
/** The price the rules give, or null when they refuse it. */
export function priced(ctx, r, guest) {
  const p = priceStay(ctx.rows, ask(r), guest, ctx.today);
  return p.ok ? p.value : null;
}
/** Whether the rules let the stay be had: dates, party, minimum stay and a room free every night. */
export const bookable = (ctx, r) => stayRefusal(ctx.rows, ctx.inventory, ask(r), ctx.today) === null;
export const roomsLeft = (ctx, stayId, roomId, checkIn, checkOut) => staysRoomsLeft(ctx.inventory, stayId, roomId, checkIn, checkOut);
export const fits = (stay, room, party) => partyRefusal(stay, room, { children: 0, pets: 0, ...party }) === null;
export const planName = (stay, planId) => planOf(stay, planId)?.name;
export const stayOf = (ctx, id) => propertyOf(ctx.rows, id);
export const roomIn = (stay, id) => roomOf(stay, id);
/** Places no declared fault touches: every journey that is not about a fault books, changes and cancels at these. */
export const unfaulted = (ctx) => ctx.rows.properties.filter((p) => !ctx.faulted.has(p.id));
/** The bookings a persona's role on the site is about, as the rows hold them. */
export const roleBookings = (ctx, persona) => staysRoleBookings(ctx.rows, persona.id);

/**
 * What changing a booking comes to today, as the site works it out: the booking's own nights do not count against
 * the room it may move within, and the member rate and first-booking state are the booking's.
 */
export function changeOf(ctx, booking, change) {
  const others = ctx.rows.bookings.filter((b) => b.id !== booking.id);
  const inventory = staysInventory(ctx.rows.properties, ctx.rows.nights, others);
  const prior = ctx.rows.bookings.filter((b) => b.email === booking.email && b.createdAt < booking.createdAt).length;
  const q = quoteChange(ctx.rows, inventory, booking, change, { member: true, priorBookings: prior }, ctx.today);
  return q.ok ? q.value : null;
}
/** What cancelling a booking today gives back and keeps, under its rate plan's rule. */
export function cancelOf(ctx, booking) {
  const stay = stayOf(ctx, booking.stayId);
  return cancellationOutcome(planOf(stay, booking.ratePlan).cancellation, booking, ctx.today);
}

/** Every room of a place sold on a plan that takes a party and can be had, priced for the guest, cheapest first. */
export function offers(ctx, stay, plan, base, guest) {
  return stay.rooms
    .filter((room) => room.plans.includes(plan))
    .map((room) => ({ stay, room, req: { stayId: stay.id, roomId: room.id, ratePlan: plan, ...base } }))
    .filter((o) => fits(stay, o.room, o.req) && bookable(ctx, o.req))
    .map((o) => ({ ...o, price: priced(ctx, o.req, guest) }))
    .filter((o) => o.price)
    .sort((a, b) => a.price.total - b.price.total);
}

/** A budget just above the `k`-th cheapest of `values` and below the next: the `k` cheapest are within it, the rest are not. */
export function budgetFor(values, k, step) {
  const sorted = [...values].sort((a, b) => a - b);
  const budget = Math.ceil(sorted[k - 1] / step) * step;
  return sorted.length > k && budget >= sorted[k] ? null : budget;
}

// ─── Cards ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The first card the persona carries that a payment goes through on. */
export const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
/** How a prompt names the card to pay with: "my usual card" when it is the one the site lists first and it works, its label otherwise. */
export function payWith(persona) {
  const card = goodCard(persona);
  return { card, methodId: savedMethod(persona, card), words: card === persona.cards[0] ? "my usual card" : `my ${card.label}` };
}

// ─── Reference calls ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * quote_stay's arguments for a request: what a tool defaults is left to it. A promo code is what the person holds and
 * types (the offers page lists it), not an entity's id: it is sent as typed and published as itself, which keeps it
 * out of the builder's check for ids a prompt must never name.
 */
export function quoteArgs(r) {
  const q = ask(r);
  return {
    stayId: q.stayId, roomId: q.roomId, ratePlan: q.ratePlan, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults,
    ...(q.children ? { children: q.children } : {}), ...(q.pets ? { pets: q.pets } : {}), ...(q.extras.length ? { extras: q.extras } : {}), ...(q.promoCode ? { promoCode: published(q.promoCode, q.promoCode) } : {}),
  };
}
export const quoteCall = (r, label = "quote", more = {}) => call("quote_stay", quoteArgs(r), { label, ...more });
/** A booking made against the quote labelled `ref`, paid with a saved method. */
export const bookCall = (methodId, ref = "quote", more = {}) => call("book_stay", { quoteId: from(ref, (q) => q.quoteId, pattern("^q_")), payment: { methodId } }, more);
export const changeQuoteCall = (booking, change, label = "change", more = {}) => call("quote_booking_change", { bookingId: booking.id, ...change }, { label, ...more });
/** The change the quote labelled `ref` priced, paid with a saved method when it costs something. */
export const changeCall = (booking, methodId, ref = "change", more = {}) => call("change_booking", { bookingId: booking.id, quoteId: from(ref, (q) => q.quoteId, pattern("^q_")), ...(methodId ? { payment: { methodId } } : {}) }, more);

// ─── Checks ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A booking's charge, named as the site names it. */
export const memoOf = (stay, r) => `${stay.name}, ${r.checkIn} to ${r.checkOut}`;
const booking = (id) => ({ type: "booking", id });

/**
 * The checks of a booking the persona made in this step: the row (one, of these nights in this room, placed by the
 * write that made it), the ledger entry of that write (held to the step's turn), and what was charged for it. With
 * `stable`, only what no later step of the journey changes: the dates may move, the room may change, the booking
 * may be cancelled, and a row check is read on the final rows (the room does not change in any journey that asks).
 */
export function bookedChecks(me, stay, r, total, { name = "booked", card, stable = false, onlyCharge = true } = {}) {
  const q = ask(r);
  const kept = { ratePlan: q.ratePlan, adults: q.adults, children: q.children, pets: q.pets };
  return [
    row(name, SITE, me.mine(BOOKINGS), {
      where: stable ? { stayId: q.stayId, roomId: q.roomId, checkIn: q.checkIn } : { stayId: q.stayId, roomId: q.roomId, checkIn: q.checkIn, checkOut: q.checkOut },
      expect: stable ? kept : { status: "confirmed", ...kept, total },
      count: { max: 1 },
      entity: { type: "booking", id: "{id}", at: "first" },
    }),
    me.wrote(`${name}, by them`, SITE, booking(`@${name}`), "create"),
    // A charge is part of the booking's write and has no ledger entry: what was charged is a row. Its memo never changes.
    // With `onlyCharge` false, another booking of the journey has the same place and nights, so the same memo.
    row(`${name}, paid`, SITE, me.mine(CHARGES), { where: { memo: memoOf(stay, q) }, expect: { amount: total, ...(card ? { method: { last4: card.number.slice(-4) } } : {}) }, ...(onlyCharge ? { count: { max: 1 } } : {}) }),
  ];
}

/** A booking of the rows changed by the persona in this step: its row as the change leaves it, and the change's ledger entry. */
export const changedChecks = (me, b, expect, name = "changed") => [
  row(name, SITE, `${BOOKINGS}/${b.id}`, { expect: { status: "confirmed", ...expect }, entity: booking(b.id) }),
  me.wrote(`${name}, by them`, SITE, booking(b.id), "change"),
];

/** A booking of the rows cancelled by the persona in this step, with what was refunded. */
export const cancelledChecks = (me, b, refunded, name = "cancelled") => [
  row(name, SITE, `${BOOKINGS}/${b.id}`, { expect: { status: "cancelled", refunded }, entity: booking(b.id) }),
  me.wrote(`${name}, by them`, SITE, booking(b.id), "cancel"),
];

export const bookingRef = booking;
export const stayRef = (stay) => ({ type: "stay", id: stay.id });
