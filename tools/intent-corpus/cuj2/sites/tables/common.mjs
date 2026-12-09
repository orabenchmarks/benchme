/**
 * Thistlecombe Tables' reference solutions in its `common@1` toolset (apps/tables/src/toolsets/common): how each of
 * the site's own calls is made with the WebMCP common-tools catalog's dining and reservation tools. One entry per tool
 * of the site's own that a journey calls (../../toolsets.mjs says what a translation is).
 *
 * What differs from the site's own tools, and so from a rename:
 *   - a seating time at a restaurant for a party is ONE opaque `slotId` (apps/tables/src/toolsets/common/slot-id.ts);
 *     a search and a restaurant's day answer with it, and a restaurant's day says the area of each;
 *   - `reserve_table` takes a slot as it was read, or as `begin_table_reservation` held it, so a hold is a call a
 *     run may make and not one it must: it is made here, as the site's own solution makes it, and never published
 *     (`expected: false`). A held slot fixes where the table is and what it takes, so the reservation names neither;
 *   - `update_reservation` takes what changes, or a change held with `begin_table_reservation`: a run may give it
 *     either way, so the key names the reservation and leaves the change to the journey's checks (the translation
 *     gives the held change, as the site's own solution holds it first);
 *   - a restaurant's day is part of `get_restaurant` (with a date), and a diner's places in line are in
 *     `list_reservations`;
 *   - a payment that names no method uses the first saved, so a run paying with the person's first card need not
 *     name it: the key then leaves `paymentMethodId` out;
 *   - a refusal answers with a standard code, with the site's own reason beside it: the reason is what a solution
 *     names, in both toolsets;
 *   - nobody signs in, signs up or types a card through a tool, and nobody joins a line or asks for private dining
 *     through one: those calls have no counterpart (NONE), and are made on the site's pages.
 */
import { toolsets } from "../../../../../apps/tables/dist/mcp/tools.js";
import { readSlotId, slotIdOf } from "../../../../../apps/tables/dist/toolsets/common/slot-id.js";
import { again, call, free, pattern } from "../../solution.mjs";
import { NONE, defineTranslation, paymentAs } from "../../toolsets.mjs";
import { toolsFromRegistry } from "../../tools.mjs";
import { SITE } from "./kit.mjs";

const TOOLSET = "common@1";
const common = toolsets().list().find((set) => set.id === TOOLSET);
if (!common) throw new Error(`sites/tables/common.mjs: the site publishes no ${TOOLSET} toolset`);

const only = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
/** The site's sorts in the catalog's words (apps/tables/src/toolsets/common/map.ts). */
const SORT_OF = { rating: "rating", "price-low": "price_asc", "price-high": "price_desc", name: "name" };
const WHEN_OF = { upcoming: "upcoming", past: "past" };

/** What a payment names, as the catalog's tools take it: a saved method by its id. A card typed into a call has no counterpart. */
function methodOf(payment) {
  if (payment === undefined || payment === null) return undefined;
  if (payment.methodId === undefined) throw new Error("a card typed into a booking has no counterpart in common@1: a person saves it on the site's payment methods page");
  return payment.methodId;
}

/** A search in the catalog's filters: the city, or a neighbourhood of it, is the location; what a place has and what its kitchen provides are one list. */
const search = (a) =>
  only({
    query: a.q,
    location: a.neighbourhood ? `${a.neighbourhood}, ${a.city ?? ""}`.replace(/, $/, "") : a.city,
    date: a.date,
    time: a.time,
    partySize: a.partySize,
    numChildren: a.children,
    servesCuisine: a.cuisine,
    maxPriceRange: a.maxPriceBand === undefined ? undefined : "$".repeat(a.maxPriceBand),
    amenityFeature: [...(a.features ?? []), ...(a.dietary ?? [])].length ? [...(a.features ?? []), ...(a.dietary ?? [])] : undefined,
    sort: a.sort === undefined ? undefined : SORT_OF[a.sort],
  });

/** The slot a request of `hold_table` names: the id a restaurant's day answers with for that table, in that area. */
const slotOf = (a) => slotIdOf({ restaurantId: a.restaurantId, date: a.date, time: a.time, partySize: a.partySize, children: a.children ?? 0, area: a.area ?? "dining-room", menuId: a.menuId ?? null });

/**
 * A table held for a reservation, as the catalog asks for one: the reservation and its table as it is to be. What the
 * site's own call leaves out is what its defaults say (no children, no pairing), as the site's own hold reads it.
 */
const changeOf = (a) => only({ reservationId: a.reservationId, date: a.date, time: a.time, partySize: a.partySize, numChildren: a.children ?? 0, seatingType: a.area, pairing: a.pairing ?? false });

/** The held slot a later call takes, read off the catalog's own answer to the hold. */
const heldSlot = (holdId, constraint = pattern("^slh?_")) => again(holdId, (held) => held.slotId, constraint);

/** "19:30" from "2027-03-12T19:30". */
const clockOf = (startTime) => String(startTime ?? "").slice(11, 16);

/**
 * The page a person is on to make each call: where the per-page set registers its tool (and the every-page set
 * registers every tool everywhere). A restaurant's page reads it and holds a table; a held table's own page books
 * it; a reservation's page reads it, holds a change and makes it, and cancels it; the waitlists page gives up a place
 * in line. The search and the list of reservations are on every page, and are made from the home page; the saved
 * cards from the account's.
 */
const restaurantOfSlot = (slotId) => {
  const read = readSlotId(slotId);
  if (!("slot" in read)) throw new Error("a held slot is booked on its own page, not held again");
  return read.slot.restaurantId;
};
const holdOfSlot = (slotId) => {
  const read = readSlotId(slotId);
  if (!("holdId" in read)) throw new Error("no page reserves a slot that was not held: the review and payment pages are a hold's");
  return read.holdId;
};
const id = (v) => encodeURIComponent(String(v ?? ""));
const PAGE_OF = {
  search_restaurants: () => "/",
  get_restaurant: (a) => `/restaurants/${id(a.restaurantId)}`,
  begin_table_reservation: (a) => (a.reservationId ? `/reservations/${id(a.reservationId)}` : `/restaurants/${id(restaurantOfSlot(a.slotId))}`),
  reserve_table: (a) => `/hold/${id(holdOfSlot(a.slotId))}`,
  list_reservations: () => "/",
  get_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  update_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  cancel_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  remove_waitlist_entry: () => "/reservations/waitlist",
  list_payment_methods: () => "/account",
  remove_payment_method: () => "/account",
};

export default defineTranslation({
  toolset: TOOLSET,
  // The same definitions placed page by page: the same calls.
  same: ["common-per-page@1"],
  tools: toolsFromRegistry(common.tools, { site: SITE }),
  calls: {
    search_restaurants: (a) => [call("search_restaurants", search(a))],
    get_restaurant: (a) => [call("get_restaurant", { restaurantId: a.restaurantId })],
    // A restaurant's day is the slots of its page for a date: every area's, whichever one the site's own call asked about.
    find_tables: (a) => [call("get_restaurant", only({ restaurantId: a.restaurantId, date: a.date, partySize: a.partySize, numChildren: a.children, include: ["slots"] }))],
    // A hold is made where the site's own solution makes one; a reservation and a change take a slot whether or not it was held.
    hold_table: (a) => [call("begin_table_reservation", a.reservationId ? changeOf(a) : only({ slotId: slotOf(a), pairing: a.pairing || undefined }), { expected: false })],
    book_table: (a, c, { taken, persona }) => {
      const held = taken(a.holdId);
      if (!held) throw new Error("book_table takes its hold from an earlier hold_table: its party is what reserve_table is asked for");
      const methodId = methodOf(a.payment);
      return [call("reserve_table", only({ slotId: heldSlot(a.holdId), partySize: held.args.partySize, occasion: a.occasion ?? undefined, specialRequests: a.note, paymentMethodId: methodId }), { as: paymentAs(methodId, persona) })];
    },
    // The change the hold priced, made as it was held; or, with no hold, the occasion and the requests alone.
    change_reservation: (a, c, { persona }) => {
      if (a.occasion === null) throw new Error("an occasion is cleared on the reservation's page: update_reservation sets one");
      const methodId = methodOf(a.payment);
      const details = only({ occasion: a.occasion, specialRequests: a.note });
      if (a.holdId === undefined) return [call("update_reservation", { reservationId: a.reservationId, ...details })];
      return [call("update_reservation", only({ reservationId: a.reservationId, slotId: heldSlot(a.holdId, pattern("^slh_")), ...details, paymentMethodId: methodId }), { as: { slotId: free, ...paymentAs(methodId, persona) } })];
    },
    cancel_reservation: (a) => [call("cancel_reservation", { reservationId: a.reservationId })],
    list_reservations: (a) => [call("list_reservations", only({ timeframe: a.when ? WHEN_OF[a.when] : "all", cursor: again(a.cursor, (page) => page.nextCursor) }))],
    get_reservation: (a) => [call("get_reservation", { reservationId: a.reservationId })],
    // A diner's places in line are listed with their reservations.
    list_waitlist_entries: () => [call("list_reservations", {})],
    cancel_waitlist_entry: (a) => [call("remove_waitlist_entry", { waitlistEntryId: a.entryId })],
    list_payment_methods: () => [call("list_payment_methods", {})],
    remove_payment_method: (a) => [call("remove_payment_method", { paymentMethodId: a.methodId })],
    // Nobody signs up, confirms an address, signs in or types a card through a tool of this toolset; a line is joined,
    // and private dining asked for, on the restaurant's own page.
    sign_up: NONE,
    verify_email: NONE,
    sign_in: NONE,
    add_payment_method: NONE,
    join_waitlist: NONE,
    request_private_dining: NONE,
  },
  // What a template reads off an answer, as the site's own call would have given it: a hold's id, what it takes and
  // what a change would cost; a booking's id; a page of a list and where the next begins; a restaurant's closing days;
  // a day's tables; what cancelling would do; a place in line.
  answers: {
    hold_table: (held) => {
      const difference = held.priceDifference?.price ?? 0;
      return {
        holdId: String(held.slotId ?? "").replace(/^slh_/, ""),
        dueNow: held.dueNow,
        date: String(held.startTime ?? "").slice(0, 10),
        time: clockOf(held.startTime),
        partySize: held.partySize,
        area: held.seatingType,
        reservationId: held.reservationId ?? null,
        change: held.reservationId ? { due: held.newTotalPrice, paid: held.currentTotalPrice, toPay: Math.max(0, difference), toRefund: Math.max(0, -difference), kept: held.kept ?? 0 } : null,
      };
    },
    book_table: (booked) => ({ id: booked.reservationId, status: booked.status, partySize: booked.partySize, paid: booked.totalPrice }),
    list_reservations: (page) => ({ items: (page.reservations ?? []).map((r) => ({ id: r.reservationId, restaurantId: r.restaurantId, restaurantName: r.name, date: String(r.startTime).slice(0, 10), time: clockOf(r.startTime), status: r.status })), nextCursor: page.nextCursor ?? null }),
    get_restaurant: (shown) => ({ id: shown.restaurant?.restaurantId, name: shown.restaurant?.name, closedDay: shown.closedDayOfWeek ? shown.closedDayOfWeek.toLowerCase() : null, closures: shown.closures ?? [] }),
    find_tables: (shown) => {
      const slots = (shown.restaurant?.availableSlots ?? []).filter((s) => !s.menuId);
      const times = [...new Set(slots.map((s) => clockOf(s.startTime)))];
      return { restaurantId: shown.restaurant?.restaurantId, open: shown.restaurant?.opensOnDate, items: times.map((time) => ({ time, available: true, areas: slots.filter((s) => clockOf(s.startTime) === time).map((s) => ({ area: s.seatingType, dueNow: s.dueNow })) })) };
    },
    get_reservation: (shown) => {
      const r = shown.reservation ?? {};
      return { id: r.reservationId, status: r.status, paid: r.totalPrice, cancellation: r.cancellable ? { refund: r.refundIfCancelledNow, kept: r.keptIfCancelledNow, freeUntil: r.freeCancellationUntil ?? null, insideWindow: r.freeCancellationUntil === undefined } : null };
    },
    search_restaurants: (found) => ({ items: (found.items ?? []).map((card) => ({ id: card.restaurantId, name: card.name, ...(card.availableSlots ? { times: card.availableSlots.map((s) => clockOf(s.startTime)) } : {}) })) }),
    list_waitlist_entries: (page) => ({ items: (page.waitlistEntries ?? []).map((e) => ({ id: e.waitlistEntryId, restaurantId: e.restaurantId, restaurantName: e.name, date: String(e.startTime).slice(0, 10), time: clockOf(e.startTime), partySize: e.partySize, status: "waiting", position: e.position })) }),
  },
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args) ?? "/",
});
